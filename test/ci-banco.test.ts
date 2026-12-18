// Revisão do PR: no CI, os testes de banco NÃO podem ser pulados. Sem banco, o CI tem que ficar
// vermelho (senão o VC-36/37/38 "passa" sem ter sido testado). No PC do dono, sem Docker, continua pulando.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

// Abre o banco de teste num processo separado, apontando para uma porta onde não tem nada.
function abrirSemBanco(ci: boolean) {
  const env: Record<string, string | undefined> = { ...process.env, DATABASE_URL_TESTE: "postgres://x:y@127.0.0.1:9/z" };
  if (ci) env.CI = "true";
  else delete env.CI;
  const codigo = `const m = await import("./test/apoio-banco.ts"); const p = await m.bancoDeTeste("ci_sonda"); console.log(p === undefined ? "pulou" : "abriu");`;
  return spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", codigo], { env, encoding: "utf8", timeout: 20_000 });
}

test("CI: banco que não responde FALHA (nunca pula em silêncio)", () => {
  const r = abrirSemBanco(true);
  assert.notEqual(r.status, 0, r.stdout);
  assert.match(r.stderr, /CI sem banco/);
});

test("fora do CI: banco que não responde só pula (o dono sem Docker ainda roda a suíte)", () => {
  const r = abrirSemBanco(false);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout.trim(), "pulou");
});
