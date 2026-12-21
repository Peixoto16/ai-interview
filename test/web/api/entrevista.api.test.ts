// VC-22/VC-30 (Fase 8): as 4 chamadas da tela às rotas da Fase 7, com caminho, método e corpo exatos.
// O número da sessão é conferido antes de ir no caminho.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarApiDaEntrevista } from "../../../web/src/api/entrevista.api.js";

const ID = "3f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";

function pedirFalso() {
  const chamadas: unknown[][] = [];
  const pedir = async (...args: unknown[]) => {
    chamadas.push(args);
    return { status: 200, corpo: { ok: true } };
  };
  return { pedir, chamadas };
}

test("VC-30: as 4 chamadas usam o caminho, o método e o corpo combinados", async () => {
  const { pedir, chamadas } = pedirFalso();
  const api = criarApiDaEntrevista(pedir);
  assert.deepEqual(await api.listarVagas(), { status: 200, corpo: { ok: true } });
  await api.comecar("backend");
  await api.comecar("backend", "7K2P-X9QM-40RD");
  await api.responder(ID, "minha resposta");
  await api.ver(ID);
  assert.deepEqual(chamadas, [
    ["GET", "/vagas"],
    ["POST", "/sessoes", { vagaId: "backend" }], // sem convite, a chave nem vai
    ["POST", "/sessoes", { vagaId: "backend", convite: "7K2P-X9QM-40RD" }], // no corpo, nunca no caminho (VC-53)
    ["POST", `/sessoes/${ID}/respostas`, { resposta: "minha resposta" }],
    ["GET", `/sessoes/${ID}`],
  ]);
});

test("VC-22: número de sessão torto nem sai do navegador", async () => {
  const { pedir, chamadas } = pedirFalso();
  const api = criarApiDaEntrevista(pedir);
  for (const ruim of ["../x", "", ID.toUpperCase(), `${ID}/respostas`]) {
    await assert.rejects(() => api.responder(ruim, "a"), Error, ruim);
    await assert.rejects(() => api.ver(ruim), Error, ruim);
  }
  assert.equal(chamadas.length, 0);
});
