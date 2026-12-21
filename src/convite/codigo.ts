// O CÓDIGO DO CONVITE (etapa A, VC-47): as regras puras. Quem guarda e desconta é `store/convites.ts`.
//
// 12 símbolos sorteados, mostrados em 3 grupos: `7K2P-X9QM-40RD`. São 32 símbolos possíveis em cada
// posição (60 bits no total): adivinhar é inviável. O alfabeto não tem I, L, O nem U, que se confundem
// com 1, 0 e V; quem digitar O, I ou L mesmo assim é entendido.

import { createHash, randomBytes } from "node:crypto";

const ALFABETO = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const TAMANHO = 12;

export function gerarCodigo(bytes: Uint8Array = randomBytes(TAMANHO)): string {
  // 256 valores de byte ÷ 32 símbolos dá conta exata: nenhum símbolo sai mais que os outros
  const s = Array.from(bytes.subarray(0, TAMANHO), (b) => ALFABETO[b & 31]).join("");
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}

// Do jeito que a pessoa digitou para os 12 símbolos. `null` = não tem cara de convite.
export function normalizarCodigo(texto: string): string | null {
  const s = texto
    .toUpperCase()
    .replace(/[\s\-–—]/g, "")
    .replaceAll("O", "0")
    .replace(/[IL]/g, "1");
  return s.length === TAMANHO && [...s].every((c) => ALFABETO.includes(c)) ? s : null;
}

// A impressão digital: do código se chega a ela, dela não se volta ao código. É só ela que vai ao banco.
// SHA-256 simples basta porque o código é sorteado (uma senha escolhida por gente pediria algo mais lento).
export function impressaoDoCodigo(normalizado: string): string {
  return createHash("sha256").update(normalizado).digest("hex");
}
