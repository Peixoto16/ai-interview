// CONTROLADOR · conta: entrar, criar conta e sair (VC-53). A senha chega da tela, vai para a api e acaba ali:
// não passa pela loja nem é guardada. Depois de entrar, quem decide para onde ir é o `continuar` da entrevista.

import { lerConta } from "../dominio/conta.js";
import { mensagemDeErro, MENSAGEM_RESPOSTA_ESTRANHA } from "../dominio/erros.js";
import { SEM_SESSAO } from "./entrevista.controlador.js";

/** @typedef {import("../estado/loja.js").Estado} Estado */
/** @typedef {{ status: number, corpo: unknown }} RespostaDoServidor */

/**
 * @param {{
 *   api: {
 *     entrar(dados: { email: string, senha: string }): Promise<RespostaDoServidor>,
 *     criar(dados: { nome: string, email: string, senha: string }): Promise<RespostaDoServidor>,
 *     sair(): Promise<RespostaDoServidor>,
 *   },
 *   loja: { ler(): Estado, mudar(p: Partial<Estado>): void },
 *   navegador: { limparHash(): void },
 *   continuar(): Promise<unknown>,
 * }} deps
 */
export function criarControladorDaConta({ api, loja, navegador, continuar }) {
  const { ler, mudar } = loja;

  /** @param {() => Promise<RespostaDoServidor>} pedir */
  async function identificar(pedir) {
    if (ler().enviando) return; // clique duplo
    mudar({ enviando: true });
    const r = await pedir();
    if (r.status !== 200 && r.status !== 201) return mudar({ enviando: false, erro: mensagemDeErro(r.status, r.corpo) });
    try {
      mudar({ nomeDaConta: lerConta(r.corpo).nome, erro: null });
    } catch {
      return mudar({ enviando: false, erro: MENSAGEM_RESPOSTA_ESTRANHA });
    }
    // O botão só volta quando a tela já trocou: um 2º clique no meio mandaria outro cadastro.
    try {
      await continuar();
    } finally {
      mudar({ enviando: false });
    }
  }

  /** @param {{ email: string, senha: string }} dados */
  const entrar = (dados) => identificar(() => api.entrar(dados));
  /** @param {{ nome: string, email: string, senha: string }} dados */
  const criarConta = (dados) => identificar(() => api.criar(dados));

  /** Só diz que saiu quando o servidor encerrou a entrada; senão a pessoa largaria o computador ainda dentro. */
  async function sair() {
    if (ler().enviando) return;
    mudar({ enviando: true });
    const r = await api.sair();
    if (r.status !== 200) return mudar({ enviando: false, erro: mensagemDeErro(r.status, r.corpo) });
    navegador.limparHash();
    mudar({ ...SEM_SESSAO, tela: "conta", modoDaConta: "entrar", nomeDaConta: null, vagas: [], erro: null });
  }

  function trocarModo() {
    mudar({ modoDaConta: ler().modoDaConta === "entrar" ? "criar" : "entrar", erro: null });
  }

  return { entrar, criarConta, sair, trocarModo };
}
