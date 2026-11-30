// Fase 8b: o servidor entrega o BUILD da tela (web/dist/). Se ninguém rodou o build, ele não sobe
// meio quebrado: avisa o que fazer.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { exigirTela, PASTA_DA_TELA } from "../src/cli/tela-construida.ts";

test("servidor: a tela entregue é o build (web/dist)", () => {
  assert.equal(PASTA_DA_TELA, "web/dist");
});

test("servidor: sem o build, avisa para rodar npm run build", () => {
  const vazia = mkdtempSync(join(tmpdir(), "sem-build-"));
  try {
    assert.throws(() => exigirTela(join(vazia, "dist")), /npm\.cmd run build/);
    assert.throws(() => exigirTela(vazia), /npm\.cmd run build/); // pasta existe mas sem index.html
  } finally {
    rmSync(vazia, { recursive: true, force: true });
  }
});

test("servidor: com o build, devolve os arquivos da tela", () => {
  const pasta = mkdtempSync(join(tmpdir(), "com-build-"));
  try {
    writeFileSync(join(pasta, "index.html"), "<!doctype html>");
    assert.ok(exigirTela(pasta).has("/"));
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});
