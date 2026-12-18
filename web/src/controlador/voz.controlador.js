// CONTROLADOR · voz: conduz a conversa falada (VC-41 a VC-45). Assina a loja: pergunta nova → lê em
// voz alta → abre o microfone → o que ouviu vira rascunho → "Terminei" ou silêncio → envia.
// Não decide nada da entrevista: quem envia é o controlador da entrevista, pelo caminho de sempre.

import { podeEnviar, LIMITE_RESPOSTA } from "../dominio/resposta.js";
import {
  passoDoSilencio, deveFalar, juntarFala, tempoMaximoDaFala, avisoDoMicrofone,
  TETO_DE_REINICIOS, SILENCIO_ATE_CONTAR, AVISO_PAROU_DE_OUVIR, AVISO_NADA_OUVIDO, AVISO_TEXTO_LONGO,
  AVISO_REDE_OSCILOU, AVISO_PAGINA_ESCONDIDA,
} from "../dominio/voz.js";

const TIQUE = 250;
const ESPERA_PARA_FECHAR = 1000;
const ESPERA_PARA_REABRIR = 300;
const ESPERA_PELA_REDE = 1000;
const CLIQUE_DUPLO = 500;
const SALTO_DO_RELOGIO = 2000; // os tiques são de 250 ms: um buraco deste tamanho é o computador que dormiu

/** @param {string} texto */
const avisoDoTamanho = (texto) => (texto.length > LIMITE_RESPOSTA ? AVISO_TEXTO_LONGO : null);

/** @typedef {import("../estado/loja.js").Estado} Estado */

/**
 * @param {{
 *   loja: { ler(): Estado, mudar(p: Partial<Estado>): void, assinar(fn: (e: Estado) => void): () => void },
 *   voz: {
 *     podeFalar: boolean, podeOuvir: boolean,
 *     falar(texto: string, aoTerminar: () => void): void, calar(): void,
 *     ouvir(acoes: { aoAbrir(): void, aoTexto(ditado: string): void, aoErro(codigo: string): void, aoFim(): void }): void,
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
  let abertoEm = 0;
  let ultimoTique = 0;
  let escondida = false;

  /** @param {Partial<Estado["voz"]>} parcial */
  const mudarVoz = (parcial) => loja.mudar({ voz: { ...ler().voz, ...parcial } });
  const escutando = () => ["abrindo", "ouvindo", "contando"].includes(ler().voz.fase);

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
    if (escondida && voz.podeOuvir) return pararTudo(AVISO_PAGINA_ESCONDIDA); // não abre o microfone sem a pessoa ver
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
    abertoEm = ultimoTique = agora();
    mudarVoz({ fase: "abrindo", segundos: null, aviso: null });
    escutar();
  }

  function escutar() {
    const minha = ++vez;
    const base = ler().rascunho;
    let ultimoDitado = "";
    let caiuARede = false;
    voz.ouvir({
      aoAbrir() {
        if (minha === vez && ler().voz.fase === "abrindo") mudarVoz({ fase: "ouvindo" });
      },
      aoTexto(ditado) {
        if (minha !== vez || ditado === ultimoDitado) return;
        ultimoDitado = ditado;
        ultimaPalavra = agora();
        houveFala = true;
        reinicios = 0;
        const texto = juntarFala(base, ditado);
        const { fase, aviso } = ler().voz;
        const novoAviso = avisoDoTamanho(texto);
        if (fase === "contando" || fase === "abrindo") mudarVoz({ fase: "ouvindo", segundos: null });
        if (aviso !== novoAviso) mudarVoz({ aviso: novoAviso });
        entrevista.editar(texto);
      },
      aoErro(codigo) {
        if (minha !== vez || ler().voz.fase === "fechando") return;
        const aviso = avisoDoMicrofone(codigo);
        if (aviso === null) return; // só silêncio: o fim vem a seguir e a escuta reabre
        if (codigo !== "network") return pararTudo(aviso);
        caiuARede = true;
        houveFala = false; // a pessoa pode estar falando sem ser ouvida: não enviar pela metade
        mudarVoz({ fase: "ouvindo", segundos: null, aviso: AVISO_REDE_OSCILOU });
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
      // O relógio saltou (o computador dormiu): recomeça do 3, para nunca enviar sem a contagem à vista.
      if (agora() - ultimoTique > SALTO_DO_RELOGIO) ultimaPalavra = Math.max(ultimaPalavra, agora() - SILENCIO_ATE_CONTAR);
      ultimoTique = agora();
      const { rascunho, enviando, voz: v } = ler();
      const passo = passoDoSilencio(agora() - ultimaPalavra, houveFala && podeEnviar(rascunho, enviando));
      if (passo.acao === "enviar") return fechar();
      const fase = passo.acao === "contar" ? "contando" : v.fase === "abrindo" ? "abrindo" : "ouvindo";
      const segundos = passo.acao === "contar" ? passo.segundos : null;
      if (v.fase !== fase || v.segundos !== segundos) mudarVoz({ fase, segundos });
      vigiarSilencio(minha);
    });
  }

  /** O botão "Terminei". Ele aparece onde estava o "Falar": o segundo clique de um clique duplo não vale. */
  function terminei() {
    if (agora() - abertoEm >= CLIQUE_DUPLO) fechar();
  }

  /** Fecha o microfone, espera as últimas palavras e envia. O botão e o silêncio passam por aqui. */
  function fechar() {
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
    pararTudo(avisoDoTamanho(rascunho) ?? AVISO_NADA_OUVIDO);
  }

  /** O botão Enviar e o Ctrl+Enter. Escutando, é o mesmo que "Terminei". */
  function enviar() {
    if (escutando()) return fechar();
    if (ler().voz.fase === "fechando") return; // já está a caminho
    void entrevista.enviar();
  }

  /** A pessoa mexeu no texto: quem digita manda, e a voz para. @param {string} texto */
  function digitar(texto) {
    const { fase, aviso } = ler().voz;
    if (fase !== "parada" || aviso !== null) pararTudo(avisoDoTamanho(texto));
    entrevista.editar(texto);
  }

  /** A pessoa clicou na caixa, ou andou com as setas, para corrigir: fecha o microfone e guarda o texto. */
  function segurar() {
    if (escutando()) pararTudo(ler().voz.aviso);
  }

  /** Outra aba na frente: não ouve o que a pessoa não está vendo. Uma resposta já a caminho segue. @param {boolean} oculta */
  function visibilidade(oculta) {
    escondida = oculta;
    if (oculta && voz.podeOuvir && (escutando() || ler().voz.fase === "falando")) pararTudo(AVISO_PAGINA_ESCONDIDA);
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

  return { iniciar, ligar, desligar, ouvirAgora, terminei, digitar, segurar, visibilidade, enviar };
}
