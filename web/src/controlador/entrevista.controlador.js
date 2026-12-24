// CONTROLADOR · entrevista: orquestra a tela (clique → api → domínio confere → loja muda).
// Não decide NADA da entrevista (VC-30): mostra a pergunta que o servidor mandou e só vai para o
// fim quando o servidor diz `fim`. Não toca em DOM nem no navegador: recebe tudo por parâmetro.

import { lerSessaoDoHash, hashDaSessao, lerVagas, lerComecou, lerPasso, lerSituacao } from "../dominio/sessao.js";
import { podeEnviar } from "../dominio/resposta.js";
import { lerConta } from "../dominio/conta.js";
import { resultadoNaTela } from "../dominio/resultado.js";
import { mensagemDeErro, MENSAGEM_RESPOSTA_ESTRANHA } from "../dominio/erros.js";
import { temaInicial, outroTema } from "../dominio/tema.js";
import { proximaConsulta } from "../dominio/consulta.js";

export const MENSAGEM_DEMORANDO = "A nota está demorando. Volte mais tarde pelo mesmo link.";
export const MENSAGEM_ENTRE_DE_NOVO = "Sua entrada venceu. Entre de novo para continuar de onde parou.";
export const MENSAGEM_JA_CHEGOU = "Sua resposta anterior chegou. Esta é a próxima pergunta.";

/** @typedef {import("../estado/loja.js").Estado} Estado */
/** @typedef {{ status: number, corpo: unknown }} RespostaDoServidor */
/**
 * @typedef {{
 *   quemE(): Promise<RespostaDoServidor>,
 *   listarVagas(): Promise<RespostaDoServidor>,
 *   comecar(vagaId: string): Promise<RespostaDoServidor>,
 *   responder(sessionId: string, resposta: string): Promise<RespostaDoServidor>,
 *   ver(sessionId: string): Promise<RespostaDoServidor>,
 * }} ApiDaEntrevista
 */
/**
 * O que o controlador precisa do navegador (o main.jsx entrega o de verdade; o teste, um falso).
 * @typedef {{
 *   gravarHash(h: string): void,
 *   limparHash(): void,
 *   salvarTema(t: "claro" | "escuro"): void,
 *   agendar(ms: number, fn: () => void): void,
 * }} Navegador
 */

/** Tudo o que pertence a uma sessão, zerado. */
export const SEM_SESSAO = { sessionId: null, vagaTitulo: null, pergunta: null, rascunho: "", resultado: null, consultas: 0, enviando: false };

/**
 * @param {{
 *   api: ApiDaEntrevista,
 *   loja: { ler(): Estado, mudar(p: Partial<Estado>): void },
 *   navegador: Navegador,
 * }} deps
 */
