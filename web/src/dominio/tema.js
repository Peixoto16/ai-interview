// DOMÍNIO · tema: claro ou escuro. A escolha salva ganha; sem escolha válida, segue o sistema.

/** @typedef {"claro" | "escuro"} Tema */

/**
 * @param {string | null} salvo
 * @param {boolean} sistemaEscuro
 * @returns {Tema}
 */
export function temaInicial(salvo, sistemaEscuro) {
  if (salvo === "claro" || salvo === "escuro") return salvo;
  return sistemaEscuro ? "escuro" : "claro";
}

/**
 * @param {Tema} tema
 * @returns {Tema}
 */
export function outroTema(tema) {
  return tema === "escuro" ? "claro" : "escuro";
}

/**
 * O botão diz para onde vai.
 * @param {Tema} tema
 * @returns {string}
 */
export function rotuloDoBotao(tema) {
  return tema === "escuro" ? "☀ Claro" : "☾ Escuro";
}
