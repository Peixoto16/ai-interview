// VC-42 a VC-45: as regras puras da voz (silêncio, quando falar, qual voz, textos). Sem navegador.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  passoDoSilencio, deveFalar, juntarFala, partirEmFrases, tempoMaximoDaFala, escolherVoz, avisoDoMicrofone,
} from "../../../web/src/dominio/voz.js";
import { ESTADO_INICIAL } from "../../../web/src/estado/loja.js";

test("VC-44: 3 s abrem a contagem e 6 s enviam; sem poder enviar, só ouve", () => {
  assert.deepEqual(passoDoSilencio(2999, true), { acao: "ouvir" });
  assert.deepEqual(passoDoSilencio(3000, true), { acao: "contar", segundos: 3 });
  assert.deepEqual(passoDoSilencio(4000, true), { acao: "contar", segundos: 2 });
  assert.deepEqual(passoDoSilencio(5999, true), { acao: "contar", segundos: 1 });
  assert.deepEqual(passoDoSilencio(6000, true), { acao: "enviar" });
  assert.deepEqual(passoDoSilencio(60000, false), { acao: "ouvir" });
});

const e = (m = {}) => ({ ...ESTADO_INICIAL, tela: "entrevista", pergunta: "Q1", voz: { ...ESTADO_INICIAL.voz, ligada: true }, ...m });

test("VC-42: fala pergunta nova, inclusive com texto repetido, e não relê depois de falha", () => {
  assert.equal(deveFalar(e(), e({ pergunta: "Q2" })), true);
  assert.equal(deveFalar(e({ enviando: true }), e()), true); // mesmo texto, e o envio deu certo
  assert.equal(deveFalar(e({ enviando: true }), e({ erro: "sem rede" })), false);
  assert.equal(deveFalar(e(), e({ enviando: true })), false);
  assert.equal(deveFalar(e(), e({ rascunho: "oi" })), false);
  assert.equal(deveFalar(e({ voz: ESTADO_INICIAL.voz }), e()), true); // acabou de ligar
  assert.equal(deveFalar(e({ tela: "vagas", pergunta: null }), e()), true);
  assert.equal(deveFalar(e(), e({ pergunta: "Q2", voz: ESTADO_INICIAL.voz })), false);
  assert.equal(deveFalar(e(), e({ tela: "avaliando", pergunta: "Q2" })), false);
});

test("VC-43: a fala entra depois do texto que já estava", () => {
  assert.equal(juntarFala("", " usei Kafka "), "usei Kafka");
  assert.equal(juntarFala("Na empresa", "usei Kafka"), "Na empresa usei Kafka");
  assert.equal(juntarFala("Na empresa ", "usei Kafka"), "Na empresa usei Kafka");
  assert.equal(juntarFala("Na empresa", ""), "Na empresa");
});

test("VC-42: frases curtas e nenhuma palavra perdida", () => {
  assert.deepEqual(partirEmFrases("Legal. Como você mediu? Conte."), ["Legal.", "Como você mediu?", "Conte."]);
  assert.deepEqual(partirEmFrases("sem ponto"), ["sem ponto"]);
  assert.deepEqual(partirEmFrases("Usou Node.js?"), ["Usou Node.js?"]);
  assert.deepEqual(partirEmFrases("  "), []);
});

test("VC-42: o tempo máximo da leitura cresce com o texto", () => {
  assert.equal(tempoMaximoDaFala(""), 5000);
  assert.equal(tempoMaximoDaFala("x".repeat(100)), 17000);
});

test("VC-42: prefere Natural, depois Daniel, depois Google, depois qualquer pt-BR", () => {
  const maria = { name: "Microsoft Maria", lang: "pt-BR" };
  const daniel = { name: "Microsoft Daniel", lang: "pt-BR" };
  const google = { name: "Google português do Brasil", lang: "pt_BR" };
  const natural = { name: "Microsoft Francisca Online (Natural)", lang: "pt-BR" };
  const ingles = { name: "Daniel Natural", lang: "en-GB" };
  assert.equal(escolherVoz([ingles, maria, google, daniel, natural]), natural);
  assert.equal(escolherVoz([ingles, maria, google, daniel]), daniel);
  assert.equal(escolherVoz([maria, google]), google);
  assert.equal(escolherVoz([ingles, maria]), maria);
  assert.equal(escolherVoz([ingles]), null);
});

test("VC-45: cada falha tem aviso; silêncio e cancelamento não são erro", () => {
  assert.match(avisoDoMicrofone("not-allowed")!, /bloqueado/);
  assert.equal(avisoDoMicrofone("service-not-allowed"), avisoDoMicrofone("not-allowed"));
  assert.match(avisoDoMicrofone("audio-capture")!, /microfone/);
  assert.match(avisoDoMicrofone("network")!, /internet/);
  assert.match(avisoDoMicrofone("outro-qualquer")!, /digitando/);
  assert.equal(avisoDoMicrofone("no-speech"), null);
  assert.equal(avisoDoMicrofone("aborted"), null);
});
