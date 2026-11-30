// VC-30 (Fase 8): enquanto a nota é calculada, a tela pergunta de novo a cada 2 s, no máximo 60 vezes.
import { test } from "node:test";
import assert from "node:assert/strict";
import { proximaConsulta, ESPERA_MS, MAX_CONSULTAS } from "../../../web/src/dominio/consulta.js";

test("VC-30: proximaConsulta para depois de 60 tentativas", () => {
  assert.equal(ESPERA_MS, 2000);
  assert.equal(MAX_CONSULTAS, 60);
  assert.equal(proximaConsulta(0), 2000);
  assert.equal(proximaConsulta(59), 2000);
  assert.equal(proximaConsulta(60), null);
  assert.equal(proximaConsulta(1000), null);
});
