// Etapa A (VC-48, VC-56, VC-57): as regras da conta, sem banco e sem rede.
import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirNome, conferirEmail, conferirSenha } from "../src/conta/regras.ts";
import { guardarSenha, senhaConfere, FilaCheia } from "../src/conta/senha.ts";
import { gerarToken, impressaoDoToken } from "../src/conta/token.ts";
import { criarTentativas } from "../src/conta/tentativas.ts";

test("VC-48: e-mail é aparado e vai para minúsculas; sem cara de e-mail é recusado", () => {
  assert.deepEqual(conferirEmail(" Ana@X.com "), { ok: true, valor: "ana@x.com" });
  for (const t of ["", "ana", "a@b", "a b@x.com", "a@@x.com", "a\u0000@x.com", `${"a".repeat(249)}@x.com`, 5, null, undefined]) assert.equal(conferirEmail(t).ok, false, String(t).slice(0, 20));
  assert.equal(conferirEmail(`${"a".repeat(248)}@x.com`).ok, true, "254 caracteres cabem");
});

test("VC-48: nome de 1 a 60 caracteres, senha de 8 a 128, sem regra de símbolo", () => {
  assert.deepEqual(conferirNome("  Ana   Paula "), { ok: true, valor: "Ana Paula" });
  for (const t of ["", "   ", "x".repeat(61), "Ana\u001b[2J", "a\u0000", 1, null]) assert.equal(conferirNome(t).ok, false);
  assert.equal(conferirSenha("x".repeat(8)).ok, true);
  assert.equal(conferirSenha("x".repeat(128)).ok, true);
  for (const t of ["x".repeat(7), "x".repeat(129), 12345678, null]) assert.equal(conferirSenha(t).ok, false);
  assert.deepEqual(conferirSenha("  com espaço  "), { ok: true, valor: "  com espaço  " }, "espaço faz parte da senha");
});

test("VC-48: a senha vira hash com sal próprio, e só a senha certa confere", async () => {
  const [a, b] = await Promise.all([guardarSenha("segredo-da-ana"), guardarSenha("segredo-da-ana")]);
  assert.notEqual(a, b);
  assert.match(a, /^scrypt\$32768\$8\$3\$[\w-]{22}\$[\w-]{43}$/);
  assert.ok(!a.includes("segredo"));
  assert.equal(await senhaConfere("segredo-da-ana", a), true);
  assert.equal(await senhaConfere("segredo-da-ana", b), true);
  for (const s of ["segredo-da-anA", "", "segredo-da-ana "]) assert.equal(await senhaConfere(s, a), false, s);
  for (const torto of ["", "x", "scrypt$1$1$1$a$b", a.slice(0, -5), a.replace("scrypt", "md5")]) assert.equal(await senhaConfere("segredo-da-ana", torto), false, torto);
});

test("VC-48: letra acentuada confere, venha ela junta ou separada (Windows e Mac)", async () => {
  const guardada = await guardarSenha("caf\u00e9-gelado");
  assert.equal(await senhaConfere("cafe\u0301-gelado", guardada), true);
});

test("VC-48: 2 cálculos juntos e 20 esperando; o 23º é recusado, e depois a fila volta ao normal", async () => {
  const r = await Promise.allSettled(Array.from({ length: 23 }, () => guardarSenha("segredo-da-ana")));
  const falhas = r.filter((x) => x.status === "rejected");
  assert.equal(falhas.length, 1);
  assert.ok((falhas[0] as PromiseRejectedResult).reason instanceof FilaCheia);
  assert.ok(await guardarSenha("de novo, agora"));
});

test("VC-56: o token é sorteado (32 bytes) e o banco só vê a impressão dele", () => {
  const t = gerarToken();
  assert.match(t, /^[\w-]{43}$/);
  assert.notEqual(t, gerarToken());
  assert.match(impressaoDoToken(t), /^[0-9a-f]{64}$/);
  assert.equal(impressaoDoToken(t), impressaoDoToken(t));
});

test("VC-57: 10 tentativas por e-mail em 15 minutos; acertar ou esperar libera", () => {
  let agora = 0;
  const t = criarTentativas({ agora: () => agora });
  for (let i = 0; i < 10; i++) assert.equal(t.tentar("ana@x.com"), true, String(i));
  assert.equal(t.tentar("ana@x.com"), false);
  assert.equal(t.tentar("bia@x.com"), true, "um e-mail não trava o outro");
  agora = 15 * 60_000 - 1;
  assert.equal(t.tentar("ana@x.com"), false, "insistir não estica nem encurta o prazo");
  agora = 15 * 60_000;
  assert.equal(t.tentar("ana@x.com"), true);
  t.acertou("ana@x.com");
  for (let i = 0; i < 10; i++) assert.equal(t.tentar("ana@x.com"), true);
  assert.equal(t.tentar("ana@x.com"), false);
});

test("VC-57: a memória não cresce sem fim (no máximo 10.000 e-mails)", () => {
  const t = criarTentativas({ agora: () => 0 });
  for (let i = 0; i < 10; i++) t.tentar("ana@x.com");
  for (let i = 0; i < 9_999; i++) t.tentar(`${i}@x.com`);
  assert.equal(t.tentar("ana@x.com"), false, "10.000 cabem");
  t.tentar("mais-um@x.com");
  assert.equal(t.tentar("ana@x.com"), true, "o mais antigo saiu");
});

test("VC-57: tentativa devolvida não conta nem ocupa lugar: pedido recusado em massa não destrava ninguém", () => {
  const t = criarTentativas({ agora: () => 0 });
  for (let i = 0; i < 10; i++) t.tentar("ana@x.com");
  for (let i = 0; i < 20_000; i++) {
    t.tentar(`${i}@x.com`);
    t.devolver(`${i}@x.com`);
  }
  assert.equal(t.tentar("ana@x.com"), false, "a travada continua travada");
  for (let i = 0; i < 9; i++) t.tentar("bia@x.com");
  t.tentar("bia@x.com");
  t.devolver("bia@x.com");
  assert.equal(t.tentar("bia@x.com"), true);
  assert.equal(t.tentar("bia@x.com"), false, "devolver uma libera só uma");
  t.devolver("ninguem@x.com");
});
