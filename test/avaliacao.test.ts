// VC-20 (Fase 7): a avaliação do fim, agora numa função só, usada pelo terminal E pelo servidor.
// Só dá nota com calibração aprovada; sem isso, a sessão fica sem nota e a IA nem é chamada.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { avaliarSeLiberado } from "../src/loop/avaliacao.ts";
import { comecarSessao, darPasso, acabou } from "../src/loop/passo.ts";
import type { SessaoEmAndamento } from "../src/loop/passo.ts";
import { impressaoDoGabarito } from "../src/judge/calibracao.ts";
import { JUDGE_PROMPT_VERSION } from "../src/judge/context.ts";
import { agreementReport } from "../src/evals/agreement.ts";
import type { GoldenItem } from "../src/evals/agreement.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { DIMENSIONS } from "../src/harness/types.ts";
import { replay } from "../src/harness/session.ts";
import type { LlmCall } from "../src/llm/types.ts";
import { vaga, resposta, claudeBom } from "./apoio.ts";

const golden = JSON.parse(readFileSync(new URL("../evals/golden-set.json", import.meta.url), "utf8")) as { itens: GoldenItem[] };
const CAL_OK = {
  ok: true,
  model: "claude-x",
  promptVersion: JUDGE_PROMPT_VERSION,
  gabarito: impressaoDoGabarito(golden.itens),
  modelosQueResponderam: ["claude-x-2026"],
  reasons: [],
  relatorio: agreementReport(golden.itens, (e) => golden.itens.find((it) => it.id === e.id)!.humano),
};

// Avaliador falso: nota 4 em tudo, com prova copiada de uma resposta do candidato.
function avaliadorBom(): LlmCall & { chamadas: number } {
  const f = async () => {
    f.chamadas++;
    const area = { nota: 4, evidencia: "API de pagamentos com filas" };
    return { saida: Object.fromEntries(DIMENSIONS.map((d) => [d, area])), modelo: "claude-x-2026" };
  };
  f.chamadas = 0;
  return f;
}

async function sessaoAcabada(): Promise<SessaoEmAndamento> {
  let s = comecarSessao(vaga, DEFAULT_CONFIG, "claude-x");
  const ia = claudeBom();
  for (let i = 0; !acabou(s); i++) s = await darPasso(s, resposta(i), ia);
  return s;
}

test("VC-20: sem calibração, não libera, não chama a IA e fica sem nota", async () => {
  const ia = avaliadorBom();
  const r = await avaliarSeLiberado(await sessaoAcabada(), "id", { call: ia, ler: () => ({ calibracao: undefined, gabarito: golden }) });
  assert.equal(r.liberada, false);
  assert.match(r.motivo ?? "", /calibra/i);
  assert.equal(ia.chamadas, 0);
  assert.equal(r.registro.result.finalScore, null);
});

test("VC-20: arquivo ilegível (ler lança) não derruba: só não libera", async () => {
  const r = await avaliarSeLiberado(await sessaoAcabada(), "id", {
    call: avaliadorBom(),
    ler: () => {
      throw new Error("arquivo corrompido");
    },
  });
  assert.equal(r.liberada, false);
  assert.match(r.motivo ?? "", /não deu para ler.*corrompido/);
});

test("VC-20: com calibração boa, dá nota, grava a avaliação e o replay bate", async () => {
  const ia = avaliadorBom();
  const r = await avaliarSeLiberado(await sessaoAcabada(), "id", { call: ia, ler: () => ({ calibracao: CAL_OK, gabarito: golden }) });
  assert.equal(r.liberada, true);
  assert.equal(ia.chamadas, 1);
  assert.equal(r.av?.ok, true);
  assert.equal(typeof r.registro.result.finalScore, "number");
  assert.equal(replay(r.registro).ok, true);
});

test("VC-20: modelo que respondeu fora da calibração → sem nota", async () => {
  const outro: LlmCall = async (req) => ({ ...(await avaliadorBom()(req)), modelo: "modelo-nao-medido" });
  const r = await avaliarSeLiberado(await sessaoAcabada(), "id", { call: outro, ler: () => ({ calibracao: CAL_OK, gabarito: golden }) });
  assert.equal(r.liberada, true);
  assert.equal(r.av?.ok, false);
  assert.equal(r.registro.result.finalScore, null);
});
