// VC-42/43/45: o adaptador da Web Speech API, com uma janela falsa no lugar do navegador.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarVoz } from "../../../web/src/voz/navegador.voz.js";

function janelaFalsa({ startLanca = false } = {}) {
  const escutas: any[] = [];
  const falas: any[] = [];
  class SpeechRecognition {
    chamadas: string[] = [];
    constructor() { escutas.push(this); }
    start() { if (startLanca) throw new Error("ocupado"); this.chamadas.push("start"); }
    stop() { this.chamadas.push("stop"); }
    abort() { this.chamadas.push("abort"); }
  }
  class SpeechSynthesisUtterance {
    text: string;
    constructor(t: string) { this.text = t; }
  }
  const daniel = { name: "Microsoft Daniel", lang: "pt-BR" };
  const speechSynthesis = { speaking: false, pending: false, cancelados: 0,
    speak(f: any) { falas.push(f); this.speaking = true; }, cancel() { this.cancelados++; this.speaking = false; }, getVoices: () => [daniel] };
  return { janela: { SpeechRecognition, SpeechSynthesisUtterance, speechSynthesis }, escutas, falas, daniel, speechSynthesis };
}
const resultado = (...textos: string[]) => ({ results: textos.map((t) => [{ transcript: t }]) });
function ouvinte() {
  const log: string[] = [];
  return { log, acoes: { aoAbrir: () => log.push("abriu"), aoTexto: (t: string) => log.push(`texto:${t}`), aoErro: (c: string) => log.push(`erro:${c}`), aoFim: () => log.push("fim") } };
}

test("VC-41: sem suporte, não fala nem ouve, e nada quebra", () => {
  const v = criarVoz({});
  assert.equal(v.podeFalar, false);
  assert.equal(v.podeOuvir, false);
  v.calar(); v.parar(); v.cancelar();
});

test("aceita o nome antigo webkitSpeechRecognition", () => {
  assert.equal(criarVoz({ webkitSpeechRecognition: janelaFalsa().janela.SpeechRecognition }).podeOuvir, true);
});

test("VC-43: escuta em pt-BR, contínua e com texto provisório, e junta os pedaços", () => {
  const j = janelaFalsa(); const o = ouvinte();
  criarVoz(j.janela).ouvir(o.acoes);
  const r = j.escutas[0];
  assert.deepEqual([r.lang, r.continuous, r.interimResults, r.chamadas], ["pt-BR", true, true, ["start"]]);
  r.onstart();
  r.onresult(resultado("usei ", "Kafka"));
  r.onresult(resultado("usei", " Kafka", "e cache"));
  r.onerror({ error: "network" });
  r.onend();
  assert.deepEqual(o.log, ["abriu", "texto:usei Kafka", "texto:usei Kafka e cache", "erro:network", "fim"]);
});

test("VC-43: parar ainda entrega as últimas palavras; cancelar não entrega mais nada", () => {
  const j = janelaFalsa(); const v = criarVoz(j.janela);
  const a = ouvinte();
  v.ouvir(a.acoes); v.parar();
  j.escutas[0].onresult(resultado("última")); j.escutas[0].onend();
  assert.deepEqual(a.log, ["texto:última", "fim"]);
  const b = ouvinte();
  v.ouvir(b.acoes); v.cancelar();
  const r = j.escutas[1];
  r.onstart(); r.onresult(resultado("tarde")); r.onerror({ error: "aborted" }); r.onend();
  assert.deepEqual(b.log, []);
  assert.deepEqual(r.chamadas, ["start", "abort"]);
});

test("VC-45: start que lança erro vira aviso de erro, sem quebrar", () => {
  const o = ouvinte();
  criarVoz(janelaFalsa({ startLanca: true }).janela).ouvir(o.acoes);
  assert.deepEqual(o.log, ["erro:desconhecido"]);
});

test("VC-42: lê uma frase por vez, com a voz escolhida, e avisa o fim uma vez só", () => {
  const j = janelaFalsa(); let fins = 0;
  criarVoz(j.janela).falar("Legal. Como mediu?", () => fins++);
  assert.equal(j.falas.length, 1);
  assert.deepEqual([j.falas[0].text, j.falas[0].lang, j.falas[0].voice], ["Legal.", "pt-BR", j.daniel]);
  j.falas[0].onend();
  assert.equal(fins, 0);
  assert.equal(j.falas[1].text, "Como mediu?");
  j.falas[1].onend(); j.falas[1].onend();
  assert.equal(fins, 1);
});

test("VC-42: erro na leitura avisa o fim (a pergunta está escrita); calar não avisa", () => {
  const j = janelaFalsa(); const v = criarVoz(j.janela); let fins = 0;
  v.falar("Uma. Duas.", () => fins++);
  j.falas[0].onerror({ error: "synthesis-failed" });
  assert.equal(fins, 1);
  v.falar("Uma. Duas.", () => fins++);
  v.calar();
  j.falas[1].onerror({ error: "interrupted" }); j.falas[1].onend();
  assert.equal(fins, 1);
  assert.ok(j.speechSynthesis.cancelados >= 1);
  assert.equal(j.falas.length, 2);
});
