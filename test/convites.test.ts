// Etapa A (VC-47, VC-48, VC-49): o convite. Primeiro as regras do código (puras), depois o banco.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { gerarCodigo, normalizarCodigo, impressaoDoCodigo } from "../src/convite/codigo.ts";
import { convitesPostgres } from "../src/store/convites.ts";
import { BancoIndisponivel } from "../src/store/sessoes.ts";
import { bancoDeTeste, fecharBancos } from "./apoio-banco.ts";

after(fecharBancos);
const SEM_BANCO = "sem banco: suba com `docker compose up -d`";

async function abrir() {
  const pool = await bancoDeTeste("convites");
  if (!pool) return undefined;
  await pool.query("TRUNCATE convites");
  return { pool, c: convitesPostgres(pool) };
}

// ---- o código ----

test("VC-47: o código aceita o jeito que as pessoas digitam", () => {
  for (const t of ["7K2P-X9QM-40RD", " 7k2p x9qm 4ord ", "7K2PX9QM4ORD", "7K2P–X9QM—40RD"]) assert.equal(normalizarCodigo(t), "7K2PX9QM40RD", t);
  assert.equal(normalizarCodigo("7K2P-X9QM-I1LD"), "7K2PX9QM111D");
  for (const t of ["", "7K2P", "7K2P-X9QM-40RDX", "7K2P-X9QM-40R*", "7K2P-X9QM-40RU"]) assert.equal(normalizarCodigo(t), null, t);
});

test("VC-47: o código sai no formato, e o que foi gerado volta igual", () => {
  const c = gerarCodigo();
  assert.match(c, /^[0-9A-HJKMNP-TV-Z]{4}(-[0-9A-HJKMNP-TV-Z]{4}){2}$/);
  assert.equal(normalizarCodigo(c), c.replaceAll("-", ""));
});

test("VC-47: cada byte sorteado escolhe um símbolo, sem preferir nenhum (32 símbolos, 256 = 8 × 32)", () => {
  const contagem = new Map<string, number>();
  for (let b = 0; b < 256; b++) {
    const s = gerarCodigo(new Uint8Array(12).fill(b))[0];
    contagem.set(s, (contagem.get(s) ?? 0) + 1);
  }
  assert.equal(contagem.size, 32);
  assert.ok([...contagem.values()].every((n) => n === 8));
  assert.equal(new Set(Array.from({ length: 200 }, () => gerarCodigo())).size, 200, "sorteado de verdade: não repete");
});

// ---- o banco ----

test("VC-48 [postgres]: com 1 uso e 10 pedidos juntos, exatamente 1 começa", async (t) => {
  const b = await abrir();
  if (!b) return t.skip(SEM_BANCO);
  const { id, codigo } = await b.c.criar("Ana", 1);
  const r = await Promise.all(Array.from({ length: 10 }, () => b.c.usar(codigo)));
  assert.deepEqual(r.filter((x) => x.ok), [{ ok: true, conviteId: id }]);
  assert.equal(r.filter((x) => !x.ok && x.motivo === "esgotado").length, 9);
  assert.equal((await b.c.listar())[0].usadas, 1);
});

test("VC-48 [postgres]: devolver volta 1 uso, só desse convite, e nunca fica abaixo de 0", async (t) => {
  const b = await abrir();
  if (!b) return t.skip(SEM_BANCO);
  const ana = await b.c.criar("Ana", 2);
  const bia = await b.c.criar("Bia", 2);
  await b.c.usar(ana.codigo);
  await b.c.usar(bia.codigo);
  await b.c.devolver(ana.id);
  await b.c.devolver(ana.id);
  assert.deepEqual((await b.c.listar()).map((c) => [c.nome, c.usadas]).sort(), [["Ana", 0], ["Bia", 1]]);
});

test("VC-48 [postgres]: inexistente, torto e cancelado são todos 'invalido' (mesmo se o cancelado estava esgotado)", async (t) => {
  const b = await abrir();
  if (!b) return t.skip(SEM_BANCO);
  const invalido = { ok: false, motivo: "invalido" };
  assert.deepEqual(await b.c.usar("7K2P-X9QM-40RD"), invalido);
  assert.deepEqual(await b.c.usar("nada a ver"), invalido);
  assert.deepEqual(await b.c.usar("'; DROP TABLE convites; --"), invalido);
  const x = await b.c.criar("Ana", 1);
  assert.equal(await b.c.cancelar(x.id), true);
  assert.deepEqual(await b.c.usar(x.codigo), invalido);
  const y = await b.c.criar("Bia", 1);
  await b.c.usar(y.codigo);
  await b.c.cancelar(y.id);
  assert.deepEqual(await b.c.usar(y.codigo), invalido);
  assert.equal((await b.c.listar()).length, 2, "a tabela continua lá");
});

test("VC-47 [postgres]: o banco guarda só a impressão; o código não está em nenhuma coluna", async (t) => {
  const b = await abrir();
  if (!b) return t.skip(SEM_BANCO);
  const { codigo } = await b.c.criar("Ana", 3);
  const puro = normalizarCodigo(codigo)!;
  const linhas = JSON.stringify((await b.pool.query("SELECT * FROM convites")).rows);
  assert.ok(!linhas.includes(codigo) && !linhas.includes(puro));
  assert.ok(linhas.includes(impressaoDoCodigo(puro)));
  assert.match(impressaoDoCodigo(puro), /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(await b.c.listar()).includes(impressaoDoCodigo(puro)), "a lista não mostra nem a impressão");
});

test("VC-49 [postgres]: criar, listar (o mais novo primeiro) e cancelar", async (t) => {
  const b = await abrir();
  if (!b) return t.skip(SEM_BANCO);
  const antes = Date.now();
  const ana = await b.c.criar("  Ana   Paula ", 3);
  const bia = await b.c.criar("Bia", 50);
  await b.c.usar(ana.codigo);
  const lista = await b.c.listar();
  assert.deepEqual(lista.map(({ criadoEm, ...c }) => c), [
    { id: bia.id, nome: "Bia", limite: 50, usadas: 0, cancelado: false },
    { id: ana.id, nome: "Ana Paula", limite: 3, usadas: 1, cancelado: false },
  ]);
  assert.ok(lista[0].criadoEm >= antes && lista[0].criadoEm <= Date.now());
  assert.equal(await b.c.cancelar(ana.id), true);
  assert.equal(await b.c.cancelar(999_999), false, "convite que não existe");
  assert.equal((await b.c.listar())[1].cancelado, true);
});

test("VC-49 [postgres]: nome vazio ou comprido e limite fora de 1 a 50 são recusados", async (t) => {
  const b = await abrir();
  if (!b) return t.skip(SEM_BANCO);
  for (const nome of ["", "   ", "x".repeat(61)]) await assert.rejects(b.c.criar(nome, 1), /nome/);
  for (const n of [0, 51, -1, 1.5, NaN]) await assert.rejects(b.c.criar("Ana", n), /entrevistas/);
  assert.deepEqual(await b.c.listar(), []);
});

test("VC-38: banco fora do ar → toda operação de convite rejeita com BancoIndisponivel", async () => {
  const morto = new pg.Pool({ connectionString: "postgres://x:y@127.0.0.1:9/z", connectionTimeoutMillis: 500 });
  const c = convitesPostgres(morto);
  for (const p of [c.usar("7K2P-X9QM-40RD"), c.devolver(1), c.criar("Ana", 1), c.listar(), c.cancelar(1)]) await assert.rejects(p, BancoIndisponivel);
  await morto.end();
});
