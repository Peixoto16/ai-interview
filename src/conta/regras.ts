// AS REGRAS DO CADASTRO (etapa A, VC-48): o que é um nome, um e-mail e uma senha aceitáveis.
// Funções puras: sem rede, sem banco. O que entra é dado de fora, então começa como `unknown`.

export type Conferido = { ok: true; valor: string } | { ok: false; erro: string };

export const NOME_MAX = 60;
export const EMAIL_MAX = 254;
export const SENHA_MIN = 8;
export const SENHA_MAX = 128;

const CONTROLE = /\p{Cc}/u; // caracteres invisíveis (apagar a tela, nulo...): o terminal e o banco não gostam
const recusa = (erro: string): Conferido => ({ ok: false, erro });

export function conferirNome(t: unknown): Conferido {
  const valor = typeof t === "string" ? t.trim().replace(/ +/g, " ") : "";
  if (valor === "" || valor.length > NOME_MAX || CONTROLE.test(valor)) return recusa(`o nome tem que ter de 1 a ${NOME_MAX} caracteres`);
  return { ok: true, valor };
}

// Só confere a cara ("algo@algo.algo"). Se o endereço existe, só mandando um e-mail para saber (etapa C).
export function conferirEmail(t: unknown): Conferido {
  const valor = typeof t === "string" ? t.trim().toLowerCase() : "";
  if (valor.length > EMAIL_MAX || CONTROLE.test(valor) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor)) return recusa("confira o e-mail");
  return { ok: true, valor };
}

// Sem exigir símbolo ou número: o que protege uma senha é o tamanho. Espaço conta.
export function conferirSenha(t: unknown): Conferido {
  if (typeof t !== "string" || t.length < SENHA_MIN || t.length > SENHA_MAX) return recusa(`a senha tem que ter de ${SENHA_MIN} a ${SENHA_MAX} caracteres`);
  return { ok: true, valor: t };
}
