// DOMÍNIO · voz: as regras puras da conversa falada (VC-42 a VC-46). Quando falar, quanto silêncio
// vale como "terminei", qual voz usar e o que dizer quando o microfone falha. Não toca no navegador.

/** Quantas vezes seguidas a escuta pode reabrir sem ouvir nada novo. */
export const TETO_DE_REINICIOS = 5;

export const SILENCIO_ATE_CONTAR = 3000;
const SILENCIO_ATE_ENVIAR = 6000;

export const AVISO_PRIVACIDADE =
  "Com a voz ligada, o navegador pode mandar o áudio para a empresa dele (como Google ou Microsoft) para virar texto. Este site não guarda o áudio.";
export const LEMBRETE_TERMOS = "Confira os termos técnicos. Clicar na caixa para corrigir já segura o envio automático.";
export const AVISO_PAROU_DE_OUVIR = "O microfone parou de ouvir. Clique em Falar para tentar de novo, ou continue digitando.";
export const AVISO_NADA_OUVIDO = "Não ouvi nenhuma palavra. Clique em Falar para tentar de novo, ou continue digitando.";
export const AVISO_TEXTO_LONGO = "A resposta passou do limite de caracteres. Corte um pouco antes de enviar.";
export const AVISO_REDE_OSCILOU = "A conexão falhou por um instante. Confira o texto, repita o que faltou ou clique em Terminei.";
export const AVISO_PAGINA_ESCONDIDA = "A voz parou porque esta página ficou escondida. Clique em Falar para continuar, ou responda digitando.";

/**
 * O silêncio virou o quê? Só conta quando há uma resposta que pode ser enviada.
 * @param {number} ms tempo desde a última palavra
 * @param {boolean} podeEnviar
 * @returns {{ acao: "ouvir" } | { acao: "contar", segundos: number } | { acao: "enviar" }}
 */
export function passoDoSilencio(ms, podeEnviar) {
  if (!podeEnviar || ms < SILENCIO_ATE_CONTAR) return { acao: "ouvir" };
  if (ms >= SILENCIO_ATE_ENVIAR) return { acao: "enviar" };
  return { acao: "contar", segundos: Math.ceil((SILENCIO_ATE_ENVIAR - ms) / 1000) };
}

/**
 * Esta mudança pede para ler a pergunta em voz alta? Compara o antes e o agora da loja.
 * A pergunta pode se repetir com o mesmo texto (a de reserva): por isso "o envio deu certo" também vale.
 * @param {{ tela: string, pergunta: string | null, enviando: boolean, erro: string | null, voz: { ligada: boolean } }} antes
 * @param {{ tela: string, pergunta: string | null, enviando: boolean, erro: string | null, voz: { ligada: boolean } }} agora
 * @returns {boolean}
 */
export function deveFalar(antes, agora) {
  if (!agora.voz.ligada || agora.tela !== "entrevista" || !agora.pergunta || agora.enviando) return false;
  if (antes.tela !== "entrevista" || !antes.voz.ligada || antes.pergunta !== agora.pergunta) return true;
  return antes.enviando && agora.erro === null;
}

/**
 * @param {string} base o texto que já estava na caixa quando o microfone abriu
 * @param {string} ditado tudo o que foi ouvido desde então
 * @returns {string}
 */
export function juntarFala(base, ditado) {
  const falado = ditado.trim();
  if (falado === "") return base;
  return base.trim() === "" ? falado : `${base.trimEnd()} ${falado}`;
}

/**
 * Frases curtas: alguns navegadores cortam uma fala longa no meio.
 * @param {string} texto
 * @returns {string[]}
 */
export function partirEmFrases(texto) {
  return texto.split(/(?<=[.!?…])\s+/).map((f) => f.trim()).filter((f) => f !== "");
}

/**
 * Se o navegador não avisar que terminou de ler, depois disto o microfone abre assim mesmo.
 * @param {string} texto
 * @returns {number}
 */
export function tempoMaximoDaFala(texto) {
  return 5000 + 120 * texto.length;
}

/**
 * @template {{ name: string, lang: string }} V
 * @param {V[]} vozes
 * @returns {V | null}
 */
export function escolherVoz(vozes) {
  const brasil = vozes.filter((v) => /^pt[-_]br/i.test(v.lang));
  for (const nome of [/natural/i, /daniel/i, /google/i]) {
    const achou = brasil.find((v) => nome.test(v.name));
    if (achou) return achou;
  }
  return brasil[0] ?? null;
}

/**
 * @param {string} codigo o código de erro que o navegador mandou
 * @returns {string | null} null = não é um problema para mostrar
 */
export function avisoDoMicrofone(codigo) {
  if (codigo === "no-speech" || codigo === "aborted") return null;
  if (codigo === "not-allowed" || codigo === "service-not-allowed") {
    return "O microfone está bloqueado. Libere no cadeado ao lado do endereço, ou continue digitando.";
  }
  if (codigo === "audio-capture") return "Não encontrei um microfone. Conecte um, ou continue digitando.";
  if (codigo === "network") return "A escuta precisa de internet e a conexão falhou. Clique em Falar para tentar de novo, ou continue digitando.";
  return "Não consegui usar o microfone. Você pode continuar digitando.";
}
