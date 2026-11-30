// DOMÍNIO · resposta: quando a tela deixa enviar (VC-30). O servidor confere de novo (VC-23);
// isto aqui só evita mandar o que com certeza seria recusado.

export const LIMITE_RESPOSTA = 4000;

/**
 * @param {string} texto
 * @param {boolean} enviando
 * @returns {boolean}
 */
export function podeEnviar(texto, enviando) {
  return !enviando && typeof texto === "string" && texto.trim() !== "" && texto.length <= LIMITE_RESPOSTA;
}

/**
 * @param {string} texto
 * @returns {string}
 */
export function contador(texto) {
  return `${texto.length} / ${LIMITE_RESPOSTA}`;
}
