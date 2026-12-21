// DOMÍNIO · convite: quando dá para apertar Começar. A tela não julga o código (VC-53): só vê se
// há algo escrito. Se ele vale, quem diz é o servidor.

export const LIMITE_CONVITE = 40; // o mesmo do servidor (há um teste que compara)

/**
 * @param {{ exigeConvite: boolean, convite: string, enviando: boolean }} e
 * @returns {boolean}
 */
export function podeComecar({ exigeConvite, convite, enviando }) {
  return !enviando && (!exigeConvite || convite.trim() !== "");
}
