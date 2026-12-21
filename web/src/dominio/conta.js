// DOMÍNIO · conta: os limites do cadastro (os mesmos do servidor, há um teste que compara), o aviso
// do que é guardado e a leitura do que o servidor responde. A senha não é conferida aqui: quem diz é o servidor.

export const NOME_MAX = 60;
export const EMAIL_MAX = 254;
export const SENHA_MIN = 8;
export const SENHA_MAX = 128;

export const AVISO_DADOS =
  "Guardamos seu nome, seu e-mail e suas respostas. As respostas são enviadas a uma IA de outra empresa para fazer as " +
  "perguntas e dar a nota. As entrevistas são apagadas depois de 30 dias sem uso. Esqueceu a senha ou quer apagar a " +
  "conta? Fale com quem te convidou para a entrevista.";

/**
 * Corpo de GET /conta, POST /entrar e POST /contas.
 * @param {unknown} corpo
 * @returns {{ nome: string }}
 */
export function lerConta(corpo) {
  const nome = typeof corpo === "object" && corpo !== null ? /** @type {{ nome?: unknown }} */ (corpo).nome : undefined;
  if (typeof nome !== "string" || nome === "") throw new Error("conta fora do formato");
  return { nome };
}
