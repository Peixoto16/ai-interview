// O CRACHÁ DE QUEM ENTROU (etapa A, VC-56): um número sorteado, impossível de adivinhar.
// O navegador guarda o token; o banco, só a impressão dele. Quem copiar o banco não consegue entrar.
// Aqui um SHA-256 simples basta (a senha precisa do scrypt): ninguém testa 2^256 possibilidades.

import { createHash, randomBytes } from "node:crypto";

export const ENTRADA_MS = 7 * 24 * 60 * 60_000; // 7 dias

export const gerarToken = (): string => randomBytes(32).toString("base64url");
export const impressaoDoToken = (token: string): string => createHash("sha256").update(token).digest("hex");
