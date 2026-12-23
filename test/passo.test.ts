// VC-21 (Fase 7): o laço "virado do avesso". Cada resposta vira UM passo, e dar os passos um a um
// tem que dar exatamente a mesma sessão que o laço do terminal (runInterview).
import { test } from "node:test";
import assert from "node:assert/strict";
import { comecarSessao, darPasso, registroDa, acabou } from "../src/loop/passo.ts";
import type { SessaoEmAndamento } from "../src/loop/passo.ts";
import { runInterview } from "../src/loop/entrevista.ts";
import { FalhaDaIA } from "../src/llm/types.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { replay } from "../src/harness/session.ts";
import { vaga, resposta, claudeBom } from "./apoio.ts";

async function ateOFim(call = claudeBom()): Promise<SessaoEmAndamento> {
  let s = comecarSessao(vaga, DEFAULT_CONFIG, "fake");
  for (let i = 0; !acabou(s); i++) s = await darPasso(s, resposta(i), call);
  return s;
}

test("VC-21: dar os passos um a um gera a MESMA sessão gravada que runInterview", async () => {
  const s = await ateOFim();
  let i = 0;
  const r = await runInterview({ vaga, config: DEFAULT_CONFIG, call: claudeBom(), ask: async () => resposta(i++), model: "fake" });
  assert.deepEqual(registroDa(s), r.record);
  assert.equal(s.state.endReason, "gate");
});

test("VC-21: darPasso não altera a sessão antiga", async () => {
  const s = comecarSessao(vaga, DEFAULT_CONFIG, "fake");
  const antes = JSON.stringify(s);
  const depois = await darPasso(s, resposta(0), claudeBom());
  assert.equal(JSON.stringify(s), antes);
  assert.notEqual(depois, s);
  assert.equal(depois.turns.length, 1);
});

test("VC-16: darPasso faz exatamente uma chamada à IA", async () => {
  const ia = claudeBom();
  let s = comecarSessao(vaga, DEFAULT_CONFIG, "fake");
  s = await darPasso(s, resposta(0), ia);
  assert.equal(ia.pedidos.length, 1);
  s = await darPasso(s, resposta(1), ia);
  assert.equal(ia.pedidos.length, 2);
});

test("VC-14: falha da IA no passo vira plano B e fica gravada", async () => {
  const s = await darPasso(comecarSessao(vaga, DEFAULT_CONFIG, "fake"), resposta(0), async () => {
    throw new FalhaDaIA("recusa", "texto bruto");
  });
  assert.equal(s.falhas.length, 1);
  assert.equal(s.falhas[0].motivo, "recusa");
  assert.equal(s.falhas[0].bruto, "texto bruto");
  assert.equal(s.state.current?.source, "fallback");
});

test("VC-16: darPasso em sessão que acabou lança erro", async () => {
  const s = await ateOFim();
  assert.equal(acabou(s), true);
  await assert.rejects(darPasso(s, "mais uma", claudeBom()), /encerrada/);
});

test("VC-11: replay do registro do passo bate", async () => {
  assert.equal(replay(registroDa(await ateOFim())).ok, true);
});

// VC-59: uma IA que sempre cava o mesmo assunto, e uma pessoa que sempre fala dele.
const CAVA: import("../src/llm/types.ts").LlmCall = async () => ({ saida: { nextQuestion: "Sobre filas e reprocessamento, como funcionava o limite de tentativas?", done: false }, modelo: "fake" });
const FALA = "Usei filas com reprocessamento e um limite de tentativas";

test("VC-59: o registro do passo guarda as switchQuestions da vaga, e o replay dele bate", async () => {
  let s = comecarSessao({ ...vaga, switchQuestions: ["Fale do time."] }, DEFAULT_CONFIG, "fake");
  for (let i = 0; i < 4; i++) s = await darPasso(s, FALA, CAVA);
  const r = registroDa(s);
  assert.deepEqual(r.job.switchQuestions, ["Fale do time."]);
  assert.equal(s.state.switchesUsed, 1);
  assert.equal(replay(JSON.parse(JSON.stringify(r))).ok, true);
  assert.equal(registroDa(comecarSessao(vaga, DEFAULT_CONFIG, "fake")).job.switchQuestions, undefined, "vaga sem trocas: o registro fica como antes");
});
