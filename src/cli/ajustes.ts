// AS CONFIGURAÇÕES DO DONO (etapa A): lê o que está no .env e o que foi digitado no comando.
// Funções puras. A regra é falhar fechado: valor estranho é erro com explicação, nunca "sem limite".

import { conferirEmail } from "../conta/regras.ts";

const PADRAO_USD = "1";
const MAXIMO_USD = 100; // um zero a mais por engano não vira uma conta de mil dólares

// VC-50/51: "0.50" → 500000 micro-dólares.
export function lerTetoMicro(texto: string | undefined): number {
  const t = texto ?? PADRAO_USD;
  const usd = /^\d{1,3}(\.\d{1,6})?$/.test(t) ? Number(t) : NaN;
  const micro = Math.round(usd * 1_000_000);
  if (!(micro >= 1 && usd <= MAXIMO_USD)) {
    throw new Error(`TETO_DIARIO_USD inválido no .env: use um valor em dólares, com ponto, acima de 0 e até ${MAXIMO_USD} (ex.: 0.50)`);
  }
  return micro;
}

export type ComandoDeContas = { acao: "listar" } | { acao: "nova-senha" | "apagar"; email: string } | { acao: "ajuda" };

// VC-49: na dúvida, ajuda. O apagar não tem volta, então só vale com um e-mail escrito por inteiro.
export function interpretarContas(args: string[]): ComandoDeContas {
  const [acao, email, ...sobra] = args;
  if (acao === undefined) return { acao: "listar" };
  const e = conferirEmail(email);
  if ((acao === "nova-senha" || acao === "apagar") && e.ok && sobra.length === 0) return { acao, email: e.valor };
  return { acao: "ajuda" };
}

export interface Publicacao {
  host: "127.0.0.1" | "0.0.0.0"; // onde o servidor escuta
  cookieSeguro: boolean; // o cookie só viaja em HTTPS
  endereco: "socket" | "cloudflare"; // de onde vem o endereço da pessoa (para o limite, VC-61)
}

// VC-60 (etapa C): a chave de publicar. Sem ela, nada muda: só o próprio computador alcança o servidor.
// Com `sim`, a internet alcança, o cookie exige HTTPS e o endereço da pessoa vem do CF-Connecting-IP, que a
// Cloudflare (na frente do Render) escreve; o X-Forwarded-For o Render só completa, então dá para forjar.
// Falhar fechado: `SIM`, `true`, `1` ou espaço sobrando são erro, porque um engano aqui abre ou fecha a porta.
export function lerPublicacao(env: { PUBLICADO?: string }): Publicacao {
  if (env.PUBLICADO === undefined) return { host: "127.0.0.1", cookieSeguro: false, endereco: "socket" };
  if (env.PUBLICADO === "sim") return { host: "0.0.0.0", cookieSeguro: true, endereco: "cloudflare" };
  throw new Error("PUBLICADO inválido: escreva PUBLICADO=sim para publicar na internet, ou não escreva nada para usar só neste computador");
}
