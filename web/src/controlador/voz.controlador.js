// CONTROLADOR · voz: conduz a conversa falada (VC-41 a VC-45). Assina a loja: pergunta nova → lê em
// voz alta → abre o microfone → o que ouviu vira rascunho → "Terminei" ou silêncio → envia.
// Não decide nada da entrevista: quem envia é o controlador da entrevista, pelo caminho de sempre.

import { podeEnviar, LIMITE_RESPOSTA } from "../dominio/resposta.js";
import {
  passoDoSilencio, deveFalar, juntarFala, tempoMaximoDaFala, avisoDoMicrofone,
  TETO_DE_REINICIOS, AVISO_PAROU_DE_OUVIR, AVISO_NADA_OUVIDO, AVISO_TEXTO_LONGO,
} from "../dominio/voz.js";

const TIQUE = 250;
const ESPERA_PARA_FECHAR = 1000;
const ESPERA_PARA_REABRIR = 300;
const ESPERA_PELA_REDE = 1000;

/** @typedef {import("../estado/loja.js").Estado} Estado */

/**
 * @param {{
 *   loja: { ler(): Estado, mudar(p: Partial<Estado>): void, assinar(fn: (e: Estado) => void): () => void },
 *   voz: {
 *     podeFalar: boolean, podeOuvir: boolean,
 *     falar(texto: string, aoTerminar: () => void): void, calar(): void,
 *     ouvir(acoes: { aoTexto(ditado: string): void, aoErro(codigo: string): void, aoFim(): void }): void,
 *     parar(): void, cancelar(): void,
 *   },
 *   entrevista: { enviar(): unknown, editar(texto: string): void },
 *   agendar(ms: number, fn: () => void): void,
 *   agora(): number,
 * }} deps
 */
