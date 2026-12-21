// VC-52 (etapa A): no máximo N chamadas ao Claude ao mesmo tempo. As outras esperam a vez, em fila.
import { test } from "node:test";
import assert from "node:assert/strict";
import { comSemaforo } from "../src/llm/semaforo.ts";
import type { LlmCall, LlmRequest } from "../src/llm/types.ts";

const pedido = (user: string, signal?: AbortSignal): LlmRequest => ({ system: "", user, schema: {}, maxTokens: 1, signal });
const umInstante = () => new Promise((r) => setImmediate(r));

// Um Claude falso que só responde quando o teste manda.
function controlado() {
  const comecaram: string[] = [];
  const soltar = new Map<string, { ok: () => void; falhar: () => void }>();
  let rodando = 0;
  let pico = 0;
  const call: LlmCall = (req) => {
    comecaram.push(req.user);
    pico = Math.max(pico, ++rodando);
    return new Promise((ok, falha) =>
      soltar.set(req.user, {
        ok: () => (rodando--, ok({ saida: req.user, modelo: "x" })),
        falhar: () => (rodando--, falha(new Error("caiu"))),
      }),
    );
  };
  return { call, comecaram, soltar, pico: () => pico };
}

test("VC-52: com 12 chamadas e máximo 5, nunca há mais de 5 rodando, e elas entram na ordem de chegada", async () => {
  const c = controlado();
  const call = comSemaforo(c.call, 5);
  const nomes = Array.from({ length: 12 }, (_, i) => `c${i}`);
  const todas = nomes.map((n) => call(pedido(n)));
  await umInstante();
  assert.deepEqual(c.comecaram, nomes.slice(0, 5));
  for (const n of nomes) {
    c.soltar.get(n)!.ok();
    await umInstante();
  }
  assert.deepEqual((await Promise.all(todas)).map((r) => r.saida), nomes);
  assert.deepEqual(c.comecaram, nomes);
  assert.equal(c.pico(), 5);
});

test("VC-52: chamada que falha também libera a vaga", async () => {
  const c = controlado();
  const call = comSemaforo(c.call, 1);
  const a = call(pedido("a"));
  const b = call(pedido("b"));
  await umInstante();
  c.soltar.get("a")!.falhar();
  await assert.rejects(a, /caiu/);
  await umInstante();
  c.soltar.get("b")!.ok();
  assert.equal((await b).saida, "b");
});

test("VC-52: quem desiste na fila sai sem chamar, e quem está atrás continua", async () => {
  const c = controlado();
  const call = comSemaforo(c.call, 1);
  const a = call(pedido("a"));
  const desligar = new AbortController();
  const b = call(pedido("b", desligar.signal));
  const d = call(pedido("d"));
  await umInstante();
  desligar.abort();
  await assert.rejects(b);
  c.soltar.get("a")!.ok();
  await a;
  await umInstante();
  assert.deepEqual(c.comecaram, ["a", "d"]);
  c.soltar.get("d")!.ok();
  await d;
  // e a vaga não se perdeu nem dobrou: cabe uma nova, e só uma
  void call(pedido("e")).catch(() => {});
  void call(pedido("f")).catch(() => {});
  await umInstante();
  assert.deepEqual(c.comecaram, ["a", "d", "e"]);
});

test("VC-52: pedido que já chega cancelado nem entra na fila", async () => {
  const c = controlado();
  await assert.rejects(comSemaforo(c.call, 1)(pedido("a", AbortSignal.abort())));
  assert.deepEqual(c.comecaram, []);
});

test("VC-52: máximo que não é um inteiro positivo é erro (senão ninguém nunca seria atendido)", () => {
  for (const n of [0, -1, 1.5, NaN]) assert.throws(() => comSemaforo(async () => ({ saida: 1, modelo: "x" }), n));
});
