// VC-30 (Fase 8): cada problema vira uma frase curta para o candidato.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mensagemDeErro, MENSAGEM_RESPOSTA_ESTRANHA } from "../../../web/src/dominio/erros.js";

test("VC-30: status → mensagem para o candidato", () => {
  assert.equal(mensagemDeErro(0, null), "Sem conexão com o servidor. Tente de novo.");
  assert.equal(mensagemDeErro(404, { erro: "sessão não encontrada" }), "Esta entrevista não existe mais (ela vence depois de 30 min parada).");
  assert.equal(mensagemDeErro(503, null), "O servidor está cheio agora. Tente em alguns minutos.");
  assert.equal(mensagemDeErro(500, { erro: "x" }), "Algo deu errado no servidor. Tente de novo.");
  assert.equal(mensagemDeErro(409, { erro: "a entrevista já terminou" }), "a entrevista já terminou");
  assert.equal(mensagemDeErro(400, {}), "Não deu certo. Tente de novo.");
  assert.equal(mensagemDeErro(400, { erro: "x".repeat(201) }), "Não deu certo. Tente de novo.");
  assert.equal(mensagemDeErro(400, { erro: 5 }), "Não deu certo. Tente de novo.");
});

test("a mensagem de resposta estranha é a combinada", () => {
  assert.equal(MENSAGEM_RESPOSTA_ESTRANHA, "O servidor respondeu algo inesperado. Tente de novo.");
});