export function criarControladorDeVoz({ loja, voz, entrevista, agendar, agora }) {
  const { ler } = loja;

  /** Cada leitura ou escuta tem um número. Aviso ou cronômetro de um número antigo não vale mais. */
  let vez = 0;
  let anterior = ler();
  let reinicios = 0;
  let ultimaPalavra = 0;
  let houveFala = false; // só conta o silêncio depois de alguma palavra

  /** @param {Partial<Estado["voz"]>} parcial */
  const mudarVoz = (parcial) => loja.mudar({ voz: { ...ler().voz, ...parcial } });
  const escutando = () => ler().voz.fase === "ouvindo" || ler().voz.fase === "contando";

  /** Cala, fecha o microfone e invalida tudo o que estava a caminho. @param {string | null} [aviso] */
  function pararTudo(aviso = null) {
    vez++;
    voz.calar();
    voz.cancelar();
    mudarVoz({ fase: "parada", segundos: null, aviso });
  }

  /** @param {Estado} estado */
  function aoMudar(estado) {
    const antes = anterior;
    anterior = estado; // antes de agir: o que este controlador muda também passa por aqui
    if (estado.tela !== "entrevista" || estado.enviando) {
      if (estado.voz.fase !== "parada") pararTudo();
      return;
    }
    if (deveFalar(antes, estado)) lerPergunta(/** @type {string} */ (estado.pergunta));
  }

  /** @param {string} pergunta */
  function lerPergunta(pergunta) {
    pararTudo();
    if (!voz.podeFalar) return abrirMicrofone();
    const minha = vez;
    mudarVoz({ fase: "falando" });
    const seguir = () => {
      if (minha !== vez) return;
      voz.calar();
      abrirMicrofone();
    };
    agendar(tempoMaximoDaFala(pergunta), seguir);
    voz.falar(pergunta, seguir);
  }

  function abrirMicrofone() {
    if (!voz.podeOuvir) return pararTudo();
    reinicios = 0;
    houveFala = false;
    mudarVoz({ fase: "ouvindo", segundos: null, aviso: null });
    escutar();
  }

  function escutar() {
    const minha = ++vez;
    const base = ler().rascunho;
    let ultimoDitado = "";
    let caiuARede = false;
    voz.ouvir({
      aoTexto(ditado) {
        if (minha !== vez || ditado === ultimoDitado) return;
        ultimoDitado = ditado;
        ultimaPalavra = agora();
        houveFala = true;
        reinicios = 0;
        if (ler().voz.fase === "contando") mudarVoz({ fase: "ouvindo", segundos: null });
        entrevista.editar(juntarFala(base, ditado));
      },
      aoErro(codigo) {
        if (minha !== vez || ler().voz.fase === "fechando") return;
        const aviso = avisoDoMicrofone(codigo);
        if (aviso === null) return; // só silêncio: o fim vem a seguir e a escuta reabre
        if (codigo !== "network") return pararTudo(aviso);
        caiuARede = true;
        houveFala = false; // a pessoa pode estar falando sem ser ouvida: não enviar pela metade
      },
      aoFim() {
        if (minha !== vez) return;
        if (ler().voz.fase === "fechando") return concluir();
        reabrir(caiuARede);
      },
    });
    if (minha === vez) vigiarSilencio(minha);
  }

  /** A escuta acabou sozinha: abre outra, que continua do texto que já está na caixa. @param {boolean} caiuARede */
  function reabrir(caiuARede) {
    if (reinicios >= TETO_DE_REINICIOS) return pararTudo(caiuARede ? avisoDoMicrofone("network") : AVISO_PAROU_DE_OUVIR);
    reinicios++;
    const minha = ++vez;
    agendar(caiuARede ? ESPERA_PELA_REDE : ESPERA_PARA_REABRIR, () => {
      if (minha === vez && escutando()) escutar();
    });
  }

  /** @param {number} minha */
  function vigiarSilencio(minha) {
    agendar(TIQUE, () => {
      if (minha !== vez || !escutando()) return;
      const { rascunho, enviando, voz: v } = ler();
      const passo = passoDoSilencio(agora() - ultimaPalavra, houveFala && podeEnviar(rascunho, enviando));
      if (passo.acao === "enviar") return terminei();
      const fase = passo.acao === "contar" ? "contando" : "ouvindo";
      const segundos = passo.acao === "contar" ? passo.segundos : null;
      if (v.fase !== fase || v.segundos !== segundos) mudarVoz({ fase, segundos });
      vigiarSilencio(minha);
    });
  }

  /** Fecha o microfone, espera as últimas palavras e envia. O botão e o silêncio passam por aqui. */
  function terminei() {
    if (!escutando()) return;
    const minha = vez;
    mudarVoz({ fase: "fechando", segundos: null });
    agendar(ESPERA_PARA_FECHAR, () => {
      if (minha === vez) concluir();
    });
    voz.parar();
  }

  function concluir() {
    const { rascunho, enviando } = ler();
    if (podeEnviar(rascunho, enviando)) {
      pararTudo();
      void entrevista.enviar();
      return;
    }
    pararTudo(rascunho.length > LIMITE_RESPOSTA ? AVISO_TEXTO_LONGO : AVISO_NADA_OUVIDO);
  }

  /** O botão Enviar e o Ctrl+Enter. Escutando, é o mesmo que "Terminei". */
  function enviar() {
    if (escutando()) return terminei();
    if (ler().voz.fase === "fechando") return; // já está a caminho
    void entrevista.enviar();
  }

  /** A pessoa mexeu no texto: quem digita manda, e a voz para. @param {string} texto */
  function digitar(texto) {
    if (ler().voz.fase !== "parada") pararTudo();
    entrevista.editar(texto);
  }

  function ouvirAgora() {
    const { tela, enviando, voz: v } = ler();
    if (!v.ligada || tela !== "entrevista" || enviando) return;
    pararTudo();
    abrirMicrofone();
  }

  /** Ligar no meio da entrevista já lê a pergunta da tela: quem percebe é o aoMudar. */
  function ligar() {
    if (voz.podeFalar || voz.podeOuvir) mudarVoz({ ligada: true, aviso: null });
  }

  function desligar() {
    pararTudo();
    mudarVoz({ ligada: false });
  }

  function iniciar() {
    mudarVoz({ podeFalar: voz.podeFalar, podeOuvir: voz.podeOuvir });
    anterior = ler();
    loja.assinar(aoMudar);
  }

  return { iniciar, ligar, desligar, ouvirAgora, terminei, digitar, enviar };
}
