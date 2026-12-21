// Etapa A (VC-53): o que a tela sabe da conta. Os limites têm que ser os mesmos do servidor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lerConta, SENHA_MIN, SENHA_MAX, NOME_MAX, EMAIL_MAX, AVISO_DADOS } from "../../../web/src/dominio/conta.js";
import * as servidor from "../../../src/conta/regras.ts";
import { criarApiDaConta } from "../../../web/src/api/conta.api.js";

test("VC-53: lerConta aceita só um nome de verdade", () => {
  assert.deepEqual(lerConta({ nome: "Ana" }), { nome: "Ana" });
  for (const r of [null, {}, { nome: "" }, { nome: 5 }, [], "Ana"]) assert.throws(() => lerConta(r), Error, JSON.stringify(r));
});

test("VC-48/VC-53: a tela usa os mesmos limites do servidor, e o aviso diz o que é guardado", () => {
  assert.deepEqual([SENHA_MIN, SENHA_MAX, NOME_MAX, EMAIL_MAX], [servidor.SENHA_MIN, servidor.SENHA_MAX, servidor.NOME_MAX, servidor.EMAIL_MAX]);
  for (const p of [/nome/, /e-mail/, /respostas/, /IA/, /30 dias/]) assert.match(AVISO_DADOS, p);
});

test("VC-53: as 4 chamadas da conta, com a senha só no corpo", async () => {
  const chamadas: unknown[][] = [];
  const api = criarApiDaConta(async (...a: unknown[]) => (chamadas.push(a), { status: 200, corpo: {} }));
  await api.quemE();
  await api.entrar({ email: "e", senha: "s" });
  await api.criar({ nome: "n", email: "e", senha: "s" });
  await api.sair();
  assert.deepEqual(chamadas, [
    ["GET", "/conta"],
    ["POST", "/entrar", { email: "e", senha: "s" }],
    ["POST", "/contas", { nome: "n", email: "e", senha: "s" }],
    ["POST", "/sair"],
  ]);
});
