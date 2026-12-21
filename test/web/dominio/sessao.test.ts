// VC-30 (Fase 8): a tela lê o número da sessão do endereço e confere TUDO o que o servidor manda.
import { test } from "node:test";
import assert from "node:assert/strict";
import { lerSessaoDoHash, hashDaSessao, lerVagas, lerComecou, lerPasso, lerSituacao } from "../../../web/src/dominio/sessao.js";

const ID = "3f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";

test("VC-30: lerSessaoDoHash aceita só #sessao=<uuid>", () => {
  assert.equal(lerSessaoDoHash(`#sessao=${ID}`), ID);
  const ruins = ["", "#", "#sessao=", "#sessao=../x", `#sessao=${ID.toUpperCase()}`, `#outra=${ID}`, `#sessao=${ID}&x=1`, `sessao=${ID}`, `#sessao=${ID}/`];
  for (const ruim of ruins) assert.equal(lerSessaoDoHash(ruim), null, ruim);
});

test("VC-30: hashDaSessao e lerSessaoDoHash são ida e volta", () => {
  assert.equal(hashDaSessao(ID), `#sessao=${ID}`);
  assert.equal(lerSessaoDoHash(hashDaSessao(ID)), ID);
});

test("VC-30: lerPasso só dá fim com fim === true", () => {
  assert.deepEqual(lerPasso({ fim: true }), { tipo: "fim" });
  assert.deepEqual(lerPasso({ pergunta: "E depois?" }), { tipo: "pergunta", pergunta: "E depois?" });
  for (const ruim of [{ fim: "true" }, {}, { pergunta: 5 }, { pergunta: "" }, null, [], "fim"]) {
    assert.throws(() => lerPasso(ruim), Error, JSON.stringify(ruim));
  }
});

test("VC-30: lerSituacao cobre os 3 formatos do GET e recusa o resto", () => {
  assert.deepEqual(lerSituacao({ encerrada: false, pergunta: "Q?" }), { tipo: "pergunta", pergunta: "Q?" });
  assert.deepEqual(lerSituacao({ encerrada: true, avaliando: true }), { tipo: "avaliando" });
  const resultado = { finalScore: 78, notas: null, revisaoHumana: true };
  assert.deepEqual(lerSituacao({ encerrada: true, resultado }), { tipo: "resultado", resultado });
  for (const ruim of [{}, { encerrada: false }, { encerrada: true }, { encerrada: "false", pergunta: "Q" }, null, []]) {
    assert.throws(() => lerSituacao(ruim), Error, JSON.stringify(ruim));
  }
});

test("VC-30: lerComecou recusa sessionId que não é UUID", () => {
  assert.deepEqual(lerComecou({ sessionId: ID, pergunta: "Oi?" }), { sessionId: ID, pergunta: "Oi?" });
  for (const ruim of [{ sessionId: "../x", pergunta: "Oi?" }, { sessionId: ID }, { sessionId: ID, pergunta: 1 }, null]) {
    assert.throws(() => lerComecou(ruim), Error, JSON.stringify(ruim));
  }
});

test("VC-30: lerVagas confere cada vaga e recusa item torto", () => {
  const ok = { vagas: [{ id: "backend", titulo: "Backend", descricao: "APIs" }] };
  assert.deepEqual(lerVagas(ok), { vagas: ok.vagas, exigeConvite: true });
  assert.deepEqual(lerVagas({ vagas: [] }).vagas, []);
  for (const ruim of [{ vagas: [{ id: "x", descricao: "d" }] }, { vagas: [{ id: 1, titulo: "t", descricao: "d" }] }, { vagas: "x" }, {}, null]) {
    assert.throws(() => lerVagas(ruim), Error, JSON.stringify(ruim));
  }
});

test("VC-53: só um `false` escrito pelo servidor dispensa o convite", () => {
  assert.equal(lerVagas({ vagas: [], exigeConvite: false }).exigeConvite, false);
  for (const v of [true, undefined, null, 0, "", "false"]) assert.equal(lerVagas({ vagas: [], exigeConvite: v }).exigeConvite, true, String(v));
});
