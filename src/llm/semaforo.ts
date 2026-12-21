// O SEMÁFORO (etapa A, VC-52): no máximo N chamadas à IA ao mesmo tempo, como uma catraca.
// Quem chega com a catraca cheia espera em fila, na ordem de chegada. A espera gasta o prazo que o
// pedido já tinha: se ele acabar, quem chama aperta o `signal`, e o pedido sai da fila sem chamar.
// A contagem mora na memória: vale para um servidor só (ADR 0008).

import type { LlmCall } from "./types.ts";

const desistiu = () => new Error("desistiu enquanto esperava a vez");

export function comSemaforo(call: LlmCall, maximo: number): LlmCall {
  if (!Number.isSafeInteger(maximo) || maximo < 1) throw new Error("o semáforo precisa de pelo menos 1 vaga");
  let livres = maximo;
  const fila: (() => void)[] = [];

  function entrar(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) return Promise.reject(desistiu());
    if (livres > 0) {
      livres--;
      return Promise.resolve();
    }
    return new Promise((entrou, falhou) => {
      const vez = () => {
        signal?.removeEventListener("abort", sairDaFila);
        entrou();
      };
      const sairDaFila = () => {
        fila.splice(fila.indexOf(vez), 1);
        falhou(desistiu());
      };
      fila.push(vez);
      signal?.addEventListener("abort", sairDaFila, { once: true });
    });
  }

  // Quem termina passa a vaga direto para o próximo da fila; sem fila, a vaga fica livre.
  function sair(): void {
    const proximo = fila.shift();
    if (proximo) proximo();
    else livres++;
  }

  return async (req) => {
    await entrar(req.signal);
    try {
      return await call(req);
    } finally {
      sair();
    }
  };
}
