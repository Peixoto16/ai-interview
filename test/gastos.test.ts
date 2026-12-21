// Etapa A (VC-50, VC-51, VC-54): a CAIXA do dia, onde fica anotado quanto já foi gasto.
// É um contrato, como o store: os mesmos testes rodam contra a memória e o Postgres.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { caixaNaMemoria, caixaPostgres } from "../src/store/gastos.ts";
import type { Caixa } from "../src/store/gastos.ts";
import { BancoIndisponivel } from "../src/store/sessoes.ts";
import { bancoDeTeste, fecharBancos } from "./apoio-banco.ts";

after(fecharBancos);

const HOJE = "2026-12-18";
const ONTEM = "2026-12-17";
const SEM_BANCO = "sem banco: suba com `docker compose up -d`";

async function noBanco(): Promise<Caixa | undefined> {
  const pool = await bancoDeTeste("contrato_gastos");
  if (!pool) return undefined;
  await pool.query("TRUNCATE gastos");
  return caixaPostgres(pool);
}

const FABRICAS: [string, () => Promise<Caixa | undefined>][] = [
  ["memória", async () => caixaNaMemoria()],
  ["postgres", noBanco],
];

for (const [nome, fabrica] of FABRICAS) {
  test(`VC-51 [${nome}]: 10 reservas de 30 ao mesmo tempo com corte 100 → só 3 passam`, async (t) => {
    const c = await fabrica();
    if (!c) return t.skip(SEM_BANCO);
    const r = await Promise.all(Array.from({ length: 10 }, () => c.reservar(HOJE, 30, 100)));
    assert.equal(r.filter(Boolean).length, 3);
    assert.equal(await c.gastoDe(HOJE), 90);
    assert.equal(await c.reservar(HOJE, 10, 100), true, "o que cabe certinho passa");
    assert.equal(await c.reservar(HOJE, 1, 100), false);
  });

  test(`VC-51 [${nome}]: a primeira reserva do dia maior que o corte é recusada e nada fica anotado`, async (t) => {
    const c = await fabrica();
    if (!c) return t.skip(SEM_BANCO);
    assert.equal(await c.reservar(HOJE, 101, 100), false);
    assert.equal(await c.gastoDe(HOJE), 0);
  });

  test(`VC-51 [${nome}]: acertar troca a reserva pelo custo real e devolve o total do dia`, async (t) => {
    const c = await fabrica();
    if (!c) return t.skip(SEM_BANCO);
    await c.reservar(HOJE, 30, 100);
    assert.equal(await c.acertar(HOJE, -20), 10);
    assert.equal(await c.gastoDe(HOJE), 10);
    assert.equal(await c.acertar(HOJE, 5), 15, "custou mais que a reserva: também conta");
  });

  test(`VC-50 [${nome}]: um dia não mexe no outro; dia sem gasto é 0`, async (t) => {
    const c = await fabrica();
    if (!c) return t.skip(SEM_BANCO);
    await c.reservar(ONTEM, 100, 100);
    assert.equal(await c.gastoDe(HOJE), 0);
    assert.equal(await c.reservar(HOJE, 100, 100), true);
    assert.equal(await c.gastoDe(ONTEM), 100);
  });

  test(`VC-54 [${nome}]: ultimos(n) vem do dia mais novo para o mais velho, só com números`, async (t) => {
    const c = await fabrica();
    if (!c) return t.skip(SEM_BANCO);
    await c.reservar("2026-12-16", 5, 100);
    await c.reservar(HOJE, 30, 100);
    await c.contarEntrevista(HOJE);
    await c.contarEntrevista(HOJE);
    await c.contarEntrevista(ONTEM); // entrevista sem gasto ainda: o dia aparece
    assert.deepEqual(await c.ultimos(2), [
      { dia: HOJE, micro: 30, entrevistas: 2 },
      { dia: ONTEM, micro: 0, entrevistas: 1 },
    ]);
    assert.equal((await c.ultimos(7)).length, 3);
  });
}

test("VC-50 [postgres]: o gasto do dia sobrevive a reiniciar o servidor", async (t) => {
  const c = await noBanco();
  if (!c) return t.skip(SEM_BANCO);
  await c.reservar(HOJE, 42, 100);
  const outra = caixaPostgres((await bancoDeTeste("contrato_gastos"))!);
  assert.equal(await outra.gastoDe(HOJE), 42);
});

test("VC-38: banco fora do ar → toda operação da caixa rejeita com BancoIndisponivel", async () => {
  const morto = new pg.Pool({ connectionString: "postgres://x:y@127.0.0.1:9/z", connectionTimeoutMillis: 500 });
  const c = caixaPostgres(morto);
  for (const p of [c.reservar(HOJE, 1, 2), c.acertar(HOJE, 1), c.gastoDe(HOJE), c.contarEntrevista(HOJE), c.ultimos(7)]) {
    await assert.rejects(p, BancoIndisponivel);
  }
  await morto.end();
});
