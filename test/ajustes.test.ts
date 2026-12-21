// Etapa A: as configurações do dono (VC-47, VC-50, VC-51) e os comandos `convites` e `gastos` (VC-49, VC-54).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lerTetoMicro, exigeConvite, interpretarConvites } from "../src/cli/ajustes.ts";
import { descreverConvites, descreverGastos } from "../src/cli/descrever-controle.ts";

test("VC-50: o teto vem em dólares, com ponto; sem nada escrito, é US$ 1", () => {
  assert.equal(lerTetoMicro(undefined), 1_000_000);
  assert.equal(lerTetoMicro("1"), 1_000_000);
  assert.equal(lerTetoMicro("0.50"), 500_000);
  assert.equal(lerTetoMicro("100"), 100_000_000);
  assert.equal(lerTetoMicro("0.07"), 70_000); // sem conta quebrada
});

test("VC-51: teto vazio, com vírgula, zero, negativo, gigante ou que não é número é erro (nunca 'sem teto')", () => {
  for (const t of ["", " ", "1,50", "0", "0.00", "-1", "Infinity", "NaN", "abc", "1e3", "100.01", "1000", "US$ 1"]) {
    assert.throws(() => lerTetoMicro(t), /TETO_DIARIO_USD/, JSON.stringify(t));
  }
});

test("VC-47: o convite é exigido com banco; sem banco, só `SEM_CONVITE=sim` liga o servidor", () => {
  const DATABASE_URL = "postgres://x";
  assert.equal(exigeConvite({ DATABASE_URL }), true);
  assert.equal(exigeConvite({ DATABASE_URL, SEM_CONVITE: "" }), true, "linha vazia no .env = não escolheu");
  assert.equal(exigeConvite({ DATABASE_URL, SEM_CONVITE: "sim" }), false);
  assert.equal(exigeConvite({ SEM_CONVITE: "sim" }), false);
  assert.throws(() => exigeConvite({}), /DATABASE_URL.*SEM_CONVITE=sim/s);
  assert.throws(() => exigeConvite({ DATABASE_URL: "" }), /SEM_CONVITE=sim/);
  for (const v of ["nao", "não", "true", "1", "SIM", " sim"]) assert.throws(() => exigeConvite({ DATABASE_URL, SEM_CONVITE: v }), /SEM_CONVITE/, v);
});

test("VC-49: o comando entende listar, criar e cancelar; o resto vira ajuda", () => {
  assert.deepEqual(interpretarConvites([]), { acao: "listar" });
  assert.deepEqual(interpretarConvites(["criar", "Ana", "3"]), { acao: "criar", nome: "Ana", limite: 3 });
  assert.deepEqual(interpretarConvites(["cancelar", "2"]), { acao: "cancelar", id: 2 });
  for (const a of [["criar"], ["criar", "Ana"], ["criar", "Ana", "três"], ["criar", "Ana", "1.5"], ["criar", "Ana", "Paula", "3"], ["cancelar"], ["cancelar", "x"], ["cancelar", "0"], ["cancelar", "99999999999"], ["apagar", "1"], ["listar", "1"]]) {
    assert.deepEqual(interpretarConvites(a), { acao: "ajuda" }, a.join(" "));
  }
});

test("VC-49: a lista mostra o nome, os usos e se está cancelado ou esgotado, sem caracteres de controle", () => {
  const base = { cancelado: false, criadoEm: Date.UTC(2026, 11, 18, 12) };
  const l = descreverConvites([
    { ...base, id: 3, nome: "Ana\u001b[2J", limite: 3, usadas: 1 },
    { ...base, id: 2, nome: "Bia", limite: 2, usadas: 2 },
    { ...base, id: 1, nome: "Caio", limite: 5, usadas: 0, cancelado: true },
  ]);
  assert.match(l[0], /^3\s+Ana.*usou 1 de 3.*2026-12-18$/);
  assert.ok(!l[0].includes("\u001b"));
  assert.match(l[1], /usou 2 de 2.*esgotado/);
  assert.match(l[2], /usou 0 de 5.*cancelado/);
  assert.match(descreverConvites([])[0], /Nenhum convite/);
});

test("VC-54: os gastos mostram hoje contra o teto, cada dia, a média e o total", () => {
  const dias = [
    { dia: "2026-12-18", micro: 60_000, entrevistas: 8 },
    { dia: "2026-12-17", micro: 1_500, entrevistas: 0 },
  ];
  const t = descreverGastos(dias, 1_000_000, "2026-12-18").join("\n");
  assert.match(t, /Hoje: US\$ 0,06 de US\$ 1,00 \(6%\)/);
  assert.match(t, /2026-12-18\s+US\$ 0,06\s+8 entrevistas\s+média US\$ 0,0075/);
  assert.match(t, /2026-12-17\s+US\$ 0,0015\s+0 entrevistas\s+média —/);
  assert.match(t, /Total: US\$ 0,0615 em 8 entrevistas/);
  assert.match(descreverGastos([], 1_000_000, "2026-12-18").join("\n"), /Hoje: US\$ 0,00 de US\$ 1,00 \(0%\)/);
});

// ---- o servidor de verdade se recusa a ligar mal configurado (antes de abrir a porta ou o banco) ----

function ligar(extra: Record<string, string>, arquivo = "servidor") {
  const env: Record<string, string | undefined> = { ...process.env, ANTHROPIC_API_KEY: "falsa", ANTHROPIC_BASE_URL: "http://127.0.0.1:9", PORT: "0" };
  for (const k of ["DATABASE_URL", "SEM_CONVITE", "TETO_DIARIO_USD", "AI_INTERVIEW_MODEL"]) delete env[k];
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", `src/cli/${arquivo}.ts`], { env: { ...env, ...extra }, encoding: "utf8", timeout: 20_000 });
  return { status: r.status, erro: r.stderr };
}

test("VC-47: sem banco e sem SEM_CONVITE=sim, o servidor não liga e explica", () => {
  const r = ligar({});
  assert.equal(r.status, 1);
  assert.match(r.erro, /DATABASE_URL/);
  assert.match(r.erro, /SEM_CONVITE=sim/);
});

test("VC-51: modelo sem preço ou teto inválido → o servidor não liga", () => {
  const m = ligar({ SEM_CONVITE: "sim", AI_INTERVIEW_MODEL: "claude-inventado" });
  assert.equal(m.status, 1);
  assert.match(m.erro, /sem preço/);
  const t = ligar({ SEM_CONVITE: "sim", TETO_DIARIO_USD: "1,50" });
  assert.equal(t.status, 1);
  assert.match(t.erro, /TETO_DIARIO_USD/);
});

test("VC-49/VC-54: sem DATABASE_URL os comandos do dono explicam o que fazer; com o banco fora, não mostram a senha", () => {
  for (const cmd of ["convites", "gastos"]) {
    const sem = ligar({}, cmd);
    assert.equal(sem.status, 1, cmd);
    assert.match(sem.erro, /DATABASE_URL/);
    const fora = ligar({ DATABASE_URL: "postgres://u:senha-secreta@127.0.0.1:9/z" }, cmd);
    assert.equal(fora.status, 1, cmd);
    assert.match(fora.erro, /docker compose up -d/);
    assert.ok(!fora.erro.includes("senha-secreta"));
  }
});
