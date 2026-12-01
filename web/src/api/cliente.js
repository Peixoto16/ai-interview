// API · cliente: o ÚNICO lugar da tela que fala com o servidor (VC-28, VC-31).
// Só aceita caminho relativo do próprio site; nunca lança por problema de rede: devolve status 0.

export const PRAZO_MS = 120_000; // a última resposta espera a avaliação (até ~60 s) e o feedback (até ~25 s)

/** @typedef {{ status: number, corpo: unknown }} RespostaDoServidor */
/** @typedef {(metodo: string, caminho: string, corpo?: object) => Promise<RespostaDoServidor>} Pedir */

/**
 * @param {typeof fetch} [fetchFn]
 * @param {number} [prazoMs]
 * @returns {Pedir}
 */
export function criarCliente(fetchFn = (url, init) => fetch(url, init), prazoMs = PRAZO_MS) {
  return async (metodo, caminho, corpo) => {
    if (typeof caminho !== "string" || !caminho.startsWith("/") || caminho.startsWith("//")) {
      throw new Error("a tela só fala com o próprio servidor (caminho relativo)");
    }
    /** @type {RequestInit} */
    const init = { method: metodo, signal: AbortSignal.timeout(prazoMs) };
    if (corpo !== undefined) {
      init.body = JSON.stringify(corpo);
      init.headers = { "content-type": "application/json" };
    }

    let resposta;
    try {
      resposta = await fetchFn(caminho, init);
    } catch {
      return { status: 0, corpo: null }; // rede caiu ou passou do prazo
    }
    let lido = null;
    try {
      lido = await resposta.json();
    } catch {
      lido = null; // não era JSON
    }
    return { status: resposta.status, corpo: lido };
  };
}
