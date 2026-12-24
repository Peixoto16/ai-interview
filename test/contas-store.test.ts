// Etapa A (VC-48, VC-49, VC-56, VC-58): onde as contas ficam. O mesmo contrato para memória e Postgres.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { contasNaMemoria, contasPostgres } from "../src/store/contas.ts";
import type { Contas } from "../src/store/contas.ts";
import { BancoIndisponivel } from "../src/store/sessoes.ts";
import { bancoDeTeste, fecharBancos } from "./apoio-banco.ts";
import { storePostgres } from "../src/store/postgres.ts";
import { comecarSessao } from "../src/loop/passo.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { vaga } from "./apoio.ts";

after(fecharBancos);
const SEM_BANCO = "sem banco: suba com `docker compose up -d`";
const DIA = "2026-12-21";

async function banco() {
  const pool = await bancoDeTeste("contas");
  if (!pool) return undefined;
  await pool.query("TRUNCATE contas, entradas, sessoes");
  return pool;
}

const lugares: [string, (agora: () => number) => Promise<Contas | undefined>][] = [
  ["memória", async (agora) => contasNaMemoria({ agora })],
  ["postgres", async (agora) => { const p = await banco(); return p && contasPostgres(p, { agora }); }],
];

for (const [nome, abrir] of lugares) {
  test(`VC-48 [${nome}]: um e-mail tem uma conta só, mesmo com dois cadastros juntos`, async (t) => {
    const c = await abrir(Date.now);
    if (!c) return t.skip(SEM_BANCO);
    const r = await Promise.all([c.criar("Ana", "ana@x.com", "h1"), c.criar("Outra", "ana@x.com", "h2")]);
    assert.equal(r.filter((x) => x === null).length, 1);
    const ana = await c.porEmail("ana@x.com");
    assert.deepEqual({ id: ana!.id, nome: ana!.nome, email: ana!.email }, r.find((x) => x !== null));
    assert.ok(ana!.senhaGuardada === "h1" || ana!.senhaGuardada === "h2");
    assert.equal(await c.porEmail("bia@x.com"), undefined);
  });

  test(`VC-56 [${nome}]: sem a senha conferida (ou com ela vazia), a entrada não é gravada`, async (t) => {
    const c = await abrir(Date.now);
    if (!c) return t.skip(SEM_BANCO);
    const ana = (await c.criar("Ana", "ana@x.com", "h"))!;
    const semSenha = c.abrirEntrada as (id: number, i: string, v: number, s?: string) => Promise<boolean>;
    assert.equal(await semSenha(ana.id, "i1", 9000), false);
    assert.equal(await c.abrirEntrada(ana.id, "i2", 9000, ""), false);
    assert.equal(await c.contaDaEntrada("i1"), undefined);
    assert.equal(await c.contaDaEntrada("i2"), undefined);
    assert.equal(await c.abrirEntrada(ana.id, "i3", 9000, "h"), true);
  });

  test(`VC-56 [${nome}]: a entrada vale até vencer ou ser fechada`, async (t) => {
    let agora = 1000;
    const c = await abrir(() => agora);
    if (!c) return t.skip(SEM_BANCO);
    const ana = (await c.criar("Ana", "ana@x.com", "h"))!;
    await c.abrirEntrada(ana.id, "i1", 2000, "h");
    await c.abrirEntrada(ana.id, "i2", 9000, "h");
    assert.deepEqual(await c.contaDaEntrada("i1"), ana);
    assert.equal(await c.contaDaEntrada("nada"), undefined);
    agora = 2000;
    assert.equal(await c.contaDaEntrada("i1"), undefined, "venceu");
    assert.equal(await c.apagarEntradasVencidas(), 1);
    assert.deepEqual(await c.contaDaEntrada("i2"), ana);
    await c.fecharEntrada("i2");
    assert.equal(await c.contaDaEntrada("i2"), undefined);
  });

  test(`VC-58 [${nome}]: 10 pedidos juntos com limite 3 → 3 passam; devolver libera uma; outro dia recomeça`, async (t) => {
    const c = await abrir(Date.now);
    if (!c) return t.skip(SEM_BANCO);
    const ana = (await c.criar("Ana", "ana@x.com", "h"))!;
    const bia = (await c.criar("Bia", "bia@x.com", "h"))!;
    const r = await Promise.all(Array.from({ length: 10 }, () => c.usarVez(ana.id, DIA, 3)));
    assert.equal(r.filter(Boolean).length, 3);
    assert.equal(await c.usarVez(bia.id, DIA, 3), true, "uma conta não gasta a da outra");
    await c.devolverVez(ana.id, DIA);
    assert.equal(await c.usarVez(ana.id, DIA, 3), true);
    assert.equal(await c.usarVez(ana.id, DIA, 3), false);
    assert.equal(await c.usarVez(ana.id, "2026-12-22", 3), true);
    await c.devolverVez(ana.id, DIA); // devolução atrasada, de ontem: não mexe no dia de hoje
    assert.equal(await c.usarVez(ana.id, "2026-12-22", 3), true);
    assert.equal(await c.usarVez(ana.id, "2026-12-22", 3), true);
    assert.equal(await c.usarVez(ana.id, "2026-12-22", 3), false);
  });
}

