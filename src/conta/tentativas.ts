// O FREIO DE QUEM CHUTA SENHA (etapa A, VC-57): 10 tentativas por e-mail a cada 15 minutos.
// Conta ANTES de conferir a senha: contando só o erro, depois, 100 pedidos juntos passariam todos.
// Fica na memória deste processo (um servidor só, ADR 0008) e guarda no máximo 10.000 e-mails.

const MAXIMO = 10;
const JANELA_MS = 15 * 60_000;
const LIMITE_EMAILS = 10_000;

export interface Tentativas {
  tentar(email: string): boolean; // false = passou do limite
  acertou(email: string): void;
  devolver(email: string): void; // a senha nem chegou a ser conferida: não foi um chute
}

export function criarTentativas(op: { agora?: () => number } = {}): Tentativas {
  const agora = op.agora ?? Date.now;
  const porEmail = new Map<string, { desde: number; vezes: number }>(); // na ordem em que entraram
  return {
    tentar(email) {
      const t = agora();
      let c = porEmail.get(email);
      if (!c || t - c.desde >= JANELA_MS) {
        porEmail.delete(email); // sai do lugar antigo: a janela é nova
        if (porEmail.size >= LIMITE_EMAILS) porEmail.delete(porEmail.keys().next().value!);
        c = { desde: t, vezes: 0 };
        porEmail.set(email, c);
      }
      if (c.vezes >= MAXIMO) return false;
      c.vezes++;
      return true;
    },
    acertou: (email) => void porEmail.delete(email),
    // Sair da memória quando zera importa: senão, pedidos recusados em massa empurrariam para fora quem está travado.
    devolver(email) {
      const c = porEmail.get(email);
      if (c && --c.vezes <= 0) porEmail.delete(email);
    },
  };
}
