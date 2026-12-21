// ESTADO · loja: a "comanda" da tela. Um objeto só com tudo o que a tela mostra agora.
// Quem quer saber de mudanças assina; ninguém mexe no estado por fora (o que sai é congelado).

/**
 * @typedef {{
 *   tela: "carregando" | "vagas" | "entrevista" | "avaliando" | "resultado",
 *   vagas: { id: string, titulo: string, descricao: string }[],
 *   exigeConvite: boolean,
 *   convite: string,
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
  exigeConvite: true, // até o servidor dizer que não (VC-53)
  convite: "", // só na memória da página: nunca no endereço nem salvo no navegador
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
