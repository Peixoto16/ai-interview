// VC-32/VC-33 (Fase 9): rodar o probe inteiro e montar o relatório. Uma pergunta que quebra não
// para as outras, e a chave nunca aparece no relatório.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rodarProbe } from "../src/probe/rodar.ts";
import type { Pergunta, ClienteCru } from "../src/probe/perguntas.ts";

const clienteMudo: ClienteCru = { messages: { create: async () => ({ stop_reason: "end_turn", content: [] }) } };
const ctx = { cliente: clienteMudo, modelo: "claude-haiku-5-5", agora: () => new Date("2026-11-30T14:05:00Z") };

const ok = (id: string): Pergunta => ({ id, pergunta: `pergunta ${id}`, rodar: async () => ({ passou: true, status: 200, detalhe: "ok", ms: [10] }) });

test("VC-32: roda todas as perguntas, na ordem, e o relatório tem data, modelo e versão do SDK", async () => {
  const r = await rodarProbe({ ...ctx, perguntas: [ok("P1"), ok("P2")] });
  assert.deepEqual(r.resultados.map((x) => x.id), ["P1", "P2"]);
  assert.equal(r.resultados[0].pergunta, "pergunta P1");
  assert.equal(r.data, "2026-11-30T14:05:00.000Z");
  assert.equal(r.modelo, "claude-haiku-5-5");
  assert.match(r.sdk, /^\d+\.\d+\.\d+$/);
  assert.equal(r.passou, true);
});

test("VC-32: uma pergunta que lança não para as outras (vira falha com o motivo)", async () => {
  const quebra: Pergunta = { id: "P2", pergunta: "quebra", rodar: async () => { throw new Error("bug no probe"); } };
  const r = await rodarProbe({ ...ctx, perguntas: [ok("P1"), quebra, ok("P3")] });
  assert.deepEqual(r.resultados.map((x) => [x.id, x.passou]), [["P1", true], ["P2", false], ["P3", true]]);
  assert.equal(r.resultados[1].status, 0);
  assert.match(r.resultados[1].detalhe, /bug no probe/);
});

test("VC-32: o geral só passa se todas passaram", async () => {
  const falha: Pergunta = { id: "P2", pergunta: "x", rodar: async () => ({ passou: false, status: 400, detalhe: "não", ms: [] }) };
  assert.equal((await rodarProbe({ ...ctx, perguntas: [ok("P1"), falha] })).passou, false);
});

test("VC-32: as perguntas que vêm depois enxergam os resultados das anteriores", async () => {
  let viu: string[] = [];
  const olha: Pergunta = { id: "P4", pergunta: "x", rodar: async (_c, anteriores) => { viu = anteriores.map((a) => a.id); return { passou: true, status: 200, detalhe: "", ms: [] }; } };
  await rodarProbe({ ...ctx, perguntas: [ok("P1"), ok("P2"), olha] });
  assert.deepEqual(viu, ["P1", "P2"]);
});

test("VC-32: sem lista, usa as 7 perguntas de verdade (com o cliente dado) e o prazo padrão é 60 s", async () => {
  const r = await rodarProbe({ ...ctx, prazoMs: 50 });
  assert.deepEqual(r.resultados.map((x) => x.id), ["P1", "P2", "P3", "P4", "P5", "P6", "P7"]);
  assert.equal(r.prazoMs, 50);
  assert.equal((await rodarProbe({ ...ctx, perguntas: [] })).prazoMs, 60_000);
});

test("VC-33: a chave não aparece no relatório, nem quando um erro a repete", async () => {
  const antes = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "sk-ant-CHAVE-FALSA-DO-TESTE";
  try {
    const vaza: ClienteCru = {
      messages: {
        create: async () => {
          throw Object.assign(new Error("401: invalid x-api-key sk-ant-CHAVE-FALSA-DO-TESTE"), { status: 401 });
        },
      },
    };
    const quebra: Pergunta = { id: "PX", pergunta: "x", rodar: async () => { throw new Error("eco: sk-ant-CHAVE-FALSA-DO-TESTE"); } };
    const r1 = await rodarProbe({ ...ctx, cliente: vaza, prazoMs: 200 });
    const r2 = await rodarProbe({ ...ctx, perguntas: [quebra] });
    const tudo = JSON.stringify([r1, r2]);
    assert.ok(!tudo.includes("CHAVE-FALSA"), "a chave vazou no relatório");
    assert.ok(tudo.includes("[chave removida]"));
  } finally {
    if (antes === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = antes;
  }
});

test("VC-33: nenhum detalhe passa de 200 caracteres, mesmo com uma pergunta que devolve um texto gigante", async () => {
  const gigante: Pergunta = { id: "PG", pergunta: "x", rodar: async () => ({ passou: true, status: 200, detalhe: "z".repeat(5000), ms: [] }) };
  const r = await rodarProbe({ ...ctx, perguntas: [gigante] });
  assert.ok(r.resultados[0].detalhe.length <= 200);
});
