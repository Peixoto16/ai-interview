// O SERVIDOR NO SEU COMPUTADOR: `npm run servidor` (precisa de ANTHROPIC_API_KEY no .env).
// Liga as peças: vagas da pasta `vagas/`, o Claude (com o orçamento e o semáforo em volta, etapa A),
// o store (Postgres com DATABASE_URL, senão memória), as contas, as rotas e a porta HTTP.
// Escuta só em 127.0.0.1 (o próprio computador): ninguém de fora alcança, até decidirmos publicar.
// A chave fica AQUI, no servidor. Nenhuma resposta das rotas a contém (VC-25).

import { readdirSync, readFileSync } from "node:fs";
import { DEFAULT_CONFIG } from "../harness/config.ts";
import { claudeCall, MODELO_PADRAO } from "../policy/claude.ts";
import { parseVaga } from "../policy/context.ts";
import type { Vaga } from "../policy/context.ts";
import { storeNaMemoria } from "../store/sessoes.ts";
import type { SessionStore } from "../store/sessoes.ts";
import { storePostgres, prepararBanco, criarPool } from "../store/postgres.ts";
import { contasNaMemoria, contasPostgres } from "../store/contas.ts";
import type { Contas } from "../store/contas.ts";
import { caixaNaMemoria, caixaPostgres } from "../store/gastos.ts";
import type { Caixa } from "../store/gastos.ts";
import { precoDe } from "../gasto/precos.ts";
import type { Preco } from "../gasto/precos.ts";
import { criarOrcamento } from "../gasto/orcamento.ts";
import { comSemaforo } from "../llm/semaforo.ts";
import { lerTetoMicro } from "./ajustes.ts";
import { emDolar } from "./descrever-controle.ts";
import { criarApi } from "../api/app.ts";
import { criarServidor } from "../api/servidor.ts";
import { exigirTela } from "./tela-construida.ts";
import { avaliarSeLiberado, lerDoDisco } from "../loop/avaliacao.ts";
import { criarRegistrador, eventoDeErro } from "../log/registro.ts";

// VC-39: o log, uma linha JSON por acontecimento, no terminal (na hospedagem, o painel mostra).
const registrar = criarRegistrador();

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Falta a chave: crie o arquivo .env na raiz do projeto com a linha ANTHROPIC_API_KEY=sk-ant-api...");
  process.exit(1);
}

const modelo = process.env.AI_INTERVIEW_MODEL ?? MODELO_PADRAO;
const porta = Number(process.env.PORT ?? 3000);
const CHAMADAS_JUNTAS = 5; // VC-52

// Etapa A: as travas do dinheiro são conferidas antes de tudo. Configuração torta = não liga.
let preco: Preco, tetoMicro: number;
try {
  preco = precoDe(modelo);
  tetoMicro = lerTetoMicro(process.env.TETO_DIARIO_USD);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

// Cada arquivo de `vagas/` vira uma vaga; o id é o nome do arquivo (backend.json → "backend").
const vagas = new Map<string, Vaga>();
for (const arq of readdirSync("vagas").filter((f) => f.endsWith(".json"))) {
  try {
    vagas.set(arq.slice(0, -5), parseVaga(JSON.parse(readFileSync(`vagas/${arq}`, "utf8"))));
  } catch (e) {
    console.error(`Vaga ignorada (${arq}): ${e instanceof Error ? e.message : String(e)}`);
  }
}
if (vagas.size === 0) {
  console.error("Nenhuma vaga válida em vagas/.");
  process.exit(1);
}

// O STORE (VC-36): com DATABASE_URL, Postgres (as entrevistas sobrevivem a desligar); sem, memória.
let store: SessionStore;
let caixa: Caixa; // quanto já foi gasto hoje (VC-50)
let contas: Contas; // quem se cadastrou e quem está dentro (VC-47)
let ondeGuarda: string;
if (process.env.DATABASE_URL) {
  const pool = criarPool(process.env.DATABASE_URL, { registrar });
  try {
    await prepararBanco(pool);
  } catch {
    // VC-38: sem banco na partida, não liga (e não mostra o endereço do banco, que tem a senha)
    console.error("Não deu para falar com o banco. Suba com: docker compose up -d (ou confira a DATABASE_URL no .env).");
    process.exit(1);
  }
  const doBanco = storePostgres(pool);
  const asContas = contasPostgres(pool);
  // VC-37: apaga o que passou de 30 dias (e as entradas vencidas, VC-56), agora e a cada hora. Falha aqui nunca derruba o servidor.
  const limpar = async () => {
    for (const apagar of [doBanco.apagarAntigas, asContas.apagarEntradasVencidas]) await apagar().catch((e) => registrar(eventoDeErro("retencao", e)));
  };
  await limpar();
  setInterval(limpar, 60 * 60_000).unref();
  store = doBanco;
  caixa = caixaPostgres(pool);
  contas = asContas;
  ondeGuarda = "Postgres (apaga depois de 30 dias sem uso)";
} else {
  console.log("Sem DATABASE_URL: as contas, as entrevistas e o gasto do dia ficam na memória e se perdem ao desligar.");
  store = storeNaMemoria();
  caixa = caixaNaMemoria();
  contas = contasNaMemoria();
  setInterval(() => void contas.apagarEntradasVencidas(), 60 * 60_000).unref();
  ondeGuarda = "memória";
}

// A mesma chamada serve para o entrevistador, o avaliador e o orientador: tudo passa pelo mesmo freio.
// De fora para dentro: espera a vez (VC-52) → reserva o dinheiro (VC-51) → chama o Claude.
const orcamento = criarOrcamento({ caixa, preco, tetoMicro, registrar });
const call = comSemaforo(orcamento.embrulhar(claudeCall({ modelo })), CHAMADAS_JUNTAS);
const api = criarApi({
  store,
  vagas,
  call,
  config: DEFAULT_CONFIG,
  model: modelo,
  contas,
  orcamento,
  registrar,
  // No fim: nota só com calibração aprovada (lida na hora, então recalibrar não exige reiniciar).
  // O motivo de "sem nota" fica gravado na sessão (veja com `npm run entrevistas`); o log só leva o tipo.
  aoEncerrar: async (s, id) => (await avaliarSeLiberado(s, id, { call, ler: () => lerDoDisco(modelo) })).registro,
});

// A tela (Fases 8 e 8b): o build do React (web/dist/) é lido agora, uma vez. Sem build: avisa e não liga.
let tela;
try {
  tela = exigirTela();
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

criarServidor(api, { tela, registrar }).listen(porta, "127.0.0.1", () => {
  console.log(`Servidor no ar: http://127.0.0.1:${porta}/   (modelo: ${modelo}; vagas: ${[...vagas.keys()].join(", ")})`);
  console.log("Abra esse endereço no navegador, crie uma conta e faça a entrevista.");
  console.log(`Teto do dia: ${emDolar(tetoMicro)} (no dobro, para de chamar o Claude). Só começa entrevista quem entrou na conta.`);
  console.log(`Entrevistas guardadas em: ${ondeGuarda}. Ctrl+C desliga.`);
});
