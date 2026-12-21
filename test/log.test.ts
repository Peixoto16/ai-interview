// VC-39 (etapa B): o LOG do servidor. Uma câmera sem som: mostra o que aconteceu (pedido, turno, fim,
// erro), nunca o que o candidato escreveu, a saída bruta da IA, a chave nem mensagem de erro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarRegistrador, eventoDeErro } from "../src/log/registro.ts";
import type { Evento } from "../src/log/registro.ts";
import { criarApi } from "../src/api/app.ts";
import { criarServidor } from "../src/api/servidor.ts";
import { storeNaMemoria, BancoIndisponivel } from "../src/store/sessoes.ts";
import { criarServicoDeEntrevista } from "../src/api/services/entrevista.service.ts";
import { ServicoIndisponivel } from "../src/api/models/erros.ts";
import type { SessionStore } from "../src/store/sessoes.ts";
import { registroDa } from "../src/loop/passo.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import type { LlmCall, LlmRequest } from "../src/llm/types.ts";
import { vaga, resposta, claudeBom, orcamentoLivre, contasLivres, contasComGente, COOKIE_DA_ANA } from "./apoio.ts";

// Junta as linhas escritas, como se fosse o terminal.
function capturar() {
  const linhas: string[] = [];
  const registrar = criarRegistrador((l) => linhas.push(l), () => new Date("2026-12-15T12:00:00Z"));
  const eventos = () => linhas.map((l) => JSON.parse(l) as Record<string, unknown>);
  return { linhas, registrar, eventos };
}

test("VC-39: cada linha é JSON com t e evento; texto longo é cortado; valor que não é simples é descartado", () => {
  const { linhas, registrar, eventos } = capturar();
  registrar({ evento: "aviso", texto: "x".repeat(500), obj: { a: 1 } as never, lista: [1] as never, n: 3, ok: true, nada: null });
  assert.equal(linhas.length, 1);
  assert.doesNotMatch(linhas[0], /\n/);
  const e = eventos()[0];
  assert.equal(Object.keys(e)[0], "t");
  assert.equal(e.t, "2026-12-15T12:00:00.000Z");
  assert.equal(e.evento, "aviso");
  assert.equal((e.texto as string).length, 200);
  assert.equal("obj" in e, false);
  assert.equal("lista" in e, false);
  assert.deepEqual([e.n, e.ok, e.nada], [3, true, null]);
});

test("VC-39: erro vira nome e código, nunca a mensagem", () => {
  const e = eventoDeErro("api", Object.assign(new Error("senha=abc postgres://u:p@h/db"), { code: "ECONNREFUSED" }));
  assert.deepEqual(e, { evento: "erro", onde: "api", nome: "Error", codigo: "ECONNREFUSED" });
  assert.deepEqual(eventoDeErro("api", "texto solto com senha"), { evento: "erro", onde: "api", nome: "desconhecido", codigo: null });
  assert.deepEqual(eventoDeErro("api", Object.assign(new TypeError("x"), { code: 42 })), { evento: "erro", onde: "api", nome: "TypeError", codigo: null });
});

