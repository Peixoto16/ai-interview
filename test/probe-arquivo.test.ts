// VC-32 (Fase 9): o comando do probe. O arquivo da evidência tem data E hora (dois probes no
// mesmo dia não se apagam), a tabela mostra cada pergunta, e sem chave nada é chamado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { nomeDoArquivo, textoDaTabela, exigirChave, gravarSemApagar, PASTA_DAS_EVIDENCIAS } from "../src/probe/arquivo.ts";
import type { RelatorioProbe } from "../src/probe/rodar.ts";

test("VC-32: o arquivo vai para evidencias/ com data, hora e segundos", () => {
  assert.equal(PASTA_DAS_EVIDENCIAS, "evidencias");
  const a = nomeDoArquivo(new Date(2026, 10, 30, 14, 5, 7));
  const b = nomeDoArquivo(new Date(2026, 10, 30, 14, 5, 8));
  assert.equal(a, "evidencias/probe-2026-11-30-140507.json");
  assert.notEqual(a, b);
});

test("VC-32: gravar nunca apaga uma evidência que já existe (mesmo nome → sufixo -2, -3...)", () => {
  const dir = mkdtempSync(join(tmpdir(), "evid-"));
  try {
    const nome = join(dir, "probe-x.json");
    const a = gravarSemApagar(nome, "primeiro");
    const b = gravarSemApagar(nome, "segundo");
    const c = gravarSemApagar(nome, "terceiro");
    assert.equal(a, nome);
    assert.equal(b, join(dir, "probe-x-2.json"));
    assert.equal(c, join(dir, "probe-x-3.json"));
    assert.equal(readFileSync(nome, "utf8"), "primeiro", "o primeiro não foi apagado");
    assert.equal(readFileSync(b, "utf8"), "segundo");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("VC-32: a tabela tem uma linha por pergunta, com ✓/✗, e o resumo no fim", () => {
  const r: RelatorioProbe = {
    data: "2026-11-30T14:05:00.000Z",
    modelo: "claude-haiku-5-5",
    sdk: "1.14.0",
    prazoMs: 60000,
    passou: false,
    resultados: [
      { id: "P1", pergunta: "O modelo responde?", passou: true, status: 200, detalhe: "respondeu claude-haiku-5-5", ms: [800] },
      { id: "P5", pergunta: "temperature recusado?", passou: false, status: 200, detalhe: "aceitou temperature: suposição falsa", ms: [700] },
    ],
  };
  const t = textoDaTabela(r);
  assert.match(t, /✓ P1/);
  assert.match(t, /✗ P5/);
  assert.match(t, /suposição falsa/);
  assert.match(t, /1 de 2 passaram/);
  assert.match(t, /claude-haiku-5-5/);
});

test("VC-32: sem a chave, avisa e não segue (nada é chamado)", () => {
  assert.throws(() => exigirChave(undefined), /Falta a chave/);
  assert.throws(() => exigirChave(""), /Falta a chave/);
  assert.doesNotThrow(() => exigirChave("sk-ant-qualquer"));
});