async function comEntrevista(p: pg.Pool, id: string, contaId: number | null) {
  await p.query(
    "INSERT INTO sessoes (id, vaga_id, sessao, registro, encerrada, perguntas, criada_em, atualizada_em, conta_id) VALUES ($1, 'v', '{}', '{}', true, 1, 1, 1, $2)",
    [id, contaId],
  );
}

for (const [nome, abrir] of lugares) {
  test(`VC-49 [${nome}]: a entrada só é gravada se a senha conferida ainda for a da conta`, async (t) => {
    const c = await abrir(() => 1000);
    if (!c) return t.skip(SEM_BANCO);
    const ana = (await c.criar("Ana", "ana@x.com", "nova"))!;
    assert.equal(await c.abrirEntrada(ana.id, "velha", 9000, "antiga"), false);
    assert.equal(await c.contaDaEntrada("velha"), undefined);
    assert.equal(await c.abrirEntrada(ana.id, "boa", 9000, "nova"), true);
    assert.deepEqual(await c.contaDaEntrada("boa"), ana);
  });
}

test("VC-49 [postgres]: trocar a senha derruba até a entrada que estava sendo gravada naquele instante", async (t) => {
  const p = await banco();
  if (!p) return t.skip(SEM_BANCO);
  const c = contasPostgres(p, { agora: () => 1000 });
  const ana = (await c.criar("Ana", "ana@x.com", "h"))!;
  const entrando = await p.connect();
  await entrando.query("BEGIN");
  await entrando.query("SELECT 1 FROM contas WHERE id = $1 FOR SHARE", [ana.id]); // o que abrirEntrada faz
  await entrando.query("INSERT INTO entradas (impressao, conta_id, vence_em) VALUES ('i', $1, 9000)", [ana.id]);
  const troca = c.trocarSenha("ana@x.com", "nova");
  await new Promise((r) => setTimeout(r, 200)); // a troca já está esperando a linha da conta
  await entrando.query("COMMIT");
  entrando.release();
  assert.equal(await troca, true);
  assert.equal(await c.contaDaEntrada("i"), undefined);
});

test("VC-49 [postgres]: quem entra com a senha antiga no meio da troca espera a troca terminar, e não entra", async (t) => {
  const p = await banco();
  if (!p) return t.skip(SEM_BANCO);
  const c = contasPostgres(p, { agora: () => 1000 });
  const ana = (await c.criar("Ana", "ana@x.com", "antiga"))!;
  const trocando = await p.connect();
  await trocando.query("BEGIN");
  await trocando.query("UPDATE contas SET senha = 'nova' WHERE id = $1", [ana.id]);
  const entrada = c.abrirEntrada(ana.id, "i", 9000, "antiga");
  await new Promise((r) => setTimeout(r, 200));
  await trocando.query("COMMIT");
  trocando.release();
  assert.equal(await entrada, false);
  assert.equal(await c.contaDaEntrada("i"), undefined);
});

