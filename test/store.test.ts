// VC-22, VC-24, VC-25 (Fase 7) e VC-36 (etapa B): o "bloco de comandas". Guarda as entrevistas,
// sorteia o número da sessão e tem uma trava contra clique duplo.
//
// É um CONTRATO: os mesmos testes rodam contra cada implementação do store (memória e, quando o
// banco estiver ligado, Postgres). Se as duas passam, as rotas não percebem a troca.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { storeNaMemoria, LotadoError, BancoIndisponivel } from "../src/store/sessoes.ts";
import type { SessionStore } from "../src/store/sessoes.ts";
import { comecarSessao, darPasso, registroDa } from "../src/loop/passo.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { replay } from "../src/harness/session.ts";
import { vaga, resposta, claudeBom } from "./apoio.ts";
import { storePostgres, RETENCAO_MS } from "../src/store/postgres.ts";
import pg from "pg";
import { bancoDeTeste, fecharBancos } from "./apoio-banco.ts";

after(fecharBancos);

type Opcoes = { gerarId?: () => string; limite?: number; agora?: () => number };
type Fabrica = (op?: Opcoes) => Promise<SessionStore | undefined>; // undefined = essa implementação não está disponível agora

// Postgres: cada teste começa com a tabela vazia (como um store novo na memória).
async function noBanco(op?: Opcoes) {
  const pool = await bancoDeTeste("contrato_store");
  if (!pool) return undefined;
  await pool.query("TRUNCATE sessoes");
  // A conta 7 que o teste do VC-55 usa precisa existir: a sessão exige uma conta de verdade (5.6).
  await pool.query("INSERT INTO contas (id, nome, email, senha, criada_em) OVERRIDING SYSTEM VALUE VALUES (7, 'Conta 7', 'conta7@x.com', 'h', 0) ON CONFLICT DO NOTHING");
  return storePostgres(pool, op);
}

export const FABRICAS: [string, Fabrica][] = [
  ["memória", async (op) => storeNaMemoria(op)],
  ["postgres", noBanco],
];

const nova = () => comecarSessao(vaga, DEFAULT_CONFIG, "fake");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const UUID_QUE_NAO_EXISTE = "00000000-0000-4000-8000-000000000000";

// Relógio de mentira: o teste anda o tempo na mão, sem esperar 30 minutos de verdade.
function relogio() {
  let t = 1_000_000;
  return { agora: () => t, andar: (ms: number) => (t += ms) };
}
const MIN = 60_000;
const HORA = 60 * MIN;

async function encerrada() {
  // responde até o fim com o Claude falso (o harness encerra pelo portão ou pelo teto)
  let s = nova();
  for (let i = 0; i < 20 && !(s.state.done || !s.state.current); i++) s = await darPasso(s, resposta(i), claudeBom());
  return s;
}

