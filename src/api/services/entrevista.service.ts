// SERVICE: o "chefe de cozinha". Organiza o trabalho de cada pedido da entrevista:
//   começar → cria a sessão no store com a 1a pergunta da vaga;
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
import { LotadoError } from "../../store/sessoes.ts";
import { JUDGE_PROMPT_VERSION } from "../../judge/context.ts";
import type { SessionStore } from "../../store/sessoes.ts";
import { SessaoNaoEncontrada, EntrevistaEncerrada, SessaoOcupada, ServidorCheio, VagaDesconhecida } from "../models/erros.ts";
import { resultadoVisivel } from "../models/respostas.ts";
import type { ComecouDto, PassoDto, SituacaoDto, VagaVisivel } from "../models/respostas.ts";

export interface DepsDoServico {
  store: SessionStore;
  vagas: ReadonlyMap<string, Vaga>;
  call: LlmCall;
  config: InterviewConfig;
  model: string;
  timeoutMs?: number;
  // O que fazer quando a entrevista acaba (a avaliação). Padrão: sem nota.
  aoEncerrar?: (s: SessaoEmAndamento, id: string) => Promise<SessaoGravada>;
}

export interface ServicoDeEntrevista {
  listarVagas(): VagaVisivel[];
  comecar(vagaId: string): ComecouDto;
  responder(id: string, resposta: string): Promise<PassoDto>;
  ver(id: string): SituacaoDto;
}

export function criarServicoDeEntrevista(deps: DepsDoServico): ServicoDeEntrevista {
  const { store } = deps;
  const aoEncerrar = deps.aoEncerrar ?? (async (s: SessaoEmAndamento) => registroDa(s));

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

  return {
    // A lista para a tela: só o que o candidato precisa para escolher (VC-26).
    listarVagas() {
      return [...deps.vagas]
        .map(([id, v]) => ({ id, titulo: v.titulo, descricao: v.descricao }))
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    },

    comecar(vagaId) {
      const vaga = deps.vagas.get(vagaId); // Map: "__proto__" não acha nada
      if (!vaga) throw new VagaDesconhecida();
      try {
        const sessionId = store.criar(vagaId, comecarSessao(vaga, deps.config, deps.model));
        return { sessionId, pergunta: vaga.openingQuestion };
      } catch (e) {
        if (e instanceof LotadoError) throw new ServidorCheio();
        throw e;
      }
    },

    async responder(id, resposta) {
      const guardada = store.ler(id);
      if (!guardada) throw new SessaoNaoEncontrada();
      if (acabou(guardada.sessao)) throw new EntrevistaEncerrada();
      if (!store.ocupar(id)) throw new SessaoOcupada(); // VC-24: clique duplo
      try {
        const atual = store.ler(id)!.sessao; // relê com a trava na mão
        if (acabou(atual)) throw new EntrevistaEncerrada();
        const s = await darPasso(atual, resposta, deps.call, deps.timeoutMs);
        store.salvar(id, s, registroDa(s)); // a resposta fica salva antes de qualquer outra coisa
        if (!acabou(s)) return { pergunta: s.state.current!.question };
        store.salvar(id, s, await avaliarSemQuebrar(s, id)); // avaliação (se falhar, fica sem nota)
        return { fim: true };
      } finally {
        store.liberar(id); // a trava é solta mesmo se algo falhar
      }
    },

    ver(id) {
      const g = store.ler(id);
      if (!g) throw new SessaoNaoEncontrada();
      if (!acabou(g.sessao)) return { encerrada: false, pergunta: g.sessao.state.current!.question };
      // Acabou mas ainda está ocupada = a avaliação do fim está rodando. Mostrar "sem nota" agora
      // pareceria o resultado definitivo; então diz só "avaliando".
      if (store.ocupada(id)) return { encerrada: true, avaliando: true };
      return { encerrada: true, resultado: resultadoVisivel(g.registro) };
    },
  };
}
