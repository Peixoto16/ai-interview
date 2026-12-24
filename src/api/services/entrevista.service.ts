// SERVICE: o "chefe de cozinha". Organiza o trabalho de cada pedido da entrevista:
//   começar → confere o teto do dia e a vez da conta (etapa A) e cria a sessão com a 1a pergunta da vaga;
//   responder → trava a sessão, dá UM passo do laço (o mesmo do terminal), salva, avalia no fim, solta;
//   ver → devolve a pergunta da vez ou o resultado visível.
// Responder e ver só valem para a conta que começou a entrevista (VC-55).
//
// Ele NÃO conhece HTTP: não sabe o que é status, corpo JSON ou rota. Quando algo dá errado, lança
// um erro com nome (models/erros.ts) e o controller traduz. E ele também não decide a entrevista:
// quem conta, confere e encerra continua sendo o harness, dentro do passo.

import type { InterviewConfig } from "../../harness/types.ts";
import type { LlmCall } from "../../llm/types.ts";
import type { Vaga } from "../../policy/context.ts";
import { comecarSessao, darPasso, registroDa, acabou } from "../../loop/passo.ts";
import type { SessaoEmAndamento } from "../../loop/passo.ts";
import type { SessaoGravada } from "../../loop/entrevista.ts";
import { LotadoError, BancoIndisponivel } from "../../store/sessoes.ts";
import { JUDGE_PROMPT_VERSION } from "../../judge/context.ts";
import type { SessionStore } from "../../store/sessoes.ts";
import type { SessaoGuardada } from "../../store/sessoes.ts";
import type { Contas } from "../../store/contas.ts";
import { diaDe } from "../../gasto/precos.ts";
import type { Orcamento } from "../../gasto/orcamento.ts";
import {
  SessaoNaoEncontrada, EntrevistaEncerrada, SessaoOcupada, ServidorCheio, VagaDesconhecida,
  LimiteDoDia, LimiteDaConta,
} from "../models/erros.ts";
import { protegerDoBanco } from "./banco.ts";
import { resultadoVisivel } from "../models/respostas.ts";
import { semRegistro, eventoDeErro } from "../../log/registro.ts";
import type { Registrar } from "../../log/registro.ts";
import type { ComecouDto, PassoDto, SituacaoDto, VagaVisivel } from "../models/respostas.ts";

export const ENTREVISTAS_POR_CONTA = 3; // por dia (VC-58); a frase do LimiteDaConta repete o número

export interface DepsDoServico {
  store: SessionStore;
  vagas: ReadonlyMap<string, Vaga>;
  call: LlmCall;
  config: InterviewConfig;
  model: string;
  // Etapa A. As duas são OBRIGATÓRIAS, sem padrão: esquecer uma delas abriria a porta sem ninguém notar.
  contas: Pick<Contas, "usarVez" | "devolverVez">;
  orcamento: Pick<Orcamento, "podeComecar" | "contarEntrevista">;
  timeoutMs?: number;
  // O que fazer quando a entrevista acaba (a avaliação). Padrão: sem nota.
  aoEncerrar?: (s: SessaoEmAndamento, id: string) => Promise<SessaoGravada>;
  // O log (VC-39). Padrão: não registra nada.
  registrar?: Registrar;
  // Pausas entre as tentativas de gravar a nota (VC-38). Padrão: 0,2 s e 1 s (3 tentativas).
  esperasSalvarMs?: readonly number[];
  // Relógio para o prazo de insistir (padrão: performance.now). Os testes trocam para não esperar.
  agoraMs?: () => number;
  // A hora de verdade, para saber que dia é (padrão: Date.now).
  agora?: () => number;
}

export interface ServicoDeEntrevista {
  listarVagas(): VagaVisivel[];
  comecar(vagaId: string, contaId: number): Promise<ComecouDto>;
  responder(id: string, resposta: string, contaId: number): Promise<PassoDto>;
  ver(id: string, contaId: number): Promise<SituacaoDto>;
}