for (const [nome, fabrica] of FABRICAS) {
  // Pega o store desta implementação; se ela não estiver disponível (banco desligado), pula com aviso.
  async function abrir(t: { skip: (m: string) => void }, op?: Opcoes): Promise<SessionStore | undefined> {
    const st = await fabrica(op);
    if (!st) t.skip("sem banco: suba com `docker compose up -d`");
    return st;
  }

  test(`VC-24 [${nome}]: o mesmo id em MAIÚSCULAS não é outra porta (não acha, não trava, não grava)`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const id = await st.criar("backend", nova());
    const grande = id.toUpperCase();
    assert.notEqual(grande, id);
    assert.equal(await st.ler(grande), undefined);
    assert.equal(await st.ocupar(grande), false, "não ganha uma segunda trava");
    assert.equal(await st.ocupada(id), false);
    const s = await darPasso(nova(), resposta(0), claudeBom());
    await assert.rejects(st.salvar(grande, s, registroDa(s)));
    assert.equal((await st.ler(id))!.sessao.turns.length, 0, "a sessão de verdade não mudou");
  });

  test(`VC-22 [${nome}]: o id é gerado pelo store, é um UUID e não se repete`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const a = await st.criar("backend", nova());
    const b = await st.criar("backend", nova());
    assert.match(a, UUID);
    assert.notEqual(a, b);
  });

  test(`VC-25 [${nome}]: criar, ler e salvar`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const id = await st.criar("backend", nova());
    assert.equal((await st.ler(id))?.vagaId, "backend");
    assert.equal((await st.ler(id))?.sessao.turns.length, 0);
    const s = await darPasso((await st.ler(id))!.sessao, resposta(0), claudeBom());
    await st.salvar(id, s, registroDa(s));
    assert.equal((await st.ler(id))?.sessao.turns.length, 1);
    assert.equal((await st.ler(id))?.registro.turns.length, 1);
    assert.equal(await st.ler(UUID_QUE_NAO_EXISTE), undefined);
  });

  test(`VC-55 [${nome}]: a sessão guarda a conta que a começou, e salvar não o apaga`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const id = await st.criar("backend", nova(), 7);
    assert.equal((await st.ler(id))?.contaId, 7);
    const s = await darPasso(nova(), resposta(0), claudeBom());
    await st.salvar(id, s, registroDa(s));
    assert.equal((await st.ler(id))?.contaId, 7);
    assert.ok(!JSON.stringify((await st.ler(id))?.registro).includes("contaId"), "o registro da entrevista não muda");
    const semConta = await st.criar("backend", nova());
    assert.equal((await st.ler(semConta))?.contaId, undefined);
  });

  test(`VC-36 [${nome}]: a sessão volta igual à salva e o replay bate`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const id = await st.criar("backend", nova());
    let s = (await st.ler(id))!.sessao;
    for (let i = 0; i < 20 && !(s.state.done || !s.state.current); i++) {
      s = await darPasso(s, resposta(i), claudeBom());
      await st.salvar(id, s, registroDa(s));
    }
    const registro = registroDa(s);
    const lido = (await st.ler(id))!;
    assert.deepEqual(lido.sessao, s);
    assert.deepEqual(lido.registro, registro);
    assert.equal(replay(lido.registro).ok, true);
  });

  test(`VC-24 [${nome}]: a trava: ocupar duas vezes dá false; depois de liberar, volta`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const id = await st.criar("backend", nova());
    assert.equal(await st.ocupar(id), true);
    assert.equal(await st.ocupar(id), false);
    assert.equal(await st.ocupada(id), true);
    await st.liberar(id);
    assert.equal(await st.ocupada(id), false);
    assert.equal(await st.ocupar(id), true);
    assert.equal(await st.ocupar("nao-existe"), false);
  });

  test(`VC-24 [${nome}]: duas tentativas de ocupar AO MESMO TEMPO: só uma ganha`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const id = await st.criar("backend", nova());
    const r = await Promise.all([st.ocupar(id), st.ocupar(id), st.ocupar(id)]);
    assert.deepEqual(r.filter(Boolean).length, 1);
  });

  test(`VC-25 [${nome}]: acima do limite rejeita com LotadoError`, async (t) => {
    const st = await abrir(t, { limite: 2 });
    if (!st) return;
    await st.criar("backend", nova());
    await st.criar("backend", nova());
    await assert.rejects(st.criar("backend", nova()), LotadoError);
  });

  test(`VC-25 [${nome}]: numa rajada de criar ao mesmo tempo, o limite continua valendo`, async (t) => {
    const st = await abrir(t, { limite: 3 });
    if (!st) return;
    const r = await Promise.allSettled(Array.from({ length: 10 }, () => st.criar("backend", nova())));
    assert.equal(r.filter((x) => x.status === "fulfilled").length, 3);
    assert.ok(r.filter((x) => x.status === "rejected").every((x) => (x as PromiseRejectedResult).reason instanceof LotadoError));
  });

  test(`VC-25 [${nome}]: salvar sessão que não existe dá erro (não cria escondido)`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const s = nova();
    await assert.rejects(st.salvar(UUID_QUE_NAO_EXISTE, s, registroDa(s)), /não existe/);
    assert.equal(await st.ler(UUID_QUE_NAO_EXISTE), undefined);
  });

  test(`VC-25 [${nome}]: o que ler() devolve não muda o guardado`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const id = await st.criar("backend", nova());
    const lido = (await st.ler(id))!;
    assert.throws(() => {
      (lido as { vagaId: string }).vagaId = "outra";
    });
    assert.equal((await st.ler(id))?.vagaId, "backend");
  });

  test(`VC-22/VC-36 [${nome}]: id malicioso não acha nada e não quebra o store`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const id = await st.criar("backend", nova());
    for (const ruim of ["__proto__", "constructor", "toString", "'; DROP TABLE sessoes; --", "x".repeat(5000)]) {
      assert.equal(await st.ler(ruim), undefined, ruim.slice(0, 20));
      assert.equal(await st.ocupar(ruim), false, ruim.slice(0, 20));
    }
    assert.ok(await st.ler(id), "a sessão boa continua lá");
  });

  test(`VC-22 [${nome}]: gerador de id que repete não sobrescreve outra sessão`, async (t) => {
    const fixo = "11111111-1111-4111-8111-111111111111";
    const st = await abrir(t, { gerarId: () => fixo });
    if (!st) return;
    await st.criar("backend", nova());
    await assert.rejects(st.criar("outra", nova()), /repetido/);
    assert.equal((await st.ler(fixo))?.vagaId, "backend");
  });

  test(`VC-25 [${nome}]: sessão EM ANDAMENTO parada há mais de 30 min some e libera vaga no limite`, async (t) => {
    const r = relogio();
    const st = await abrir(t, { limite: 1, agora: r.agora });
    if (!st) return;
    const id = await st.criar("backend", nova());
    r.andar(30 * MIN); // exatamente 30 min: ainda fica
    await assert.rejects(st.criar("backend", nova()), LotadoError);
    assert.ok(await st.ler(id));
    r.andar(1);
    assert.ok(await st.criar("backend", nova())); // a parada saiu, coube a nova
    assert.equal(await st.ler(id), undefined);
  });

  test(`VC-25 [${nome}]: salvar conta como uso (sessão ativa não vence)`, async (t) => {
    const r = relogio();
    const st = await abrir(t, { agora: r.agora });
    if (!st) return;
    const id = await st.criar("backend", nova());
    r.andar(25 * MIN);
    const s = await darPasso((await st.ler(id))!.sessao, resposta(0), claudeBom());
    await st.salvar(id, s, registroDa(s));
    r.andar(25 * MIN); // 50 min desde a criação, 25 desde o último uso
    assert.ok(await st.ler(id));
  });

  test(`VC-25 [${nome}]: sessão ENCERRADA fica 24 h (para ver a nota) e depois some`, async (t) => {
    const r = relogio();
    const st = await abrir(t, { agora: r.agora });
    if (!st) return;
    const id = await st.criar("backend", nova());
    const s = await encerrada();
    await st.salvar(id, s, registroDa(s));
    r.andar(24 * HORA);
    assert.ok(await st.ler(id), "encerrada ainda dentro das 24 h");
    r.andar(1);
    assert.equal(await st.ler(id), undefined);
  });

  test(`VC-25 [${nome}]: sessão OCUPADA (avaliando) nunca vence`, async (t) => {
    const r = relogio();
    const st = await abrir(t, { limite: 1, agora: r.agora });
    if (!st) return;
    const id = await st.criar("backend", nova());
    await st.ocupar(id);
    r.andar(48 * HORA);
    assert.ok(await st.ler(id));
    await assert.rejects(st.criar("backend", nova()), LotadoError);
  });

  test(`store [${nome}]: congela uma CÓPIA; a vaga e a config de quem chamou continuam editáveis`, async (t) => {
    const st = await abrir(t);
    if (!st) return;
    const minhaVaga = structuredClone(vaga);
    const minhaConfig = structuredClone(DEFAULT_CONFIG);
    await st.criar("backend", comecarSessao(minhaVaga, minhaConfig, "fake"));
    assert.equal(Object.isFrozen(minhaVaga), false);
    assert.equal(Object.isFrozen(minhaConfig), false);
  });
}

