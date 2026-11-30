// ESTADO · usar-loja: a "ponte" entre a loja e o React. O componente que usa este gancho redesenha
// sempre que a loja muda, e para de escutar quando sai da tela. A loja continua sem saber do React.

import { useSyncExternalStore } from "react";

/** @typedef {import("./loja.js").Estado} Estado */

/**
 * @param {{ ler(): Estado, assinar(fn: () => void): () => void }} loja
 * @returns {Estado}
 */
export function usarLoja(loja) {
  // `ler` devolve o MESMO objeto até a próxima mudança (a loja congela e só troca no `mudar`),
  // que é o que o React precisa para saber se algo mudou.
  return useSyncExternalStore(loja.assinar, loja.ler, loja.ler);
}
