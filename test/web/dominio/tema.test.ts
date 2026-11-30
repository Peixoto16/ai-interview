// Decisão 6 (Fase 8): o tema da tela. A escolha salva ganha do sistema; valor estranho é ignorado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { temaInicial, outroTema, rotuloDoBotao } from "../../../web/src/dominio/tema.js";

test("tema: a escolha salva ganha do sistema; valor estranho é ignorado", () => {
  assert.equal(temaInicial("claro", true), "claro");
  assert.equal(temaInicial("escuro", false), "escuro");
  assert.equal(temaInicial(null, true), "escuro");
  assert.equal(temaInicial(null, false), "claro");
  assert.equal(temaInicial("roxo", false), "claro");
  assert.equal(temaInicial("roxo", true), "escuro");
});

test("tema: trocar alterna e o botão diz para onde vai", () => {
  assert.equal(outroTema("claro"), "escuro");
  assert.equal(outroTema("escuro"), "claro");
  assert.equal(rotuloDoBotao("claro"), "☾ Escuro");
  assert.equal(rotuloDoBotao("escuro"), "☀ Claro");
});