// Só da memória: ela vive dentro do processo, então um store novo não conhece a sessão do outro.
test("VC-25 [memória]: store novo não conhece sessão de outro (servidor reiniciou)", async () => {
  const id = await storeNaMemoria().criar("backend", nova());
  assert.equal(await storeNaMemoria().ler(id), undefined);
});

// Só do Postgres: o banco vive fora do processo, então um store NOVO (o servidor reiniciou) lê a sessão.
test("VC-36 [postgres]: outro store no mesmo banco lê a sessão (o servidor reiniciou)", async (t) => {
  const primeiro = await noBanco();
  if (!primeiro) return t.skip("sem banco: suba com `docker compose up -d`");
  const id = await primeiro.criar("backend", nova());
  const s = await darPasso((await primeiro.ler(id))!.sessao, resposta(0), claudeBom());
  await primeiro.salvar(id, s, registroDa(s));
  const pool = (await bancoDeTeste("contrato_store"))!;
  const depoisDeReiniciar = storePostgres(pool);
  assert.deepEqual((await depoisDeReiniciar.ler(id))?.sessao, s);
});

// ---- VC-37: retenção (só no banco: a memória já some ao desligar) ----

test("VC-37: a retenção é de 30 dias", () => {
  assert.equal(RETENCAO_MS, 30 * 24 * HORA);
});

