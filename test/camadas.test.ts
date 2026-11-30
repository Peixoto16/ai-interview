// A API em CAMADAS (Fase 7): router → controller → service → store, com os models no meio.
// Cada camada testada sozinha, e testes de "estrutura" que provam quem pode conhecer quem.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerComecar, lerResposta, LIMITE_RESPOSTA } from "../src/api/models/pedidos.ts";
import { resultadoVisivel } from "../src/api/models/respostas.ts";
import { SessaoNaoEncontrada, EntrevistaEncerrada, SessaoOcupada, ServidorCheio, VagaDesconhecida } from "../src/api/models/erros.ts";
import { criarServicoDeEntrevista } from "../src/api/services/entrevista.service.ts";
import type { DepsDoServico } from "../src/api/services/entrevista.service.ts";
import { storeNaMemoria } from "../src/store/sessoes.ts";
import { registroDa, comecarSessao } from "../src/loop/passo.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { DIMENSIONS } from "../src/harness/types.ts";
import type { LlmCall } from "../src/llm/types.ts";
import { vaga, resposta, claudeBom } from "./apoio.ts";

// ---- models: o formato do que entra ----

test("models: lerComecar aceita só {vagaId: texto}", () => {
  assert.deepEqual(lerComecar('{"vagaId":"backend"}'), { ok: true, dado: { vagaId: "backend" } });
  for (const ruim of ["{x", "[]", "null", "", '{"vagaId":5}', "{}", '{"vagaId":"b","sessionId":"x"}']) {
    assert.equal(lerComecar(ruim).ok, false, ruim);
  }
});

test("models: lerResposta aceita só {resposta: texto não vazio de até 4000}", () => {
  assert.deepEqual(lerResposta('{"resposta":"oi"}'), { ok: true, dado: { resposta: "oi" } });
  assert.equal(lerResposta(JSON.stringify({ resposta: "x".repeat(LIMITE_RESPOSTA) })).ok, true);
  for (const ruim of ['{"resposta":"  "}', '{"resposta":1}', JSON.stringify({ resposta: "x".repeat(LIMITE_RESPOSTA + 1) }), '{"resposta":"a","b":1}']) {
    assert.equal(lerResposta(ruim).ok, false, ruim.slice(0, 40));
  }
});

test("models: resultadoVisivel mostra só nota final, notas por área e revisão humana", () => {
  const s = registroDa(comecarSessao(vaga, DEFAULT_CONFIG, "fake"));
  assert.deepEqual(Object.keys(resultadoVisivel(s)).sort(), ["finalScore", "notas", "revisaoHumana"]);
  assert.equal(resultadoVisivel(s).revisaoHumana, true); // sem nota → revisão
});

test("models: se faltar a nota de alguma das 4 áreas, notas = null e vai para revisão humana", () => {
  const base = registroDa(comecarSessao(vaga, DEFAULT_CONFIG, "fake"));
  const tres = DIMENSIONS.slice(0, 3).map((d) => ({ dimension: d, score: 4 }));
  const r = { ...base, dimensionScores: tres, result: { ...base.result, finalScore: 80, flags: [], incomplete: false } } as typeof base;
  const v = resultadoVisivel(r);
  assert.equal(v.notas, null);
  assert.equal(v.revisaoHumana, true);
  assert.ok(!JSON.stringify(v).includes("undefined"));
});

// ---- service: o "como" da entrevista, sem HTTP ----

function deps(extra: Partial<DepsDoServico> = {}): DepsDoServico {
  return { store: storeNaMemoria(), vagas: new Map([["backend", vaga]]), call: claudeBom(), config: DEFAULT_CONFIG, model: "fake", ...extra };
}

test("service: começar, responder e ver (sem nenhum status HTTP)", async () => {
  const sv = criarServicoDeEntrevista(deps());
  const { sessionId, pergunta } = sv.comecar("backend");
  assert.equal(pergunta, vaga.openingQuestion);
  assert.deepEqual(sv.ver(sessionId), { encerrada: false, pergunta });
  const r = await sv.responder(sessionId, resposta(0));
  assert.ok("pergunta" in r && typeof r.pergunta === "string");
});

test("service: cada problema vira um ERRO COM NOME (quem traduz para HTTP é o controller)", async () => {
  const sv = criarServicoDeEntrevista(deps({ store: storeNaMemoria({ limite: 1 }) }));
  assert.throws(() => sv.comecar("inventada"), VagaDesconhecida);
  const { sessionId } = sv.comecar("backend");
  assert.throws(() => sv.comecar("backend"), ServidorCheio);
  await assert.rejects(sv.responder("00000000-0000-4000-8000-000000000000", "oi"), SessaoNaoEncontrada);
  assert.throws(() => sv.ver("00000000-0000-4000-8000-000000000000"), SessaoNaoEncontrada);
  for (let i = 0; i < 20 && !sv.ver(sessionId).encerrada; i++) await sv.responder(sessionId, resposta(i));
  await assert.rejects(sv.responder(sessionId, "mais"), EntrevistaEncerrada);
});

test("service: listarVagas devolve só id, titulo e descricao (sem HTTP)", () => {
  assert.deepEqual(criarServicoDeEntrevista(deps()).listarVagas(), [{ id: "backend", titulo: vaga.titulo, descricao: vaga.descricao }]);
});

test("service: segunda resposta ao mesmo tempo → SessaoOcupada", async () => {
  let soltar!: () => void;
  const espera = new Promise<void>((r) => (soltar = r));
  const lenta: LlmCall = async () => {
    await espera;
    return { saida: { nextQuestion: "Outra pergunta?", done: false }, modelo: "x" };
  };
  const sv = criarServicoDeEntrevista(deps({ call: lenta }));
  const { sessionId } = sv.comecar("backend");
  const primeira = sv.responder(sessionId, "primeira");
  await assert.rejects(sv.responder(sessionId, "segunda"), SessaoOcupada);
  soltar();
  await primeira;
});

// ---- estrutura: quem pode conhecer quem ----

const fonte = (arq: string) =>
  readFileSync(new URL(`../src/api/${arq}`, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//")) // comentários podem explicar HTTP à vontade
    .join("\n");

test("estrutura: o service NÃO conhece HTTP (sem status, sem Pedido/Resposta)", () => {
  const sv = fonte("services/entrevista.service.ts");
  assert.doesNotMatch(sv, /\bstatus\b|\b[45]\d\d\b|Pedido|Resposta\b|node:http/);
});

test("estrutura: o controller NÃO mexe no laço nem no store (só fala com o service)", () => {
  const ct = fonte("controllers/sessoes.controller.ts");
  assert.doesNotMatch(ct, /loop\/|store\/|harness\/|darPasso|applyTurn/);
});

test("estrutura: o router só escolhe o controller (não chama service nem store)", () => {
  const rt = fonte("router.ts");
  assert.doesNotMatch(rt, /services\/|store\/|loop\/|harness\//);
});

test("estrutura: os models não importam nada de fora da API (são só formatos)", () => {
  for (const m of ["models/pedidos.ts", "models/erros.ts"]) assert.doesNotMatch(fonte(m), /from "\.\.\/\.\.\/(loop|store|llm)/, m);
});