// Um servidor de verdade (porta sorteada) com a API, o store em memória e o Claude falso.
async function servidorDeTeste(extra: { call?: LlmCall; store?: SessionStore; aoEncerrar?: Parameters<typeof criarApi>[0]["aoEncerrar"] } = {}) {
  const cap = capturar();
  const api = criarApi({
    store: extra.store ?? storeNaMemoria(),
    vagas: new Map([["backend", vaga]]),
    call: extra.call ?? claudeBom(),
    config: DEFAULT_CONFIG,
    model: "fake",
    contas: contasComGente(),
    orcamento: orcamentoLivre,
    registrar: cap.registrar,
    ...(extra.aoEncerrar ? { aoEncerrar: extra.aoEncerrar } : {}),
  });
  const srv = criarServidor(api, { registrar: cap.registrar });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const porta = (srv.address() as { port: number }).port;
  const pedir = async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await fetch(`http://127.0.0.1:${porta}${caminho}`, {
      method: metodo,
      headers: { "content-type": "application/json", cookie: COOKIE_DA_ANA },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
    return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
  };
  const fechar = () => new Promise<void>((ok) => srv.close(() => ok()));
  return { ...cap, pedir, fechar, base: `http://127.0.0.1:${porta}` };
}

const SEGREDO = "RESPOSTA-SECRETA-123 sk-ant-api03-FAKE";

test("VC-39: uma entrevista inteira gera pedido, turno e fim, sem vazar nada", async () => {
  // A IA falsa marca a saída dela; o avaliador falso devolve um motivo que cita a resposta (como o de verdade faz).
  const base = claudeBom();
  const call: LlmCall = async (req: LlmRequest) => {
    const r = await base(req);
    const s = r.saida as { nextQuestion: string };
    return { ...r, saida: { ...s, nextQuestion: `${s.nextQuestion} SAIDA-BRUTA` } };
  };
  const aoEncerrar = async (s: Parameters<typeof registroDa>[0]) => {
    const r = registroDa(s);
    return { ...r, meta: { ...r.meta, avaliacao: { promptVersion: "x", motivo: `prova curta demais ("${SEGREDO}")` } } };
  };
  const t = await servidorDeTeste({ call, aoEncerrar });
  try {
    const c = await t.pedir("POST", "/sessoes?x=1", { vagaId: "backend" });
    const id = c.corpo.sessionId as string;
    let respondidas = 0;
    for (let i = 0; i < 20; i++) {
      const r = await t.pedir("POST", `/sessoes/${id}/respostas`, { resposta: `${SEGREDO} ${resposta(i)}` });
      respondidas++;
      if (r.corpo.fim) break;
    }
    await t.pedir("GET", `/sessoes/${id}`);

    const tudo = t.linhas.join("\n");
    for (const proibido of ["RESPOSTA-SECRETA", "sk-ant", "SAIDA-BRUTA", "prova curta"]) assert.ok(!tudo.includes(proibido), `vazou: ${proibido}`);

    const ev = t.eventos();
    const pedidos = ev.filter((e) => e.evento === "pedido");
    assert.deepEqual(pedidos[0], { t: pedidos[0].t, evento: "pedido", metodo: "POST", caminho: "/sessoes", status: 201, ms: pedidos[0].ms });
    assert.equal(typeof pedidos[0].ms, "number");
    assert.equal(pedidos.length, respondidas + 2);
    const turnos = ev.filter((e) => e.evento === "turno");
    assert.equal(turnos.length, respondidas);
    assert.deepEqual(turnos.map((e) => e.turno), Array.from({ length: respondidas }, (_, i) => i + 1));
    assert.ok(turnos.every((e) => e.sessao === id && typeof e.planoB === "boolean" && typeof e.followUp === "boolean" && typeof e.ms === "number"));
    const fins = ev.filter((e) => e.evento === "fim");
    assert.equal(fins.length, 1);
    assert.equal(fins[0].sessao, id);
    assert.equal(fins[0].nota, null);
    assert.equal(fins[0].semNotaPorque, "avaliacao");
    assert.equal(fins[0].feedback, "nao-chamado");
    assert.equal(fins[0].bandeiras, 0);
    assert.equal(fins[0].perguntas, respondidas);
    assert.ok(["gate", "max"].includes(fins[0].motivoFim as string));
  } finally {
    await t.fechar();
  }
});

test("VC-39: plano B aparece no turno, com o tipo do motivo (chamada que falhou ou saída recusada)", async () => {
  let n = 0;
  const base = claudeBom();
  const call: LlmCall = async (req) => {
    n++;
    if (n === 2) throw new Error("rede caiu com sk-ant-api03-FAKE");
    if (n === 3) return { saida: { nada: "SAIDA-BRUTA" }, modelo: "x" };
    return base(req);
  };
  const t = await servidorDeTeste({ call });
  try {
    const id = (await t.pedir("POST", "/sessoes", { vagaId: "backend" })).corpo.sessionId as string;
    for (let i = 0; i < 3; i++) await t.pedir("POST", `/sessoes/${id}/respostas`, { resposta: resposta(i) });
    const turnos = t.eventos().filter((e) => e.evento === "turno");
    assert.deepEqual(turnos.map((e) => [e.planoB, e.motivoPlanoB]), [
      [false, null],
      [true, "chamada-falhou"],
      [true, "saida-recusada"],
    ]);
    assert.ok(!t.linhas.join("\n").includes("sk-ant"));
  } finally {
    await t.fechar();
  }
});

test("VC-39: erro interno vira evento de erro com nome e código, e o candidato recebe 500 curto", async () => {
  const quebrado = { ...storeNaMemoria(), ler: async () => { throw Object.assign(new Error("senha=abc"), { code: "XX" }); } } as SessionStore;
  const t = await servidorDeTeste({ store: quebrado });
  try {
    const r = await t.pedir("GET", "/sessoes/00000000-0000-4000-8000-000000000000");
    assert.equal(r.status, 500);
    const erros = t.eventos().filter((e) => e.evento === "erro");
    assert.deepEqual(erros.map((e) => [e.onde, e.nome, e.codigo]), [["api", "Error", "XX"]]);
    assert.ok(!t.linhas.join("\n").includes("senha"));
  } finally {
    await t.fechar();
  }
});

// ---- revisão do PR: banco caído e ordem do log ----

const bancoCaiu = () => new BancoIndisponivel(Object.assign(new Error("ECONNREFUSED 127.0.0.1:5433 senha=segredo"), { code: "ECONNREFUSED" }));

test("VC-39: o erro do banco leva o código que está dentro dele (cause), nunca a mensagem", () => {
  const e = eventoDeErro("banco", bancoCaiu());
  assert.deepEqual(e, { evento: "erro", onde: "banco", nome: "BancoIndisponivel", codigo: "ECONNREFUSED" });
});

test("VC-38/VC-39: o banco cai durante uma resposta → 503 E uma linha de erro no log (nome e código, sem a mensagem), sem linha de turno", async () => {
  const { linhas, registrar, eventos } = capturar();
  const base = storeNaMemoria();
  let caido = false;
  const store: SessionStore = { ...base, salvar: async (...a) => { if (caido) throw bancoCaiu(); return base.salvar(...a); } };
  const sv = criarServicoDeEntrevista({ store, vagas: new Map([["backend", vaga]]), call: claudeBom(), config: DEFAULT_CONFIG, model: "fake", contas: contasLivres, orcamento: orcamentoLivre, registrar });
  const { sessionId } = await sv.comecar("backend", 1);
  caido = true;
  await assert.rejects(sv.responder(sessionId, resposta(0), 1), ServicoIndisponivel);
  const erros = eventos().filter((e) => e.evento === "erro");
  assert.equal(erros.length, 1);
  assert.deepEqual([erros[0].onde, erros[0].nome, erros[0].codigo], ["banco", "BancoIndisponivel", "ECONNREFUSED"]);
  assert.equal(eventos().some((e) => e.evento === "turno"), false, "o turno não foi salvo: não pode aparecer no log");
  assert.ok(!linhas.join("").includes("segredo"));
});

// O fim com nota é a parte cara (a avaliação é paga): se o banco piscar ao gravar a nota, insiste.
function servicoComNota(store: SessionStore, registrar: ReturnType<typeof capturar>["registrar"], extra: { agoraMs?: () => number } = {}) {
  return criarServicoDeEntrevista({
    store, vagas: new Map([["backend", vaga]]), call: claudeBom(), config: DEFAULT_CONFIG, model: "fake", contas: contasLivres, orcamento: orcamentoLivre, registrar,
    esperasSalvarMs: [1, 1], ...extra,
    aoEncerrar: async (s) => { const r = registroDa(s); return { ...r, result: { ...r.result, finalScore: 77 } }; },
  });
}
async function responderAteOFim(sv: ReturnType<typeof criarServicoDeEntrevista>, id: string) {
  for (let i = 0; i < 20; i++) if ("fim" in (await sv.responder(id, resposta(i), 1))) return true;
  return false;
}

test("VC-38/VC-39: o banco pisca ao gravar a nota → tenta de novo, a nota fica guardada e o fim diz gravado", async () => {
  const { registrar, eventos } = capturar();
  const base = storeNaMemoria();
  let falhas = 0;
  const store: SessionStore = {
    ...base,
    salvar: async (id, s, r) => { if (r.result.finalScore !== null && falhas++ < 2) throw bancoCaiu(); return base.salvar(id, s, r); },
  };
  const sv = servicoComNota(store, registrar);
  const { sessionId } = await sv.comecar("backend", 1);
  assert.ok(await responderAteOFim(sv, sessionId), "o candidato recebe o fim normal");
  const visto = await sv.ver(sessionId, 1);
  assert.ok("resultado" in visto && visto.resultado.finalScore === 77, `a nota paga não se perdeu: ${JSON.stringify(visto)}`);
  const fins = eventos().filter((e) => e.evento === "fim");
  assert.equal(fins.length, 1);
  assert.deepEqual([fins[0].nota, fins[0].gravado], [77, true]);
});

test("VC-38/VC-39: o banco não volta ao gravar a nota → fim normal para o candidato, log diz gravado: false, sem nota inventada", async () => {
  const { registrar, eventos, linhas } = capturar();
  const base = storeNaMemoria();
  let tentativas = 0;
  const store: SessionStore = {
    ...base,
    salvar: async (id, s, r) => { if (r.result.finalScore !== null) { tentativas++; throw bancoCaiu(); } return base.salvar(id, s, r); },
  };
  const sv = servicoComNota(store, registrar);
  const { sessionId } = await sv.comecar("backend", 1);
  assert.ok(await responderAteOFim(sv, sessionId), "o candidato recebe o fim normal, não um erro");
  assert.equal(tentativas, 3, "tentou 3 vezes");
  const fins = eventos().filter((e) => e.evento === "fim");
  assert.equal(fins.length, 1);
  assert.deepEqual([fins[0].gravado, fins[0].semNotaPorque], [false, "banco"]);
  assert.ok(eventos().some((e) => e.evento === "erro" && e.onde === "banco" && e.codigo === "ECONNREFUSED"));
  assert.ok(!linhas.join("").includes("segredo"));
  const visto = await sv.ver(sessionId, 1); // o que ficou guardado: encerrada, sem nota, revisão humana
  assert.ok("resultado" in visto && visto.resultado.finalScore === null && visto.resultado.revisaoHumana === true, JSON.stringify(visto));
  assert.equal(await base.ocupada(sessionId), false, "a trava foi solta");
});

test("VC-39: a pessoa corta a conexão no meio do pedido → uma linha de pedido com abortado: true", async () => {
  let soltar!: () => void;
  const segurar = new Promise<void>((r) => (soltar = r));
  let chegou!: () => void;
  const chegouNaIA = new Promise<void>((r) => (chegou = r));
  const bom = claudeBom();
  let n = 0;
  const call: LlmCall = async (req: LlmRequest) => {
    if (++n === 1) { chegou(); await segurar; }
    return bom(req);
  };
  const t = await servidorDeTeste({ call });
  try {
    const { corpo } = await t.pedir("POST", "/sessoes", { vagaId: "backend" });
    const caminho = `/sessoes/${corpo.sessionId}/respostas`;
    const corte = new AbortController();
    const indo = fetch(`${t.base}${caminho}`, { method: "POST", headers: { "content-type": "application/json", cookie: COOKIE_DA_ANA }, body: JSON.stringify({ resposta: resposta(0) }), signal: corte.signal }).catch(() => "cortado");
    await chegouNaIA;
    corte.abort();
    assert.equal(await indo, "cortado");
    await new Promise((r) => setTimeout(r, 50));
    soltar();
    await new Promise((r) => setTimeout(r, 100));
    const deste = t.eventos().filter((e) => e.evento === "pedido" && e.caminho === caminho);
    assert.equal(deste.length, 1, "uma linha só");
    assert.equal(deste[0].abortado, true);
    const normal = t.eventos().find((e) => e.evento === "pedido" && e.caminho === "/sessoes")!;
    assert.equal("abortado" in normal, false, "pedido que terminou normal não ganha o campo");
  } finally {
    soltar();
    await t.fechar();
  }
});

test("VC-38: banco TRAVADO ao gravar a nota (falha lenta) → não insiste depois de 5 s; fim normal, gravado: false", async () => {
  const { registrar, eventos } = capturar();
  const base = storeNaMemoria();
  let relogio = 0;
  let tentativas = 0;
  const store: SessionStore = {
    ...base,
    salvar: async (id, s, r) => {
      if (r.result.finalScore === null) return base.salvar(id, s, r);
      tentativas++;
      relogio += 6_000; // cada tentativa "demora" 6 s (o banco não responde até o prazo da consulta)
      throw bancoCaiu();
    },
  };
  const sv = servicoComNota(store, registrar, { agoraMs: () => relogio });
  const { sessionId } = await sv.comecar("backend", 1);
  assert.ok(await responderAteOFim(sv, sessionId), "o candidato recebe o fim normal");
  assert.equal(tentativas, 1, "passou de 5 s: não tenta de novo (o pior caso cabe no prazo da tela)");
  const fins = eventos().filter((e) => e.evento === "fim");
  assert.deepEqual([fins[0].gravado, fins[0].semNotaPorque], [false, "banco"]);
});