test("VC-37 [postgres]: apaga de vez só o que passou de 30 dias sem uso", async (t) => {
  const pool = await bancoDeTeste("contrato_store");
  if (!pool) return t.skip("sem banco: suba com `docker compose up -d`");
  await pool.query("TRUNCATE sessoes");
  const r = relogio();
  const st = storePostgres(pool, { agora: r.agora });
  const velha = await st.criar("backend", nova());
  r.andar(2 * 24 * HORA);
  const nova2 = await st.criar("backend", nova());
  r.andar(28 * 24 * HORA + HORA); // velha: 30 dias + 1 h; nova2: 28 dias + 1 h
  assert.equal(await st.apagarAntigas(), 1);
  const ficaram = (await pool.query<{ id: string }>("SELECT id FROM sessoes")).rows.map((l) => l.id);
  assert.deepEqual(ficaram, [nova2]);
  assert.ok(!ficaram.includes(velha));
});

test("VC-37 [postgres]: exatamente 30 dias ainda fica; ocupada nunca é apagada", async (t) => {
  const pool = await bancoDeTeste("contrato_store");
  if (!pool) return t.skip("sem banco: suba com `docker compose up -d`");
  await pool.query("TRUNCATE sessoes");
  const r = relogio();
  const st = storePostgres(pool, { agora: r.agora });
  await st.criar("backend", nova());
  const ocupada = await st.criar("backend", nova());
  await st.ocupar(ocupada);
  r.andar(RETENCAO_MS);
  assert.equal(await st.apagarAntigas(), 0, "30 dias exatos: ainda fica");
  r.andar(1);
  assert.equal(await st.apagarAntigas(), 1, "só a livre sai");
  assert.equal((await pool.query("SELECT id FROM sessoes WHERE id = $1", [ocupada])).rowCount, 1);
});

// ---- VC-38: banco fora do ar vira um erro com nome (quem traduz para 503 é a API) ----

test("VC-38: banco fora do ar → toda operação rejeita com BancoIndisponivel (o erro original fica só no `cause`)", async () => {
  const morto = new pg.Pool({ connectionString: "postgres://x:y@127.0.0.1:9/nada", connectionTimeoutMillis: 300 });
  morto.on("error", () => {});
  const st = storePostgres(morto);
  const s = nova();
  const id = "22222222-2222-4222-8222-222222222222";
  await assert.rejects(st.criar("backend", s), BancoIndisponivel);
  await assert.rejects(st.ler(id), BancoIndisponivel);
  await assert.rejects(st.salvar(id, s, registroDa(s)), BancoIndisponivel);
  await assert.rejects(st.ocupar(id), BancoIndisponivel);
  assert.equal(await st.ocupada(id), false, "a trava não ficou presa");
  await assert.rejects(st.apagarAntigas(), BancoIndisponivel);
  await morto.end();
});

// ---- VC-36 (A23): nenhuma consulta monta SQL juntando texto ----
import { readFileSync } from "node:fs";

