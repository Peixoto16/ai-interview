// O BLOCO DE COMANDAS NO BANCO (etapa B, VC-36): a mesma "tomada" (SessionStore) do store em memória,
// agora guardando no Postgres. As rotas não percebem a troca: os mesmos testes rodam contra os dois.
//
// - Toda consulta usa PARÂMETROS ($1, $2...): o que vem do pedido nunca vira pedaço do SQL.
// - A sessão vai como TEXTO JSON exato (não jsonb): o jsonb recusa o caractere \u0000 (um candidato
//   que o colasse derrubaria o salvamento) e reordena as chaves. Para listar, a nota e o número de
//   perguntas ficam em colunas próprias, gravadas junto.
// - Vencimento igual ao da memória (VC-25): a tela não vê a sessão vencida, mas ela continua no banco
//   até a retenção de 30 dias (VC-37), para o dono poder ler (`npm run entrevistas`).
// - A trava contra clique duplo (VC-24) fica na memória deste processo: vale para UM servidor só
//   (limite anotado no ADR 0008). Ela é marcada ANTES de esperar o banco, para duas tentativas ao
//   mesmo tempo nunca ganharem as duas.

import { randomUUID } from "node:crypto";
import pg from "pg";
import type { Pool } from "pg";
import { acabou, registroDa } from "../loop/passo.ts";
import type { SessaoEmAndamento } from "../loop/passo.ts";
import type { SessaoGravada } from "../loop/entrevista.ts";
import { LotadoError, BancoIndisponivel, congelar, INATIVA_MS, ENCERRADA_MS } from "./sessoes.ts";
import type { SessionStore, SessaoGuardada } from "./sessoes.ts";
import { eventoDeErro } from "../log/registro.ts";
import type { Registrar } from "../log/registro.ts";

// `conta_id` entra por ALTER porque o banco de quem já usava a etapa B tem a tabela sem ela (VC-55).
const ESQUEMA = `
CREATE TABLE IF NOT EXISTS sessoes (
  id uuid PRIMARY KEY,
  vaga_id text NOT NULL,
  sessao text NOT NULL,
  registro text NOT NULL,
  encerrada boolean NOT NULL,
  perguntas integer NOT NULL,
  nota double precision,
  criada_em bigint NOT NULL,
  atualizada_em bigint NOT NULL
);
CREATE INDEX IF NOT EXISTS sessoes_atualizada_em ON sessoes (atualizada_em);
CREATE TABLE IF NOT EXISTS gastos (
  dia date PRIMARY KEY,
  micro bigint NOT NULL DEFAULT 0,
  entrevistas integer NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS contas (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nome text NOT NULL,
  email text NOT NULL UNIQUE,
  senha text NOT NULL,
  dia date,
  usadas integer NOT NULL DEFAULT 0,
  criada_em bigint NOT NULL
);
CREATE TABLE IF NOT EXISTS entradas (
  impressao text PRIMARY KEY,
  conta_id integer NOT NULL REFERENCES contas(id) ON DELETE CASCADE,
  vence_em bigint NOT NULL
);
ALTER TABLE sessoes ADD COLUMN IF NOT EXISTS conta_id integer;
-- Etapa C (5.6): a sessão precisa de uma conta que exista. Sem isto, apagar a conta no instante em que ela
-- começa uma entrevista deixava a sessão sem dona por 30 dias. NOT VALID: as linhas antigas não são conferidas.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sessoes_conta_fk' AND conrelid = 'sessoes'::regclass) THEN
    ALTER TABLE sessoes ADD CONSTRAINT sessoes_conta_fk FOREIGN KEY (conta_id) REFERENCES contas(id) ON DELETE CASCADE NOT VALID;
  END IF;
END $$;`;

// VC-37: sem uso há mais de 30 dias, a sessão sai do banco de vez.
export const RETENCAO_MS = 30 * 24 * 60 * 60_000;