test("VC-49 [postgres]: o dono lista, troca a senha (e derruba as entradas) e apaga a conta com as entrevistas dela", async (t) => {
  const p = await banco();
  if (!p) return t.skip(SEM_BANCO);
  const c = contasPostgres(p, { agora: () => 1000 });
  const ana = (await c.criar("Ana", "ana@x.com", "h"))!;
  const bia = (await c.criar("Bia", "bia@x.com", "h"))!;
  await comEntrevista(p, "00000000-0000-4000-8000-000000000001", ana.id);
  await comEntrevista(p, "00000000-0000-4000-8000-000000000002", bia.id);
  await comEntrevista(p, "00000000-0000-4000-8000-000000000003", null);
  await c.abrirEntrada(ana.id, "ia", 9000, "h");
  await c.abrirEntrada(bia.id, "ib", 9000, "h");
  assert.deepEqual(await c.listar(), [
    { nome: "Bia", email: "bia@x.com", criadaEm: 1000, entrevistas: 1 },
    { nome: "Ana", email: "ana@x.com", criadaEm: 1000, entrevistas: 1 },
  ]);

  assert.equal(await c.trocarSenha("ana@x.com", "nova"), true);
  assert.equal((await c.porEmail("ana@x.com"))?.senhaGuardada, "nova");
  assert.equal(await c.contaDaEntrada("ia"), undefined, "quem estava dentro saiu");
  assert.deepEqual(await c.contaDaEntrada("ib"), bia);
  assert.equal(await c.trocarSenha("ninguem@x.com", "nova"), false);

  assert.equal(await c.apagar("ana@x.com"), true);
  assert.equal(await c.apagar("ana@x.com"), false);
  assert.equal(await c.porEmail("ana@x.com"), undefined);
  assert.deepEqual((await p.query("SELECT conta_id FROM sessoes ORDER BY id")).rows, [{ conta_id: bia.id }, { conta_id: null }]);
});

test("VC-38 [postgres]: banco fora vira BancoIndisponivel, em todas as operações", async () => {
  const p = new pg.Pool({ connectionString: "postgres://u:senha@127.0.0.1:9/z", connectionTimeoutMillis: 500 });
  const c = contasPostgres(p);
  for (const f of [() => c.criar("a", "b", "c"), () => c.porEmail("x"), () => c.contaDaEntrada("x"), () => c.usarVez(1, DIA, 3), () => c.listar(), () => c.apagar("x")]) {
    await assert.rejects(f(), BancoIndisponivel);
  }
  await p.end();
});

test("VC-49 [postgres] (5.6): apagar a conta no instante em que ela começa uma entrevista não deixa sessão sem dona", async (t) => {
  const p = await banco();
  if (!p) return t.skip(SEM_BANCO);
  const c = contasPostgres(p);
  const store = storePostgres(p);
  const sessao = comecarSessao(vaga, DEFAULT_CONFIG, "fake");
  // A ordem ruim: a vez já foi contada, a conta some, e só então a sessão é gravada.
  const ana = (await c.criar("Ana", "ana@x.com", "h"))!;
  assert.equal(await c.apagar("ana@x.com"), true);
  await assert.rejects(store.criar("backend", sessao, ana.id), BancoIndisponivel);
  // A ordem boa: a sessão nasce e depois a conta é apagada, levando a sessão junto.
  const bia = (await c.criar("Bia", "bia@x.com", "h"))!;
  await store.criar("backend", sessao, bia.id);
  assert.equal(await c.apagar("bia@x.com"), true);
  const orfas = await p.query("SELECT count(*)::int AS n FROM sessoes s WHERE NOT EXISTS (SELECT 1 FROM contas c WHERE c.id = s.conta_id)");
  assert.equal(orfas.rows[0].n, 0);
});
