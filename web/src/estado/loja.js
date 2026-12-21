// ESTADO · loja: a "comanda" da tela. Um objeto só com tudo o que a tela mostra agora.
// Quem quer saber de mudanças assina; ninguém mexe no estado por fora (o que sai é congelado).

/**
 * @typedef {{
 *   tela: "carregando" | "conta" | "vagas" | "entrevista" | "avaliando" | "resultado",
 *   vagas: { id: string, titulo: string, descricao: string }[],
 *   nomeDaConta: string | null,
 *   modoDaConta: "entrar" | "criar",
 *   vagaTitulo: string | null,
 *   sessionId: string | null,
 *   pergunta: string | null,
 *   rascunho: string,
 *   enviando: boolean,
 *   erro: string | null,
 *   resultado: { nota: string, areas: { nome: string, nota: number }[] | null, revisaoHumana: boolean, feedback?: { nome: string, nota: number, bom: string, melhorar: string, citacao: string, dica: string }[] | null } | null,
 *   tema: "claro" | "escuro",
 *   consultas: number,
 *   voz: {
 *     ligada: boolean,
 *     fase: "parada" | "falando" | "abrindo" | "ouvindo" | "contando" | "fechando",
 *     segundos: number | null,
 *     aviso: string | null,
 *     podeFalar: boolean,
 *     podeOuvir: boolean,
 *   },
 * }} Estado
 */

/** @template T @param {T} o @returns {T} */
function congelar(o) {
  if (o !== null && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) congelar(v);
  }
  return o;
}

/** @type {Readonly<Estado>} */
export const ESTADO_INICIAL = congelar({
  tela: "carregando",
  vagas: [],
  nomeDaConta: null, // quem entrou; a senha nunca passa por aqui (VC-53)
  modoDaConta: "entrar",
  vagaTitulo: null,
  sessionId: null,
  pergunta: null,
  rascunho: "",
  enviando: false,
  erro: null,
  resultado: null,
  tema: "claro",
  consultas: 0,
  voz: { ligada: false, fase: "parada", segundos: null, aviso: null, podeFalar: false, podeOuvir: false },
});

/** @param {Estado} inicial */
export function criarLoja(inicial) {
  /** @type {Estado} */
  let atual = congelar(structuredClone(inicial));
  /** @type {Set<(e: Estado) => void>} */
  const assinantes = new Set();

  return {
    ler: () => atual,
    /** @param {Partial<Estado>} parcial */
    mudar(parcial) {
      atual = congelar(structuredClone({ ...atual, ...parcial }));
      for (const fn of assinantes) fn(atual);
    },
    /** @param {(e: Estado) => void} fn @returns {() => void} */
    assinar(fn) {
      assinantes.add(fn);
      return () => void assinantes.delete(fn);
    },
  };
}
