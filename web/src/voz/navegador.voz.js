// VOZ · navegador: a boca e o ouvido. Único lugar que conhece a Web Speech API (VC-46).
// Não decide nada: fala o que mandarem, entrega o texto que ouviu e avisa quando acaba.

import { partirEmFrases, escolherVoz } from "../dominio/voz.js";

const IDIOMA = "pt-BR";

/**
 * @typedef {{
 *   podeFalar: boolean,
 *   podeOuvir: boolean,
 *   falar(texto: string, aoTerminar: () => void): void,
 *   calar(): void,
 *   ouvir(acoes: { aoAbrir(): void, aoTexto(ditado: string): void, aoErro(codigo: string): void, aoFim(): void }): void,
 *   parar(): void,
 *   cancelar(): void,
 * }} Voz
 */

/**
 * @param {any} janela o `window` de verdade, ou um falso no teste
 * @returns {Voz}
 */
export function criarVoz(janela) {
  const Reconhecimento = janela.SpeechRecognition ?? janela.webkitSpeechRecognition;
  const sintese = janela.speechSynthesis;
  const Fala = janela.SpeechSynthesisUtterance;
  const podeFalar = Boolean(sintese && Fala);

  /** A fala de agora. Guardada também porque, sem referência, o Chrome pode perder o aviso de fim. @type {any} */
  let fala = null;
  /** A escuta de agora. @type {any} */
  let escuta = null;

  if (podeFalar) sintese.getVoices(); // o navegador carrega a lista aos poucos: pede cedo

  function calar() {
    fala = null;
    if (podeFalar && (sintese.speaking || sintese.pending)) sintese.cancel();
  }

  /** @param {string} texto @param {() => void} aoTerminar */
  function falar(texto, aoTerminar) {
    calar();
    const frases = partirEmFrases(texto);
    const voz = escolherVoz(sintese.getVoices());

    /** @param {number} i */
    function dizer(i) {
      if (i >= frases.length) {
        fala = null;
        return aoTerminar();
      }
      const esta = new Fala(frases[i]);
      fala = esta;
      esta.lang = IDIOMA;
      if (voz) esta.voice = voz;
      esta.onend = () => void (fala === esta && dizer(i + 1));
      esta.onerror = () => void (fala === esta && dizer(frases.length)); // a pergunta está escrita: segue
      sintese.speak(esta);
    }
    dizer(0);
  }

  function cancelar() {
    const antiga = escuta;
    escuta = null; // primeiro solta: o que ela ainda mandar é ignorado
    antiga?.abort();
  }

  /** @param {{ aoAbrir(): void, aoTexto(ditado: string): void, aoErro(codigo: string): void, aoFim(): void }} acoes */
  function ouvir({ aoAbrir, aoTexto, aoErro, aoFim }) {
    cancelar();
    const esta = new Reconhecimento();
    escuta = esta;
    esta.lang = IDIOMA;
    esta.continuous = true;
    esta.interimResults = true;
    esta.onstart = () => void (escuta === esta && aoAbrir());
    esta.onresult = (/** @type {any} */ e) => {
      if (escuta !== esta) return;
      const pedacos = Array.from(e.results, (/** @type {any} */ r) => r[0].transcript.trim());
      aoTexto(pedacos.filter((p) => p !== "").join(" "));
    };
    esta.onerror = (/** @type {any} */ e) => void (escuta === esta && aoErro(e.error));
    esta.onend = () => {
      if (escuta !== esta) return;
      escuta = null;
      aoFim();
    };
    try {
      esta.start();
    } catch {
      escuta = null;
      aoErro("desconhecido");
    }
  }

  return { podeFalar, podeOuvir: Boolean(Reconhecimento), falar, calar, ouvir, parar: () => void escuta?.stop(), cancelar };
}
