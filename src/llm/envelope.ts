// Peças usadas pelas DUAS IAs (entrevistadora e avaliadora). Funções puras.

// O candidato não consegue "fechar o envelope": os sinais < e > do texto dele viram texto comum.
// Só esses dois: sem < não existe tag, e o resto do texto (como "P&D") chega intacto.
export function emTexto(s: string): string {
  return s.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// A fala do candidato dentro do envelope, marcada como dado (VC-15).
export function envelope(resposta: string): string {
  return `<resposta_candidato>${emTexto(resposta)}</resposta_candidato>`;
}

// Uma chamada com prazo: se a IA não responder a tempo, aperta o "botão de desligar" (cancela o
// pedido de verdade) e vira erro. Quem chama decide o que fazer (plano B, ou ficar sem nota).
export async function comPrazo<T>(p: Promise<T>, ms: number, desligar: AbortController): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, rejeitar) => {
    timer = setTimeout(() => {
      desligar.abort();
      rejeitar(new Error(`passou do limite de tempo (${ms} ms)`));
    }, ms);
  });
  try {
    return await Promise.race([p, prazo]);
  } finally {
    clearTimeout(timer);
  }
}
