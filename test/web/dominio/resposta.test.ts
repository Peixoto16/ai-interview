// VC-30 (Fase 8): quando a tela deixa enviar. O limite é o MESMO do servidor (que confere de novo).
import { test } from "node:test";
import assert from "node:assert/strict";
import { podeEnviar, contador, LIMITE_RESPOSTA } from "../../../web/src/dominio/resposta.js";
import { LIMITE_RESPOSTA as LIMITE_DO_SERVIDOR } from "../../../src/api/app.ts";

test("VC-30: podeEnviar: não vazia, até 4000 e nunca enquanto envia", () => {
  assert.equal(podeEnviar("oi", false), true);
  assert.equal(podeEnviar("oi", true), false);
  assert.equal(podeEnviar("   \n ", false), false);
  assert.equal(podeEnviar("", false), false);
  assert.equal(podeEnviar("x".repeat(4000), false), true);
  assert.equal(podeEnviar("x".repeat(4001), false), false);
});

test("VC-30: o limite da tela é o do servidor", () => {
  assert.equal(LIMITE_RESPOSTA, LIMITE_DO_SERVIDOR);
});

test("contador mostra quanto já foi escrito", () => {
  assert.equal(contador("abc"), "3 / 4000");
  assert.equal(contador(""), "0 / 4000");
});
