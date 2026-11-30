// DOMÍNIO · erros: cada problema vira uma frase curta para o candidato (nunca detalhe técnico).

export const MENSAGEM_RESPOSTA_ESTRANHA = "O servidor respondeu algo inesperado. Tente de novo.";
const GENERICA = "Não deu certo. Tente de novo.";

/**
 * @param {number} status  0 = sem resposta (rede caiu ou passou do prazo)
 * @param {unknown} corpo
 * @returns {string}
 */
export function mensagemDeErro(status, corpo) {
  if (status === 0) return "Sem conexão com o servidor. Tente de novo.";
  if (status === 404) return "Esta entrevista não existe mais (ela vence depois de 30 min parada).";
  if (status === 503) return "O servidor está cheio agora. Tente em alguns minutos.";
  if (status >= 500) return "Algo deu errado no servidor. Tente de novo.";
  const erro = typeof corpo === "object" && corpo !== null ? /** @type {{ erro?: unknown }} */ (corpo).erro : undefined;
  if (typeof erro === "string" && erro.length > 0 && erro.length <= 200) return erro;
  return GENERICA;
}
