// Etapa A: as configurações do dono (VC-50, VC-51) e os comandos `contas` e `gastos` (VC-49, VC-54).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lerTetoMicro, interpretarContas, lerPublicacao } from "../src/cli/ajustes.ts";
import { descreverContas, descreverGastos } from "../src/cli/descrever-controle.ts";
import { contasPostgres } from "../src/store/contas.ts";
import { guardarSenha, senhaConfere } from "../src/conta/senha.ts";
import { bancoDeTeste, fecharBancos, URL_TESTE } from "./apoio-banco.ts";

after(fecharBancos);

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

test("VC-60: sem PUBLICADO → só o próprio computador, cookie sem Secure, endereço do socket", () => {
  assert.deepEqual(lerPublicacao({}), { host: "127.0.0.1", cookieSeguro: false, endereco: "socket" });
});

test("VC-60: PUBLICADO=sim → aceita acesso de fora, cookie Secure, endereço do CF-Connecting-IP", () => {
  assert.deepEqual(lerPublicacao({ PUBLICADO: "sim" }), { host: "0.0.0.0", cookieSeguro: true, endereco: "cloudflare" });
});

test("VC-60: qualquer outro valor em PUBLICADO é erro que explica (falha fechado)", () => {
  for (const v of ["SIM", "Sim", "true", "1", "", " sim", "sim ", "nao", "talvez"]) {
    assert.throws(() => lerPublicacao({ PUBLICADO: v }), /PUBLICADO.*sim/, JSON.stringify(v));
  }
});

test("VC-49: o comando entende listar, nova-senha e apagar; o resto vira ajuda", () => {
  assert.deepEqual(interpretarContas([]), { acao: "listar" });
  assert.deepEqual(interpretarContas(["nova-senha", "Ana@X.com"]), { acao: "nova-senha", email: "ana@x.com" });
  assert.deepEqual(interpretarContas(["apagar", "ana@x.com"]), { acao: "apagar", email: "ana@x.com" });
  for (const a of [["apagar"], ["apagar", "ana"], ["apagar", "ana@x.com", "bia@x.com"], ["nova-senha"], ["listar", "x"], ["criar", "ana@x.com"], ["ana@x.com"]]) {
    assert.deepEqual(interpretarContas(a), { acao: "ajuda" }, a.join(" "));
  }
});

test("VC-49: a lista mostra e-mail, nome, entrevistas e desde quando, sem caracteres de controle", () => {
  const criadaEm = Date.UTC(2026, 11, 21, 12);
  const l = descreverContas([
    { email: "ana@x.com", nome: "Ana\u001b[2J", criadaEm, entrevistas: 1 },
    { email: "bia@x.com", nome: "Bia", criadaEm, entrevistas: 0 },
  ]);
  assert.match(l[0], /^ana@x\.com\s+Ana.*1 entrevista\s+desde 2026-12-21$/);
  assert.ok(!l[0].includes("\u001b"));
  assert.match(l[1], /0 entrevistas/);
  assert.match(descreverContas([])[0], /Nenhuma conta/);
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

function ligar(extra: Record<string, string>, arquivo = "servidor", args: string[] = []) {
  const env: Record<string, string | undefined> = { ...process.env, ANTHROPIC_API_KEY: "falsa", ANTHROPIC_BASE_URL: "http://127.0.0.1:9", PORT: "0" };
  for (const k of ["DATABASE_URL", "TETO_DIARIO_USD", "AI_INTERVIEW_MODEL"]) delete env[k];
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", `src/cli/${arquivo}.ts`, ...args], { env: { ...env, ...extra }, encoding: "utf8", timeout: 20_000 });
  return { status: r.status, erro: r.stderr, saida: r.stdout };
}

test("VC-51: modelo sem preço ou teto inválido → o servidor não liga", () => {
  const m = ligar({ AI_INTERVIEW_MODEL: "claude-inventado" });
  assert.equal(m.status, 1);
  assert.match(m.erro, /sem preço/);
  const t = ligar({ TETO_DIARIO_USD: "1,50" });
  assert.equal(t.status, 1);
  assert.match(t.erro, /TETO_DIARIO_USD/);
});

test("VC-49/VC-54: sem DATABASE_URL os comandos do dono explicam o que fazer; com o banco fora, não mostram a senha", () => {
  for (const cmd of ["contas", "gastos"]) {
    const sem = ligar({}, cmd);
    assert.equal(sem.status, 1, cmd);
    assert.match(sem.erro, /DATABASE_URL/);
    const fora = ligar({ DATABASE_URL: "postgres://u:senha-secreta@127.0.0.1:9/z" }, cmd);
    assert.equal(fora.status, 1, cmd);
    assert.match(fora.erro, /docker compose up -d/);
    assert.ok(!fora.erro.includes("senha-secreta"));
  }
});

test("VC-49 [postgres]: o comando de verdade lista, troca a senha e apaga; e-mail que não existe dá erro", async (t) => {
  const pool = await bancoDeTeste("comando_contas");
  if (!pool) return t.skip("sem banco: suba com `docker compose up -d`");
  const contas = contasPostgres(pool);
  const guardada = await guardarSenha("senha-antiga");
  const conta = (await contas.criar("Ana", "ana@x.com", guardada))!;
  await contas.abrirEntrada(conta.id, "i", Date.now() + 60_000, guardada);
  const DATABASE_URL = `${URL_TESTE}?options=${encodeURIComponent("-c search_path=comando_contas")}`;
  assert.match(ligar({ DATABASE_URL }, "contas").saida, /ana@x\.com\s+Ana\s+0 entrevistas/);
  const troca = ligar({ DATABASE_URL }, "contas", ["nova-senha", "ana@x.com"]);
  const senha = troca.saida.match(/^ {3}([\w-]{16})$/m)![1];
  assert.equal(await senhaConfere(senha, (await contas.porEmail("ana@x.com"))!.senhaGuardada), true);
  assert.equal(await contas.contaDaEntrada("i"), undefined);
  assert.equal(ligar({ DATABASE_URL }, "contas", ["apagar", "ana@x.com"]).status, 0);
  assert.equal(await contas.porEmail("ana@x.com"), undefined);
  assert.equal(ligar({ DATABASE_URL }, "contas", ["apagar", "ana@x.com"]).status, 1);
});
