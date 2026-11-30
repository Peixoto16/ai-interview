// DOMÍNIO · consulta: enquanto a nota é calculada, perguntar de novo a cada 2 s, no máximo 60 vezes
// (2 minutos). Depois disso, para: a tela avisa que está demorando.

export const ESPERA_MS = 2000;
export const MAX_CONSULTAS = 60;

/**
 * @param {number} tentativas  quantas consultas já foram feitas
 * @returns {number | null}    quanto esperar até a próxima, ou null para parar
 */
export function proximaConsulta(tentativas) {
  return tentativas < MAX_CONSULTAS ? ESPERA_MS : null;
}
