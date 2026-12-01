// DOMÍNIO · resultado: transforma o resultado do servidor (VC-25) no texto que a tela mostra.
// Não calcula nota nenhuma: a nota já vem pronta do servidor (calculada em código lá).
// O feedback (Fase 10, VC-35) é conferido de novo; se vier torto, some, e a nota continua.

const AREAS = [
  ["technical_depth", "Profundidade técnica"],
  ["problem_solving", "Resolução de problemas"],
  ["communication", "Comunicação"],
  ["role_fit", "Aderência à vaga"],
];

/** @param {unknown} v */
const ehObjeto = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** @typedef {{ nome: string, nota: number, bom: string, melhorar: string, citacao: string, dica: string }} FeedbackNaTela */

const CAMPOS_FEEDBACK = ["bom", "melhorar", "citacao", "dica"];

/**
 * O feedback do servidor: exatamente as 4 áreas, na ordem, cada uma com os 4 textos. Qualquer coisa
 * diferente vira null (a tela simplesmente não mostra a seção).
 * @param {unknown} fb
 * @param {Record<string, unknown>} notas
 * @returns {FeedbackNaTela[] | null}
 */
function lerFeedback(fb, notas) {
  if (!Array.isArray(fb) || fb.length !== AREAS.length) return null;
  const saida = [];
  for (let i = 0; i < AREAS.length; i++) {
    const [chave, nome] = AREAS[i];
    const item = fb[i];
    if (!ehObjeto(item) || item.area !== chave || typeof notas[chave] !== "number") return null;
    if (!CAMPOS_FEEDBACK.every((c) => typeof item[c] === "string" && item[c] !== "")) return null;
    saida.push({ nome, nota: /** @type {number} */ (notas[chave]), bom: item.bom, melhorar: item.melhorar, citacao: item.citacao, dica: item.dica });
  }
  return saida;
}

/**
 * @param {unknown} r
 * @returns {{ nota: string, areas: { nome: string, nota: number }[] | null, revisaoHumana: boolean, feedback: FeedbackNaTela[] | null }}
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
  const feedback = r.notas !== null ? lerFeedback(r.feedback, /** @type {Record<string, unknown>} */ (r.notas)) : null;
  return { nota: r.finalScore === null ? "sem nota" : `${r.finalScore} de 100`, areas, revisaoHumana: r.revisaoHumana, feedback };
}
