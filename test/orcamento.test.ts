// VC-50/VC-51/VC-54 (etapa A): o ORÇAMENTO em volta da chamada ao Claude. Reserva o pior caso antes,
// acerta com o gasto real depois. Claude falso: nenhum centavo gasto aqui.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarOrcamento, SemVerba } from "../src/gasto/orcamento.ts";
import { caixaNaMemoria } from "../src/store/gastos.ts";
import type { Caixa } from "../src/store/gastos.ts";
import { precoDe, custoMicro, reservaMicro } from "../src/gasto/precos.ts";
import { BancoIndisponivel } from "../src/store/sessoes.ts";
import { FalhaDaIA } from "../src/llm/types.ts";
import type { LlmCall, LlmRequest } from "../src/llm/types.ts";
import type { Evento } from "../src/log/registro.ts";
import { comecarSessao, darPasso, acabou } from "../src/loop/passo.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { vaga, resposta } from "./apoio.ts";

const preco = precoDe("claude-haiku-5-5");
const req: LlmRequest = { system: "regras", user: "RESPOSTA-SECRETA", schema: {}, maxTokens: 4000 };
const RESERVA = reservaMicro(preco, req);
const USO = { entrada: 2000, saida: 300 };
const CUSTO = custoMicro(preco, USO);
const MEIO_DIA = Date.parse("2026-12-18T15:00:00Z");
const HOJE = "2026-12-18";

function montar(op: { tetoMicro?: number; caixa?: Caixa; agora?: () => number; call?: LlmCall } = {}) {
  const caixa = op.caixa ?? caixaNaMemoria();
  const eventos: Evento[] = [];
  let chamadas = 0;
  const orc = criarOrcamento({ caixa, preco, tetoMicro: op.tetoMicro ?? 1_000_000, registrar: (e) => eventos.push(e), agora: op.agora ?? (() => MEIO_DIA) });
  const claude: LlmCall = op.call ?? (async () => ({ saida: { ok: true }, modelo: "x", uso: USO }));
  const call = orc.embrulhar(async (r) => (chamadas++, claude(r)));
  return { orc, caixa, call, eventos, chamadas: () => chamadas };
}

test("VC-50: pode começar enquanto o gasto está abaixo do teto; no teto, não", async () => {
  const { orc, caixa } = montar({ tetoMicro: 100 });
  assert.equal(await orc.podeComecar(), true);
  await caixa.reservar(HOJE, 99, 1000);
  assert.equal(await orc.podeComecar(), true);
  await caixa.acertar(HOJE, 1);
  assert.equal(await orc.podeComecar(), false);
});

test("VC-50: no outro dia, o teto recomeça do zero", async () => {
  let t = MEIO_DIA;
  const { orc, caixa } = montar({ tetoMicro: 100, agora: () => t });
  await caixa.reservar(HOJE, 100, 1000);
  assert.equal(await orc.podeComecar(), false);
  t += 24 * 60 * 60_000;
  assert.equal(await orc.podeComecar(), true);
});

test("VC-51: a reserva cabe até 2 vezes o teto; passou, lança SemVerba e o Claude NÃO é chamado", async () => {
  // teto = metade da reserva, então o corte (2x) é exatamente uma reserva
  const teto = Math.ceil(RESERVA / 2);
  const justo = montar({ tetoMicro: teto });
  await justo.call(req);
  assert.equal(justo.chamadas(), 1);

  const cheio = montar({ tetoMicro: teto });
  await cheio.caixa.reservar(HOJE, 2, 1000);
  await assert.rejects(cheio.call(req), SemVerba);
  assert.equal(cheio.chamadas(), 0);
  assert.equal(await cheio.caixa.gastoDe(HOJE), 2, "a tentativa recusada não soma nada");
});

test("VC-51: chamadas ao mesmo tempo não passam do corte (a reserva conta antes da resposta)", async () => {
  const teto = Math.ceil((RESERVA * 3) / 2); // o corte deixa 3 reservas
  const { call, chamadas } = montar({ tetoMicro: teto, call: () => new Promise(() => {}) });
  for (let i = 0; i < 10; i++) void call(req).catch(() => {});
  await new Promise((r) => setImmediate(r));
  assert.equal(chamadas(), 3);
});

test("VC-51: durante a chamada vale a reserva; depois da resposta, o custo real", async () => {
  let durante = 0;
  const caixa = caixaNaMemoria();
  const { call } = montar({ caixa, call: async () => ((durante = await caixa.gastoDe(HOJE)), { saida: 1, modelo: "x", uso: USO }) });
  const r = await call(req);
  assert.equal(durante, RESERVA);
  assert.equal(await caixa.gastoDe(HOJE), CUSTO);
  assert.equal(r.saida, 1);
});

test("VC-51: resposta que não serviu também foi cobrada: acerta pelo uso, e o erro original sobe", async () => {
  const falha = new FalhaDaIA("resposta não é JSON", "texto", "nao-json", USO);
  const { call, caixa } = montar({ call: async () => { throw falha; } });
  await assert.rejects(call(req), (e) => e === falha);
  assert.equal(await caixa.gastoDe(HOJE), CUSTO);
});

