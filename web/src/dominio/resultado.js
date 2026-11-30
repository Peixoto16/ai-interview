// DOMÍNIO · resultado: transforma o resultado do servidor (VC-25) no texto que a tela mostra.
// Não calcula nota nenhuma: a nota já vem pronta do servidor (calculada em código lá).

const AREAS = [
  ["technical_depth", "Profundidade técnica"],
  ["problem_solving", "Resolução de problemas"],
  ["communication", "Comunicação"],
  ["role_fit", "Aderência à vaga"],
];

/** @param {unknown} v */
const ehObjeto = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * @param {unknown} r
 * @returns {{ nota: string, areas: { nome: string, nota: number }[] | null, revisaoHumana: boolean }}
 */
export function resultadoNaTela(r) {
  if (!ehObjeto(r) || typeof r.revisaoHumana !== "boolean") throw new Error("resultado fora do formato");
  if (r.finalScore !== null && typeof r.finalScore !== "number") throw new Error("nota final fora do formato");
  if (r.notas !== null && !ehObjeto(r.notas)) throw new Error("notas por área fora do formato");

  /** @type {{ nome: string, nota: number }[] | null} */
  let areas = null;
  if (r.notas !== null) {
    const notas = /** @type {Record<string, unknown>} */ (r.notas);
    areas = AREAS.map(([chave, nome]) => {
      const n = notas[chave];
      if (typeof n !== "number") throw new Error(`nota da área ${chave} fora do formato`);
      return { nome, nota: n };
    });
  }
  return { nota: r.finalScore === null ? "sem nota" : `${r.finalScore} de 100`, areas, revisaoHumana: r.revisaoHumana };
}