test("VC-36: as consultas ao banco usam parâmetros ($1...), nunca ${...} dentro do SQL", () => {
  for (const arq of ["postgres.ts", "consulta.ts", "gastos.ts", "contas.ts"]) {
    const fonte = readFileSync(new URL(`../src/store/${arq}`, import.meta.url), "utf8");
    const sqlComTexto = fonte.match(/`[^`]*\b(?:SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{[^`]*`/g) ?? [];
    assert.deepEqual(sqlComTexto, [], arq);
    // e toda chamada ao banco passa a lista de valores separada
    assert.doesNotMatch(fonte, /\.query(?:<[^>]*>)?\(\s*"[^"]*"\s*\+/, arq);
  }
});

// ---- Revisão da etapa B (I2): banco que aceita a conexão mas não responde ----
import { criarPool } from "../src/store/postgres.ts";
import { URL_TESTE } from "./apoio-banco.ts";

test("VC-38: as consultas têm prazo (10 s no servidor)", async () => {
  const { PRAZO_CONSULTA_MS } = await import("../src/store/postgres.ts");
  assert.equal(PRAZO_CONSULTA_MS, 10_000);
});

test("VC-38 [postgres]: banco travado → a operação desiste no prazo com BancoIndisponivel e a trava é solta", async (t) => {
  const pool = await bancoDeTeste("trava_banco");
  if (!pool) return t.skip("sem banco: suba com `docker compose up -d`");
  await pool.query("TRUNCATE sessoes");
  const id = await storePostgres(pool).criar("backend", nova());
  const rapido = criarPool(URL_TESTE, { consultaMs: 300, options: "-c search_path=trava_banco" });
  const travador = await pool.connect();
  try {
    await travador.query("BEGIN");
    await travador.query("LOCK TABLE sessoes IN ACCESS EXCLUSIVE MODE"); // o banco "pendura" para os outros
    const st = storePostgres(rapido);
    const inicio = Date.now();
    await assert.rejects(st.ocupar(id), BancoIndisponivel);
    assert.ok(Date.now() - inicio < 5000, "desistiu no prazo");
    assert.equal(await st.ocupada(id), false, "a trava foi solta");
  } finally {
    await travador.query("ROLLBACK").catch(() => {});
    travador.release();
    await rapido.end();
  }
});

// ---- revisão do PR: conexão parada que cai não some em silêncio ----

test("VC-38/VC-39: conexão do pool que cai vira linha de erro no log (nome e código), sem derrubar o processo", async () => {
  const { criarPool } = await import("../src/store/postgres.ts");
  const { criarRegistrador } = await import("../src/log/registro.ts");
  const linhas: string[] = [];
  const pool = criarPool("postgres://ninguem:x@127.0.0.1:9/nada", { registrar: criarRegistrador((l) => linhas.push(l)) });
  try {
    pool.emit("error", Object.assign(new Error("terminating connection senha=segredo"), { code: "57P01" }));
    assert.equal(linhas.length, 1);
    const e = JSON.parse(linhas[0]);
    assert.deepEqual([e.evento, e.onde, e.nome, e.codigo], ["erro", "pool", "Error", "57P01"]);
    assert.ok(!linhas[0].includes("segredo"));
  } finally {
    await pool.end();
  }
});

// ---- revisão do PR: gravar que não grava nada não pode passar em silêncio ----

test("VC-36 [postgres]: a linha some no meio do salvar → erro 'sessão não existe', igual à memória (o turno nunca some calado)", async (t) => {
  const pool = await bancoDeTeste("contrato_store");
  if (!pool) return t.skip("sem banco: suba com `docker compose up -d`");
  await pool.query("TRUNCATE sessoes");
  // Conexão "espiã": logo antes do UPDATE do salvar, apaga a linha (como um DELETE feito à mão no banco).
  const espia = {
    query: async (sql: string, valores?: unknown[]) => {
      if (sql.startsWith("UPDATE sessoes")) await pool.query("DELETE FROM sessoes WHERE id = $1", [valores![0]]);
      return pool.query(sql, valores);
    },
  } as unknown as pg.Pool;
  const st = storePostgres(espia);
  const id = await st.criar("backend", nova());
  const s = await darPasso(nova(), resposta(0), claudeBom());
  await assert.rejects(st.salvar(id, s, registroDa(s)), /sessão não existe/);
});

test("VC-55 [postgres]: banco criado antes da etapa A ganha a coluna da conta sem perder as entrevistas", async (t) => {
  const pool = await bancoDeTeste("banco_antigo");
  if (!pool) return t.skip("sem banco: suba com `docker compose up -d`");
  await pool.query("TRUNCATE sessoes");
  await pool.query("ALTER TABLE sessoes DROP COLUMN conta_id");
  await pool.query("INSERT INTO sessoes (id, vaga_id, sessao, registro, encerrada, perguntas, criada_em, atualizada_em) VALUES ($1, 'backend', '{}', '{}', false, 0, 1, 1)", [UUID_QUE_NAO_EXISTE]);
  const { prepararBanco } = await import("../src/store/postgres.ts");
  await prepararBanco(pool);
  await prepararBanco(pool); // ligar de novo não quebra
  assert.deepEqual((await pool.query("SELECT vaga_id, conta_id FROM sessoes")).rows, [{ vaga_id: "backend", conta_id: null }]);
});