test("VC-51: a API recusou o pedido (erro com status) → a reserva volta inteira", async () => {
  const { call, caixa } = montar({ call: async () => { throw Object.assign(new Error("limite"), { status: 429 }); } });
  await assert.rejects(call(req), /limite/);
  assert.equal(await caixa.gastoDe(HOJE), 0);
});

test("VC-51: sem saber quanto custou (prazo, conexão cortada, resposta sem uso), a reserva fica como gasto", async () => {
  const casos: LlmCall[] = [
    async () => { throw new Error("prazo estourado"); },
    async () => { throw Object.assign(new Error("conexão"), { status: undefined }); },
    async () => { throw new FalhaDaIA("vazia", "", "vazia"); },
    async () => ({ saida: 1, modelo: "x" }),
  ];
  for (const c of casos) {
    const { call, caixa } = montar({ call: c });
    await call(req).catch(() => {});
    assert.equal(await caixa.gastoDe(HOJE), RESERVA);
  }
});

test("VC-51: reservou antes da meia-noite e acertou depois → o acerto vai para o dia da reserva", async () => {
  let t = Date.parse("2026-12-19T02:59:30Z"); // 23:59 de 18/12 em São Paulo
  const { call, caixa } = montar({ agora: () => t, call: async () => ((t += 60_000), { saida: 1, modelo: "x", uso: USO }) });
  await call(req);
  assert.equal(await caixa.gastoDe("2026-12-18"), CUSTO);
  assert.equal(await caixa.gastoDe("2026-12-19"), 0);
});

test("VC-51: se o acerto falhar no banco, a resposta da IA não se perde, e o log avisa", async () => {
  const caixa = { ...caixaNaMemoria(), acertar: async () => { throw new BancoIndisponivel(new Error("senha=segredo")); } };
  const { call, eventos } = montar({ caixa });
  assert.deepEqual((await call(req)).saida, { ok: true });
  assert.deepEqual(eventos.map((e) => [e.evento, e.onde]), [["erro", "gasto"]]);
  assert.ok(!JSON.stringify(eventos).includes("segredo"));
});

test("VC-51: se a reserva falhar no banco, o Claude não é chamado (sem conta, sem gasto)", async () => {
  const caixa = { ...caixaNaMemoria(), reservar: async () => { throw new BancoIndisponivel(); } };
  const { call, chamadas } = montar({ caixa });
  await assert.rejects(call(req), BancoIndisponivel);
  assert.equal(chamadas(), 0);
});

test("VC-52: quem desistiu enquanto reservava não chama e devolve a reserva", async () => {
  const desligar = new AbortController();
  const base = caixaNaMemoria();
  const caixa = { ...base, reservar: async (d: string, m: number, c: number) => { const r = await base.reservar(d, m, c); desligar.abort(); return r; } };
  const { call, chamadas } = montar({ caixa });
  await assert.rejects(call({ ...req, signal: desligar.signal }));
  assert.equal(chamadas(), 0);
  assert.equal(await base.gastoDe(HOJE), 0);
});

test("VC-54: cada chamada registra tokens, custo e total do dia, e nada do pedido", async () => {
  const { call, eventos } = montar();
  await call(req);
  await call(req);
  assert.deepEqual(eventos, [
    { evento: "gasto", entrada: 2000, saida: 300, micro: CUSTO, hojeMicro: CUSTO },
    { evento: "gasto", entrada: 2000, saida: 300, micro: CUSTO, hojeMicro: 2 * CUSTO },
  ]);
  const semUso = montar({ call: async () => { throw new Error("prazo"); } });
  await semUso.call(req).catch(() => {});
  assert.deepEqual(semUso.eventos, [{ evento: "gasto", entrada: null, saida: null, micro: RESERVA, hojeMicro: RESERVA }]);
});

test("VC-54: contarEntrevista soma no dia de hoje", async () => {
  const { orc, caixa } = montar();
  await orc.contarEntrevista();
  assert.deepEqual(await caixa.ultimos(1), [{ dia: HOJE, micro: 0, entrevistas: 1 }]);
});

test("VC-51: sem verba no meio da entrevista, a pessoa recebe a pergunta de reserva e a entrevista chega ao fim", async () => {
  const { call, chamadas } = montar({ tetoMicro: 1 });
  let s = comecarSessao(vaga, DEFAULT_CONFIG, "fake");
  s = await darPasso(s, resposta(0), call);
  assert.equal(s.state.current?.question, vaga.fallbackQuestion);
  assert.equal(s.falhas[0].motivo, "teto de gasto do dia");
  for (let i = 1; i < 20 && !acabou(s); i++) s = await darPasso(s, resposta(i), call);
  assert.equal(s.state.done, true);
  assert.equal(chamadas(), 0);
});

test("teto que não é um inteiro positivo é erro de montagem", () => {
  for (const tetoMicro of [0, -1, NaN, 0.5]) assert.throws(() => criarOrcamento({ caixa: caixaNaMemoria(), preco, tetoMicro }));
});
