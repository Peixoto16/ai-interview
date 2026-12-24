// O COOKIE DE QUEM ENTROU (etapa A, VC-56): o crachá que o navegador mostra sozinho a cada pedido.
// - HttpOnly: o JavaScript da página não consegue ler (um script malicioso não rouba o crachá).
// - SameSite=Strict: outro site não consegue usar o crachá da pessoa.
// - Secure (etapa C, VC-60, só publicado): só viaja em conexão protegida (HTTPS). No PC é http, então fica de fora.

import { ENTRADA_MS } from "../../conta/token.ts";

const NOME = "ai_interview";
const REGRAS = "Path=/; HttpOnly; SameSite=Strict";
const TOKEN = /^[\w-]{43}$/;

const regras = (seguro: boolean) => (seguro ? `${REGRAS}; Secure` : REGRAS);
export const escreverCookie = (token: string, seguro: boolean): string => `${NOME}=${token}; ${regras(seguro)}; Max-Age=${ENTRADA_MS / 1000}`;
export const apagarCookie = (seguro: boolean): string => `${NOME}=; ${regras(seguro)}; Max-Age=0`;

// O cabeçalho vem de fora ("a=1; b=2"): só interessa o nosso nome, com cara de token. O resto é ignorado.
export function lerToken(cabecalho: string | undefined): string | undefined {
  for (const parte of (cabecalho ?? "").split(";")) {
    const [nome, valor] = parte.trim().split("=", 2);
    if (nome === NOME && valor !== undefined && TOKEN.test(valor)) return valor;
  }
  return undefined;
}