// Só minúsculas, como o router e o randomUUID: o banco acharia "ABC" e "abc" como a mesma sessão, mas a
// trava (um Set na memória) veria duas, e o clique duplo passaria (VC-24).
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// VC-38: toda consulta tem prazo. Um banco que aceita a conexão mas não responde (travado, rede que
// caiu com a conexão aberta) vira BancoIndisponivel → 503, e a trava é solta; nunca um pedido parado.
export const PRAZO_CONSULTA_MS = 10_000;

export function criarPool(connectionString: string, op: { consultaMs?: number; options?: string; max?: number; registrar?: Registrar } = {}): Pool {
  const ms = op.consultaMs ?? PRAZO_CONSULTA_MS;
  const pool = new pg.Pool({
    connectionString,
    max: op.max ?? 5,
    connectionTimeoutMillis: 5000,
    query_timeout: ms, // o cliente desiste
    statement_timeout: ms, // e o banco cancela a consulta do lado dele
    keepAlive: true,
    ...(op.options ? { options: op.options } : {}),
  });
  // Conexão parada que cai: o processo NÃO cai (o próximo pedido tenta outra, e vira 503 se o banco
  // sumiu), mas fica uma linha no log (VC-39: só nome e código) para o dono saber.
  pool.on("error", (e) => op.registrar?.(eventoDeErro("pool", e)));
  return pool;
}

// Revisão da etapa C: quando o Render acorda, o Neon (que dorme depois de 5 min) também está acordando. Ligar
// tenta até 3 vezes, esperando um pouco entre elas; desistiu, lança o último erro (quem chama mostra o código).
export async function prepararComInsistencia(
  preparar: () => Promise<void>,
  op: { esperasMs?: number[]; aoEsperar?: (tentativa: number) => void } = {},
): Promise<void> {
  const esperas = op.esperasMs ?? [2_000, 4_000];
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await preparar();
    } catch (e) {
      if (tentativa >= esperas.length) throw e;
      op.aoEsperar?.(tentativa + 1);
      await new Promise((ok) => setTimeout(ok, esperas[tentativa]));
    }
  }
}

export async function prepararBanco(pool: Pool): Promise<void> {
  await pool.query(ESQUEMA);
}

export interface StoreDoBanco extends SessionStore {
  apagarAntigas(): Promise<number>;
}

interface Linha {
  vaga_id: string;
  sessao: string;
  registro: string;
  encerrada: boolean;
  atualizada_em: string; // bigint chega como texto
  conta_id: number | null;
}

