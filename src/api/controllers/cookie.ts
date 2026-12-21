// O COOKIE DE QUEM ENTROU (etapa A, VC-56): o crachá que o navegador mostra sozinho a cada pedido.
// - HttpOnly: o JavaScript da página não consegue ler (um script malicioso não rouba o crachá).
// - SameSite=Strict: outro site não consegue usar o crachá da pessoa.
// Ao publicar com HTTPS (etapa C), falta acrescentar `Secure`: só viajar em conexão protegida.

import { ENTRADA_MS } from "../../conta/token.ts";

const NOME = "ai_interview";
const REGRAS = "Path=/; HttpOnly; SameSite=Strict";
const TOKEN = /^[\w-]{43}$/;

export const escreverCookie = (token: string): string => `${NOME}=${token}; ${REGRAS}; Max-Age=${ENTRADA_MS / 1000}`;
export const APAGAR_COOKIE = `${NOME}=; ${REGRAS}; Max-Age=0`;

// O cabeçalho vem de fora ("a=1; b=2"): só interessa o nosso nome, com cara de token. O resto é ignorado.
export function lerToken(cabecalho: string | undefined): string | undefined {
  for (const parte of (cabecalho ?? "").split(";")) {
    const [nome, valor] = parte.trim().split("=", 2);
    if (nome === NOME && valor !== undefined && TOKEN.test(valor)) return valor;
  }
  return undefined;
}
