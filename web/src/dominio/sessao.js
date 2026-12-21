// DOMÍNIO · sessão: o número da sessão no endereço e a leitura do que o servidor responde.
// Tudo que vem do servidor entra como `unknown` e é conferido aqui; formato estranho = erro.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PREFIXO = "#sessao=";

/** @typedef {{ id: string, titulo: string, descricao: string }} VagaVisivel */

/** @param {unknown} v */
const ehObjeto = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
/** @param {unknown} v */
const ehTexto = (v) => typeof v === "string" && v.length > 0;

/**
 * Lê o número da sessão do endereço (a parte depois do #). Aceita só "#sessao=<uuid>".
 * @param {string} hash
 * @returns {string | null}
 */
export function lerSessaoDoHash(hash) {
  if (typeof hash !== "string" || !hash.startsWith(PREFIXO)) return null;
  const id = hash.slice(PREFIXO.length);
  return UUID.test(id) ? id : null;
}

/**
 * @param {string} id
 * @returns {string}
 */
export function hashDaSessao(id) {
  return PREFIXO + id;
}

/**
 * @param {string} id
 * @returns {boolean}
 */
export function ehIdDeSessao(id) {
  return typeof id === "string" && UUID.test(id);
}

/**
 * Corpo do GET /vagas. Só um `false` escrito pelo servidor dispensa o convite (VC-53).
 * @param {unknown} corpo
 * @returns {{ vagas: VagaVisivel[], exigeConvite: boolean }}
 */
export function lerVagas(corpo) {
  if (!ehObjeto(corpo) || !Array.isArray(corpo.vagas)) throw new Error("lista de vagas fora do formato");
  const vagas = corpo.vagas.map((v) => {
    if (!ehObjeto(v) || !ehTexto(v.id) || !ehTexto(v.titulo) || typeof v.descricao !== "string") {
      throw new Error("vaga fora do formato");
    }
    return { id: v.id, titulo: v.titulo, descricao: v.descricao };
  });
  return { vagas, exigeConvite: corpo.exigeConvite !== false };
}

/**
 * Corpo do POST /sessoes.
 * @param {unknown} corpo
 * @returns {{ sessionId: string, pergunta: string }}
 */
export function lerComecou(corpo) {
  if (!ehObjeto(corpo) || !ehIdDeSessao(corpo.sessionId) || !ehTexto(corpo.pergunta)) {
    throw new Error("começo da entrevista fora do formato");
  }
  return { sessionId: corpo.sessionId, pergunta: corpo.pergunta };
}

/**
 * Corpo do POST /sessoes/<id>/respostas. O fim só existe quando o servidor diz `fim: true`.
 * @param {unknown} corpo
 * @returns {{ tipo: "pergunta", pergunta: string } | { tipo: "fim" }}
 */
export function lerPasso(corpo) {
  if (ehObjeto(corpo) && corpo.fim === true) return { tipo: "fim" };
  if (ehObjeto(corpo) && ehTexto(corpo.pergunta)) return { tipo: "pergunta", pergunta: corpo.pergunta };
  throw new Error("resposta do passo fora do formato");
}

/**
 * Corpo do GET /sessoes/<id>: a pergunta da vez, "avaliando" ou o resultado.
 * @param {unknown} corpo
 * @returns {{ tipo: "pergunta", pergunta: string } | { tipo: "avaliando" } | { tipo: "resultado", resultado: unknown }}
 */
export function lerSituacao(corpo) {
  if (ehObjeto(corpo) && corpo.encerrada === false && ehTexto(corpo.pergunta)) return { tipo: "pergunta", pergunta: corpo.pergunta };
  if (ehObjeto(corpo) && corpo.encerrada === true && corpo.avaliando === true) return { tipo: "avaliando" };
  if (ehObjeto(corpo) && corpo.encerrada === true && ehObjeto(corpo.resultado)) return { tipo: "resultado", resultado: corpo.resultado };
  throw new Error("situação da sessão fora do formato");
}