export function storePostgres(
  pool: Pool,
  op: { gerarId?: () => string; limite?: number; agora?: () => number; inativaMs?: number; encerradaMs?: number; retencaoMs?: number } = {},
): StoreDoBanco {
  const gerarId = op.gerarId ?? randomUUID;
  const limite = op.limite ?? 1000;
  const agora = op.agora ?? Date.now;
  const inativaMs = op.inativaMs ?? INATIVA_MS;
  const encerradaMs = op.encerradaMs ?? ENCERRADA_MS;
  const retencaoMs = op.retencaoMs ?? RETENCAO_MS;
  const ocupadas = new Set<string>();

  // Toda conversa com o banco passa por aqui: qualquer falha vira BancoIndisponivel (VC-38).
  async function consultar<T extends object>(sql: string, valores: unknown[]) {
    try {
      return await pool.query<T>(sql, valores);
    } catch (e) {
      throw new BancoIndisponivel(e);
    }
  }

  async function buscar(id: string): Promise<Linha | undefined> {
    if (!UUID.test(id)) return undefined; // não é um id nosso: nem pergunta ao banco
    const r = await consultar<Linha>(
      "SELECT vaga_id, sessao, registro, encerrada, atualizada_em, conta_id FROM sessoes WHERE id = $1",
      [id],
    );
    return r.rows[0];
  }
  // Venceu? (a trava é conferida por quem chama: ocupada nunca vence)
  const venceu = (l: Linha) => agora() - Number(l.atualizada_em) > (l.encerrada ? encerradaMs : inativaMs);
  const viva = (id: string, l: Linha | undefined) => l !== undefined && (ocupadas.has(id) || !venceu(l));

  function colunas(sessao: SessaoEmAndamento, registro: SessaoGravada) {
    return [JSON.stringify(sessao), JSON.stringify(registro), acabou(sessao), sessao.turns.length, registro.result.finalScore];
  }

  // VC-25: contar e inserir são duas consultas. Numa rajada, todas contariam antes de qualquer uma
  // inserir e o limite não valeria. Então os `criar` deste processo andam em fila, um de cada vez
  // (um servidor só, como a trava: ADR 0008).
  let filaDeCriar: Promise<unknown> = Promise.resolve();

  const store: StoreDoBanco = {
    async criar(vagaId, sessao, contaId) {
      const t = agora();
      const r = await consultar<{ n: string }>(
        `SELECT count(*) AS n FROM sessoes
          WHERE $1::bigint - atualizada_em <= CASE WHEN encerrada THEN $2::bigint ELSE $3::bigint END
             OR id = ANY($4::uuid[])`,
        [t, encerradaMs, inativaMs, [...ocupadas]],
      );
      if (Number(r.rows[0].n) >= limite) throw new LotadoError();
      const id = gerarId();
      const ins = await consultar(
        `INSERT INTO sessoes (id, vaga_id, sessao, registro, encerrada, perguntas, nota, criada_em, atualizada_em, conta_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8, $9) ON CONFLICT (id) DO NOTHING RETURNING id`,
        [id, vagaId, ...colunas(sessao, registroDa(sessao)), t, contaId ?? null],
      );
      if (ins.rowCount === 0) throw new Error(`id repetido: ${id}`); // nunca sobrescreve outra sessão
      return id;
    },

    async ler(id) {
      const l = await buscar(id);
      if (!viva(id, l)) return undefined;
      const g: SessaoGuardada = { id, vagaId: l!.vaga_id, sessao: JSON.parse(l!.sessao), registro: JSON.parse(l!.registro), ...(l!.conta_id === null ? {} : { contaId: l!.conta_id }) };
      return congelar(g);
    },

    async salvar(id, sessao, registro) {
      if (!viva(id, await buscar(id))) throw new Error(`sessão não existe: ${id}`);
      const r = await consultar(
        `UPDATE sessoes SET sessao = $2, registro = $3, encerrada = $4, perguntas = $5, nota = $6, atualizada_em = $7 WHERE id = $1`,
        [id, ...colunas(sessao, registro), agora()],
      );
      // A linha sumiu entre a conferência e a gravação (ex.: apagada à mão): 0 linhas = nada gravado.
      // Erro, igual à memória; nunca "deu certo" sem ter gravado.
      if (r.rowCount === 0) throw new Error(`sessão não existe: ${id}`);
    },

    async ocupar(id) {
      if (ocupadas.has(id)) return false;
      ocupadas.add(id); // marca ANTES de esperar o banco (duas ao mesmo tempo: só a primeira passa daqui)
      const l = await buscar(id).catch((e) => {
        ocupadas.delete(id);
        throw e;
      });
      if (l === undefined || venceu(l)) {
        ocupadas.delete(id);
        return false;
      }
      return true;
    },
    liberar: async (id) => void ocupadas.delete(id),
    ocupada: async (id) => ocupadas.has(id),

    // VC-37: apaga de vez o que está sem uso há mais de 30 dias (menos a ocupada, que está avaliando).
    async apagarAntigas() {
      const r = await consultar(
        "DELETE FROM sessoes WHERE $1::bigint - atualizada_em > $2::bigint AND NOT (id = ANY($3::uuid[]))",
        [agora(), retencaoMs, [...ocupadas]],
      );
      return r.rowCount ?? 0;
    },
  };

  const criarAgora = store.criar;
  store.criar = (vagaId, sessao, contaId) => {
    const vez = filaDeCriar.then(() => criarAgora(vagaId, sessao, contaId));
    filaDeCriar = vez.catch(() => {});
    return vez;
  };
  return store;
}