export function criarServicoDeEntrevista(deps: DepsDoServico): ServicoDeEntrevista {
  const { store, contas, orcamento } = deps;
  if (!contas) throw new Error("faltam as contas");
  if (!orcamento) throw new Error("falta o orçamento");
  const aoEncerrar = deps.aoEncerrar ?? (async (s: SessaoEmAndamento) => registroDa(s));
  const registrar = deps.registrar ?? semRegistro;
  const agora = deps.agora ?? Date.now;

  const semBancoCaido = protegerDoBanco(registrar);

  // VC-39: o que aconteceu neste turno, só em categorias e números (nunca a pergunta nem a resposta).
  function registrarTurno(id: string, antes: SessaoEmAndamento, depois: SessaoEmAndamento, ms: number) {
    const planoB = depois.state.fallbackLog.length > antes.state.fallbackLog.length;
    const falhou = depois.falhas.length > antes.falhas.length;
    registrar({
      evento: "turno",
      sessao: id,
      turno: depois.turns.length,
      planoB,
      motivoPlanoB: planoB ? (falhou ? "chamada-falhou" : "saida-recusada") : null,
      followUp: depois.state.verifiedFollowUps > antes.state.verifiedFollowUps,
      ms,
    });
  }

  // VC-39: o fim. O motivo de "sem nota" vai só como TIPO: o texto do avaliador cita a resposta do candidato.
  function registrarFim(id: string, s: SessaoEmAndamento, r: SessaoGravada, ms: number, gravado: boolean) {
    const nota = r.result.finalScore;
    const fb = r.meta.feedback;
    registrar({
      evento: "fim",
      sessao: id,
      motivoFim: s.state.endReason,
      incompleta: s.state.incomplete,
      perguntas: s.turns.length,
      nota,
      semNotaPorque: !gravado ? "banco" : nota !== null ? null : r.meta.avaliacao ? "avaliacao" : "nao-liberada",
      bandeiras: r.result.flags.length,
      feedback: fb?.texto ? "saiu" : fb ? "recusado" : "nao-chamado",
      ms,
      gravado, // false: a nota foi calculada (e paga), mas o banco não aceitou; a sessão ficou sem nota
    });
  }

  // VC-38: gravar o fim é o passo caro de perder (a avaliação já foi paga). Se o banco piscar, insiste;
  // se não voltar, devolve false (quem chama decide). Outro erro (bug) sobe como sempre.
  // Só insiste se a falha foi RÁPIDA (piscada, conexão recusada). Passou de 5 s, o banco está travado
  // (cada tentativa pode esperar o prazo da consulta): desiste, para o fim caber no prazo da tela (120 s).
  const esperas = deps.esperasSalvarMs ?? [200, 1000];
  const agoraMs = deps.agoraMs ?? (() => performance.now());
  const PRAZO_INSISTIR_MS = 5_000;
  // Tenta de novo quando o banco pisca (BancoIndisponivel); desistiu, lança o último erro. Serve para a nota
  // (abaixo) e para devolver a vez do dia (etapa C, 5.7): os dois são coisas que não podem se perder numa piscada.
  async function insistir(fazer: () => Promise<void>): Promise<void> {
    const inicio = agoraMs();
    for (let tentativa = 0; ; tentativa++) {
      try {
        return await fazer();
      } catch (e) {
        if (!(e instanceof BancoIndisponivel) || tentativa >= esperas.length || agoraMs() - inicio >= PRAZO_INSISTIR_MS) throw e;
        await new Promise((ok) => setTimeout(ok, esperas[tentativa]));
      }
    }
  }
  async function salvarComInsistencia(id: string, s: SessaoEmAndamento, r: SessaoGravada): Promise<boolean> {
    try {
      await insistir(() => store.salvar(id, s, r));
      return true;
    } catch (e) {
      if (!(e instanceof BancoIndisponivel)) throw e;
      registrar(eventoDeErro("banco", e));
      return false;
    }
  }

  // Degradação elegante (Cap. 5): a resposta já está salva; se a avaliação explodir, o candidato
  // não recebe erro. Fica gravado "sem nota" COM o motivo (só no servidor), e vai para revisão humana.
  async function avaliarSemQuebrar(s: SessaoEmAndamento, id: string): Promise<SessaoGravada> {
    try {
      return await aoEncerrar(s, id);
    } catch (e) {
      const semNota = registroDa(s);
      const motivo = `avaliação falhou: ${e instanceof Error ? e.message : String(e)}`;
      return { ...semNota, meta: { ...semNota.meta, avaliacao: { promptVersion: JUDGE_PROMPT_VERSION, motivo } } };
    }
  }

  // Etapa A: um acerto de contas que falha (contar, devolver) vira uma linha no log, nunca um erro para o
  // candidato: o que ele pediu já deu certo, ou já tem o erro que importa.
  async function semAtrapalhar(onde: string, fazer: () => Promise<void>): Promise<void> {
    try {
      await fazer();
    } catch (e) {
      registrar(eventoDeErro(onde, e));
    }
  }

  // VC-55: a entrevista de outra conta (ou de antes do login, sem conta) responde igual a uma que não existe:
  // quem recebeu um link não descobre nem que ela existe.
  async function lerDaConta(id: string, contaId: number): Promise<SessaoGuardada> {
    const g = await store.ler(id);
    if (!g || g.contaId !== contaId) throw new SessaoNaoEncontrada();
    return g;
  }

  const servico: ServicoDeEntrevista = {
    // A lista para a tela: só o que o candidato precisa para escolher (VC-26).
    listarVagas() {
      return [...deps.vagas]
        .map(([id, v]) => ({ id, titulo: v.titulo, descricao: v.descricao }))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    },

    // A ordem importa: a vez da conta só é gasta depois de tudo que pode recusar sem ela.
    async comecar(vagaId, contaId) {
      const vaga = deps.vagas.get(vagaId); // Map: "__proto__" não acha nada
      if (!vaga) throw new VagaDesconhecida();
      if (!(await orcamento.podeComecar())) throw new LimiteDoDia();
      const dia = diaDe(agora());
      if (!(await contas.usarVez(contaId, dia, ENTREVISTAS_POR_CONTA))) throw new LimiteDaConta();
      try {
        const sessionId = await store.criar(vagaId, comecarSessao(vaga, deps.config, deps.model), contaId);
        await semAtrapalhar("gasto", () => orcamento.contarEntrevista());
        return { sessionId, pergunta: vaga.openingQuestion };
      } catch (e) {
        // A sessão não nasceu: a vez volta para a pessoa (VC-58).
        await semAtrapalhar("vez-da-conta", () => insistir(() => contas.devolverVez(contaId, dia)));
        if (e instanceof LotadoError) throw new ServidorCheio();
        throw e;
      }
    },

    async responder(id, resposta, contaId) {
      const guardada = await lerDaConta(id, contaId);
      if (acabou(guardada.sessao)) throw new EntrevistaEncerrada();
      if (!(await store.ocupar(id))) throw new SessaoOcupada(); // VC-24: clique duplo
      try {
        const atual = (await store.ler(id))!.sessao; // relê com a trava na mão
        if (acabou(atual)) throw new EntrevistaEncerrada();
        const t0 = performance.now();
        const s = await darPasso(atual, resposta, deps.call, deps.timeoutMs);
        const msTurno = Math.round(performance.now() - t0);
        await store.salvar(id, s, registroDa(s)); // a resposta fica salva antes de qualquer outra coisa
        registrarTurno(id, atual, s, msTurno); // o log só conta o que foi guardado
        if (!acabou(s)) return { pergunta: s.state.current!.question };
        const t1 = performance.now();
        const registro = await avaliarSemQuebrar(s, id); // avaliação (se falhar, fica sem nota)
        const msFim = Math.round(performance.now() - t1);
        // Depois de salvar: o log diz se a nota foi guardada. Se o banco não voltou, a sessão já está
        // guardada como encerrada sem nota (o salvar do turno), e vai para revisão humana: o candidato
        // recebe o fim normal, como quando a avaliação falha (VC-25), em vez de um erro sem saída.
        const gravado = await salvarComInsistencia(id, s, registro);
        registrarFim(id, s, registro, msFim, gravado);
        return { fim: true };
      } finally {
        await store.liberar(id); // a trava é solta mesmo se algo falhar
      }
    },

    async ver(id, contaId) {
      // A trava é olhada ANTES de ler: se o fim estava rodando, a linha lida pode ser a de antes da nota
      // (o banco responde depois), e ela não pode aparecer como resultado final. Como a trava só é
      // solta depois de salvar a nota, quem a viu livre antes de ler já lê a linha nova.
      const avaliandoAntes = await store.ocupada(id);
      const g = await lerDaConta(id, contaId);
      if (!acabou(g.sessao)) return { encerrada: false, pergunta: g.sessao.state.current!.question };
      // Acabou mas ainda está ocupada = a avaliação do fim está rodando. Mostrar "sem nota" agora
      // pareceria o resultado definitivo; então diz só "avaliando".
      if (avaliandoAntes || (await store.ocupada(id))) return { encerrada: true, avaliando: true };
      return { encerrada: true, resultado: resultadoVisivel(g.registro) };
    },
  };

  return {
    listarVagas: servico.listarVagas,
    comecar: (vagaId, contaId) => semBancoCaido(() => servico.comecar(vagaId, contaId)),
    responder: (id, resposta, contaId) => semBancoCaido(() => servico.responder(id, resposta, contaId)),
    ver: (id, contaId) => semBancoCaido(() => servico.ver(id, contaId)),
  };
}
