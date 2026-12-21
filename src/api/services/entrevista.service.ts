// SERVICE: o "chefe de cozinha". Organiza o trabalho de cada pedido da entrevista:
//   começar → confere o teto do dia e o convite (etapa A) e cria a sessão com a 1a pergunta da vaga;
//   responder → trava a sessão, dá UM passo do laço (o mesmo do terminal), salva, avalia no fim, solta;
//   ver → devolve a pergunta da vez ou o resultado visível.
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
import type { Portaria } from "../../store/convites.ts";
import type { Orcamento } from "../../gasto/orcamento.ts";
import {
  SessaoNaoEncontrada, EntrevistaEncerrada, SessaoOcupada, ServidorCheio, VagaDesconhecida, ServicoIndisponivel,
  ConviteInvalido, ConviteEsgotado, LimiteDoDia,
} from "../models/erros.ts";
import { resultadoVisivel } from "../models/respostas.ts";
import { semRegistro, eventoDeErro } from "../../log/registro.ts";
import type { Registrar } from "../../log/registro.ts";
import type { ComecouDto, PassoDto, SituacaoDto, VagaVisivel } from "../models/respostas.ts";

export interface DepsDoServico {
  store: SessionStore;
  vagas: ReadonlyMap<string, Vaga>;
  call: LlmCall;
  config: InterviewConfig;
  model: string;
  // Etapa A. As duas são OBRIGATÓRIAS, sem padrão: esquecer uma delas abriria a porta sem ninguém notar.
  portaria: Portaria | null; // null = convite não é exigido (só no computador do dono, VC-47)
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
}

export interface ServicoDeEntrevista {
  listarVagas(): VagaVisivel[];
  exigeConvite(): boolean;
  comecar(vagaId: string, convite?: string): Promise<ComecouDto>;
  responder(id: string, resposta: string): Promise<PassoDto>;
  ver(id: string): Promise<SituacaoDto>;
}

export function criarServicoDeEntrevista(deps: DepsDoServico): ServicoDeEntrevista {
  const { store, portaria, orcamento } = deps;
  if (portaria === undefined) throw new Error("falta a portaria (use null para não exigir convite)");
  if (!orcamento) throw new Error("falta o orçamento");
  const aoEncerrar = deps.aoEncerrar ?? (async (s: SessaoEmAndamento) => registroDa(s));
  const registrar = deps.registrar ?? semRegistro;

  // VC-38: o banco caiu → erro com nome (503 no controller); o detalhe fica no `cause`, nunca vai ao candidato.
  // VC-39: antes, uma linha de erro no log (só nome e código), para o dono saber que foi o banco.
  async function semBancoCaido<T>(fazer: () => Promise<T>): Promise<T> {
    try {
      return await fazer();
    } catch (e) {
      if (!(e instanceof BancoIndisponivel)) throw e;
      registrar(eventoDeErro("banco", e));
      throw new ServicoIndisponivel();
    }
  }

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
  async function salvarComInsistencia(id: string, s: SessaoEmAndamento, r: SessaoGravada): Promise<boolean> {
    const inicio = agoraMs();
    for (let tentativa = 0; ; tentativa++) {
      try {
        await store.salvar(id, s, r);
        return true;
      } catch (e) {
        if (!(e instanceof BancoIndisponivel)) throw e;
        if (tentativa >= esperas.length || agoraMs() - inicio >= PRAZO_INSISTIR_MS) {
          registrar(eventoDeErro("banco", e));
          return false;
        }
        await new Promise((ok) => setTimeout(ok, esperas[tentativa]));
      }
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

  // VC-47/48: confere e desconta o convite. Devolve o número dele (undefined = não é exigido).
  async function passarPelaPortaria(convite: string | undefined): Promise<number | undefined> {
    if (portaria === null) return undefined;
    if (convite === undefined || convite.trim() === "") throw new ConviteInvalido();
    const uso = await portaria.usar(convite);
    if (uso.ok) return uso.conviteId;
    throw uso.motivo === "esgotado" ? new ConviteEsgotado() : new ConviteInvalido();
  }

  const servico: ServicoDeEntrevista = {
    exigeConvite: () => portaria !== null,

    // A lista para a tela: só o que o candidato precisa para escolher (VC-26).
    listarVagas() {
      return [...deps.vagas]
        .map(([id, v]) => ({ id, titulo: v.titulo, descricao: v.descricao }))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    },

    // A ordem importa: o convite só é descontado depois de tudo que pode recusar sem ele.
    async comecar(vagaId, convite) {
      const vaga = deps.vagas.get(vagaId); // Map: "__proto__" não acha nada
      if (!vaga) throw new VagaDesconhecida();
      if (!(await orcamento.podeComecar())) throw new LimiteDoDia();
      const conviteId = await passarPelaPortaria(convite);
      try {
        const sessionId = await store.criar(vagaId, comecarSessao(vaga, deps.config, deps.model), conviteId);
        await semAtrapalhar("gasto", () => orcamento.contarEntrevista());
        return { sessionId, pergunta: vaga.openingQuestion };
      } catch (e) {
        // A sessão não nasceu: o uso volta para a pessoa (VC-48).
        if (portaria !== null && conviteId !== undefined) await semAtrapalhar("convite", () => portaria.devolver(conviteId));
        if (e instanceof LotadoError) throw new ServidorCheio();
        throw e;
      }
    },

    async responder(id, resposta) {
      const guardada = await store.ler(id);
      if (!guardada) throw new SessaoNaoEncontrada();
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

    async ver(id) {
      // A trava é olhada ANTES de ler: se o fim estava rodando, a linha lida pode ser a de antes da nota
      // (o banco responde depois), e ela não pode aparecer como resultado final. Como a trava só é
      // solta depois de salvar a nota, quem a viu livre antes de ler já lê a linha nova.
      const avaliandoAntes = await store.ocupada(id);
      const g = await store.ler(id);
      if (!g) throw new SessaoNaoEncontrada();
      if (!acabou(g.sessao)) return { encerrada: false, pergunta: g.sessao.state.current!.question };
      // Acabou mas ainda está ocupada = a avaliação do fim está rodando. Mostrar "sem nota" agora
      // pareceria o resultado definitivo; então diz só "avaliando".
      if (avaliandoAntes || (await store.ocupada(id))) return { encerrada: true, avaliando: true };
      return { encerrada: true, resultado: resultadoVisivel(g.registro) };
    },
  };

  return {
    listarVagas: servico.listarVagas,
    exigeConvite: servico.exigeConvite,
    comecar: (vagaId, convite) => semBancoCaido(() => servico.comecar(vagaId, convite)),
    responder: (id, resposta) => semBancoCaido(() => servico.responder(id, resposta)),
    ver: (id) => semBancoCaido(() => servico.ver(id)),
  };
}