export function criarControlador({ api, loja, navegador }) {
  const { ler, mudar } = loja;

  /**
   * O servidor disse 401: a pessoa precisa entrar. O texto digitado e a sessão ficam, para voltar ao
   * mesmo lugar (VC-53). Só avisa que "venceu" se ela já estava dentro.
   */
  function pedirEntrada() {
    const erro = ler().nomeDaConta === null ? null : MENSAGEM_ENTRE_DE_NOVO;
    mudar({ tela: "conta", modoDaConta: "entrar", nomeDaConta: null, enviando: false, erro });
  }

  /** A pessoa entrou: abre a entrevista do endereço, se houver, ou a lista de vagas. */
  async function continuar() {
    return ler().sessionId ? ver() : carregarVagas();
  }

  async function carregarVagas() {
    const dentroAntes = ler().nomeDaConta !== null;
    const r = await api.listarVagas();
    if (dentroAntes && ler().nomeDaConta === null) return; // saiu enquanto a lista vinha: não reabre a lista (5.3)
    if (r.status !== 200) return mudar({ tela: "vagas", erro: mensagemDeErro(r.status, r.corpo) });
    try {
      mudar({ tela: "vagas", vagas: lerVagas(r.corpo) }); // mantém um aviso que já estava (ex.: sessão vencida)
    } catch {
      mudar({ tela: "vagas", erro: MENSAGEM_RESPOSTA_ESTRANHA });
    }
  }

  /** @param {string} vagaId */
  async function comecar(vagaId) {
    if (ler().enviando) return;
    mudar({ enviando: true });
    const r = await api.comecar(vagaId);
    if (r.status === 401) return pedirEntrada();
    if (r.status !== 201) return mudar({ enviando: false, erro: mensagemDeErro(r.status, r.corpo) });
    let comecou;
    try {
      comecou = lerComecou(r.corpo);
    } catch {
      return mudar({ enviando: false, erro: MENSAGEM_RESPOSTA_ESTRANHA });
    }
    navegador.gravarHash(hashDaSessao(comecou.sessionId));
    const vaga = ler().vagas.find((v) => v.id === vagaId);
    mudar({
      ...SEM_SESSAO,
      tela: "entrevista",
      sessionId: comecou.sessionId,
      vagaTitulo: vaga ? vaga.titulo : null,
      pergunta: comecou.pergunta,
      erro: null,
    });
  }

  /** @param {string} texto */
  function editar(texto) {
    mudar({ rascunho: texto });
  }

  async function enviar() {
    const { sessionId, rascunho, enviando } = ler();
    if (!sessionId || !podeEnviar(rascunho, enviando)) return;
    mudar({ enviando: true });
    const r = await api.responder(sessionId, rascunho);
    if (r.status === 401) return pedirEntrada();
    if (r.status !== 200) return conferirDepoisDaFalha(sessionId, mensagemDeErro(r.status, r.corpo));
    let passo;
    try {
      passo = lerPasso(r.corpo);
    } catch {
      return conferirDepoisDaFalha(sessionId, MENSAGEM_RESPOSTA_ESTRANHA);
    }
    if (passo.tipo === "pergunta") return mudar({ pergunta: passo.pergunta, rascunho: "", enviando: false, erro: null });
    mudar({ tela: "avaliando", rascunho: "", enviando: false, erro: null, consultas: 0 });
    await ver();
  }

  async function ver() {
    const { sessionId } = ler();
    if (!sessionId) return carregarVagas();
    const r = await api.ver(sessionId);
    if (r.status === 401) return pedirEntrada();
    if (r.status === 404) return sessaoVencida(r.corpo);
    if (r.status !== 200) return falhaAoVer(mensagemDeErro(r.status, r.corpo));

    let situacao;
    try {
      situacao = lerSituacao(r.corpo);
    } catch {
      return falhaAoVer(MENSAGEM_RESPOSTA_ESTRANHA);
    }
    if (situacao.tipo === "pergunta") {
      // O texto na caixa era de outra pergunta: a resposta tinha chegado antes de a entrada vencer.
      const { pergunta, rascunho } = ler();
      const jaChegou = pergunta !== null && pergunta !== situacao.pergunta && rascunho !== "";
      return mudar({ tela: "entrevista", pergunta: situacao.pergunta, ...(jaChegou ? { rascunho: "", erro: MENSAGEM_JA_CHEGOU } : { erro: null }) });
    }
    return irParaOFim(sessionId, situacao);
  }

  /**
   * O envio falhou (rede, prazo, 409, 5xx, resposta estranha). A falha NÃO prova que o servidor
   * não recebeu: ele pode ter gravado a resposta e seguido. Então, antes de deixar reenviar, a tela
   * pergunta ao servidor onde a entrevista está. Assim o mesmo texto nunca vai para outra pergunta.
   * @param {string} sessionId
   * @param {string} erro
   */
  async function conferirDepoisDaFalha(sessionId, erro) {
    const anterior = ler().pergunta;
    const r = await api.ver(sessionId);
    if (r.status === 401) return pedirEntrada();
    if (r.status === 404) return sessaoVencida(r.corpo);

    let situacao = null;
    if (r.status === 200) {
      try {
        situacao = lerSituacao(r.corpo);
      } catch {
        situacao = null;
      }
    }
    // Não deu para conferir, ou a pergunta é a mesma: a resposta não chegou. O texto fica.
    if (!situacao || (situacao.tipo === "pergunta" && situacao.pergunta === anterior)) return mudar({ enviando: false, erro });
    // A resposta chegou e o servidor já fez a próxima pergunta: o texto já foi gravado, sai da caixa.
    if (situacao.tipo === "pergunta") return mudar({ enviando: false, pergunta: situacao.pergunta, rascunho: "", erro: MENSAGEM_JA_CHEGOU });
    // A resposta chegou e a entrevista acabou.
    mudar({ enviando: false, rascunho: "", erro: null, consultas: 0 });
    return irParaOFim(sessionId, situacao);
  }

  /**
   * @param {string} sessionId
   * @param {{ tipo: "avaliando" } | { tipo: "resultado", resultado: unknown }} situacao
   */
  function irParaOFim(sessionId, situacao) {
    if (situacao.tipo === "avaliando") return agendarConsulta(sessionId);
    try {
      mudar({ tela: "resultado", resultado: resultadoNaTela(situacao.resultado), erro: null });
    } catch {
      falhaAoVer(MENSAGEM_RESPOSTA_ESTRANHA);
    }
  }

  /** A sessão venceu ou o servidor reiniciou: limpa o endereço e volta para a lista, com o aviso. @param {unknown} corpo */
  async function sessaoVencida(corpo) {
    navegador.limparHash();
    mudar({ ...SEM_SESSAO, erro: mensagemDeErro(404, corpo) });
    return carregarVagas();
  }

  /** Enquanto a nota é calculada: pergunta de novo, com teto (dominio/consulta.js). @param {string} id */
  function agendarConsulta(id) {
    const { consultas } = ler();
    const espera = proximaConsulta(consultas);
    if (espera === null) return mudar({ tela: "avaliando", erro: MENSAGEM_DEMORANDO });
    mudar({ tela: "avaliando", consultas: consultas + 1 });
    navegador.agendar(espera, () => {
      const agora = ler();
      if (agora.sessionId === id && agora.tela === "avaliando") void ver(); // a pessoa pode ter saído
    });
  }

  /**
   * Falha ao abrir a sessão: mostra o aviso. Se ainda estava carregando ou acabou de entrar, vai para a
   * lista, que tem o botão de voltar para a entrevista (a sessão e o texto ficam).
   * @param {string} erro
   */
  function falhaAoVer(erro) {
    if (ler().tela === "carregando" || ler().tela === "conta") {
      mudar({ erro });
      return carregarVagas();
    }
    mudar({ erro });
  }

  async function novaEntrevista() {
    navegador.limparHash();
    mudar({ ...SEM_SESSAO, erro: null });
    await carregarVagas();
  }

  function trocarTema() {
    const tema = outroTema(ler().tema);
    navegador.salvarTema(tema);
    mudar({ tema });
  }

  /**
   * @param {string} hash
   * @param {string | null} temaSalvo
   * @param {boolean} sistemaEscuro
   */
  async function iniciar(hash, temaSalvo, sistemaEscuro) {
    mudar({ tema: temaInicial(temaSalvo, sistemaEscuro) });
    mudar({ sessionId: lerSessaoDoHash(hash) });
    await tentarDeNovo();
  }

  /**
   * Pergunta ao servidor quem está dentro. Só o 401 manda para o login: sem rede ou servidor fora, a pessoa
   * pode muito bem estar dentro, então fica no "carregando" com o aviso e o botão de tentar de novo.
   */
  async function tentarDeNovo() {
    mudar({ tela: "carregando", erro: null });
    const r = await api.quemE();
    if (r.status === 401) return pedirEntrada();
    if (r.status !== 200) return mudar({ erro: mensagemDeErro(r.status, r.corpo) });
    try {
      mudar({ nomeDaConta: lerConta(r.corpo).nome });
    } catch {
      return mudar({ erro: MENSAGEM_RESPOSTA_ESTRANHA });
    }
    await continuar();
  }

  return { iniciar, continuar, carregarVagas, comecar, editar, enviar, ver, novaEntrevista, trocarTema, tentarDeNovo };
}
