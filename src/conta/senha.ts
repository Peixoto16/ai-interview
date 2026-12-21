// A SENHA (etapa A, VC-48): guarda a "impressão digital" dela, nunca ela.
//
// `scrypt` é uma conta lenta e que gasta memória DE PROPÓSITO: para quem entra é um instante, para quem
// roubou o banco e quer testar milhões de senhas é caro demais. O SAL (16 bytes sorteados por senha) faz
// duas senhas iguais virarem textos diferentes.
//
// Como é pesada (32 MB por cálculo), há uma fila: 2 juntos, 20 esperando. Sem ela, muitos pedidos de
// entrada ao mesmo tempo derrubariam o servidor.

import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 32768, R = 8, P = 3;
const TAMANHO = 32;
const MAXMEM = 64 * 1024 * 1024;
const PREFIXO = `scrypt$${N}$${R}$${P}$`;

const JUNTOS = 2;
const ESPERANDO = 20;

export class FilaCheia extends Error {
  constructor() {
    super("muitos pedidos de entrada ao mesmo tempo");
    this.name = "FilaCheia";
  }
}

let rodando = 0;
const espera: (() => void)[] = [];

async function naFila<T>(fazer: () => Promise<T>): Promise<T> {
  if (rodando < JUNTOS) rodando++;
  else {
    if (espera.length >= ESPERANDO) throw new FilaCheia();
    await new Promise<void>((vez) => espera.push(vez)); // quem sai passa a vaga adiante
  }
  try {
    return await fazer();
  } finally {
    const proximo = espera.shift();
    if (proximo) proximo();
    else rodando--;
  }
}

// NFC: "é" pode vir como uma letra só ou como "e" + acento, dependendo do teclado. Fica sempre igual.
function calcular(senha: string, sal: Buffer): Promise<Buffer> {
  return naFila(
    () =>
      new Promise((ok, erro) =>
        scrypt(senha.normalize("NFC"), sal, TAMANHO, { N, r: R, p: P, maxmem: MAXMEM }, (e, chave) => (e ? erro(e) : ok(chave))),
      ),
  );
}

export async function guardarSenha(senha: string): Promise<string> {
  const sal = randomBytes(16);
  return `${PREFIXO}${sal.toString("base64url")}$${(await calcular(senha, sal)).toString("base64url")}`;
}

export async function senhaConfere(senha: string, guardada: string): Promise<boolean> {
  if (!guardada.startsWith(PREFIXO)) return false;
  const [sal, hash] = guardada.slice(PREFIXO.length).split("$").map((t) => Buffer.from(t, "base64url"));
  if (!hash || hash.length !== TAMANHO) return false;
  return timingSafeEqual(await calcular(senha, sal), hash); // compara sempre no mesmo tempo, acerte ou erre
}
