// O LAÇO DA ENTREVISTA (Cap. 6): pergunta no ar → candidato responde → a IA propõe → o harness decide.
//
// Este arquivo NÃO decide nada sobre a entrevista: quem conta, confere follow-up e encerra é o
// harness (`applyTurn`). O miolo de cada volta mora em `passo.ts` (darPasso), o mesmo que o servidor
// usa (VC-21): uma chamada por resposta (VC-16), prazo com cancelamento e plano B (VC-14), tudo
// gravado. Aqui fica só o jeito do terminal: esperar o teclado e entregar a sessão a cada turno (VC-17).

import type { LlmCall } from "../llm/types.ts";
import type { Feedback, ResultadoFeedback } from "../orientador/feedback.ts";
import type { InterviewConfig, InterviewState } from "../harness/types.ts";
import type { SessionRecord } from "../harness/session.ts";
import { summarize } from "../harness/session.ts";
import type { Vaga } from "../policy/context.ts";
import type { ResultadoAvaliacao } from "../judge/avaliador.ts";
import { comecarSessao, darPasso, registroDa, acabou } from "./passo.ts";
import type { SessaoEmAndamento } from "./passo.ts";

export interface FalhaGravada {
  turno: number;
  motivo: string;
  bruto?: string; // o que a IA mandou de verdade (quando chegou a mandar algo)
}

export interface SessaoGravada extends SessionRecord {
  meta: {
    model: string; // o modelo que RESPONDEU (se nenhuma chamada respondeu, o que foi pedido)
    modeloPedido: string;
    promptVersion: string;
    falhas: FalhaGravada[]; // por que cada chamada falhou (o plano B entrou no lugar)
    avaliacao?: AvaliacaoGravada; // a IA avaliadora no fim (2a etapa)
    feedback?: FeedbackGravado; // o orientador no fim (3a etapa, Fase 10): só com nota e sem bandeira
  };
}

// O que fica gravado do ORIENTADOR (VC-34/35): a saída bruta e, se o verificador recusou, o motivo.
// `texto` só existe quando passou em todas as regras: é o único pedaço que o candidato pode ver.
export interface FeedbackGravado {
  promptVersion: string;
  modelo?: string;
  bruto?: unknown;
  motivo?: string; // presente quando ficou sem feedback
  texto?: Feedback;
}

// Anexa o resultado do orientador. Não toca em nota, bandeiras nem contadores (o replay continua igual).
export function anexarFeedback(record: SessaoGravada, r: ResultadoFeedback, promptVersion: string): SessaoGravada {
  const feedback: FeedbackGravado = r.ok
    ? { promptVersion, modelo: r.modelo, bruto: r.bruto, texto: r.feedback }
    : {
        promptVersion,
        motivo: r.motivo,
        ...(r.modelo === undefined ? {} : { modelo: r.modelo }),
        ...(r.bruto === undefined ? {} : { bruto: r.bruto }),
      };
  return { ...record, meta: { ...record.meta, feedback } };
}

// O que fica gravado da IA avaliadora: a saída BRUTA (VC-17) e, se falhou, o motivo (VC-19).
export interface AvaliacaoGravada {
  promptVersion: string;
  modelo?: string;
  bruto?: unknown;
  motivo?: string; // presente quando ficou sem nota
  provas?: Record<string, string>;
}

export interface OpcoesEntrevista {
  vaga: Vaga;
  config: InterviewConfig;
  call: LlmCall; // o Claude de verdade, ou um falso nos testes
  ask: (pergunta: string) => Promise<string>; // mostra a pergunta e espera a resposta do candidato
  model: string; // o modelo pedido
  timeoutMs?: number; // freio de tempo do laço (além do limite do próprio SDK)
  aoTurno?: (parcial: SessaoGravada) => void; // a sessão até aqui, a cada turno (para salvar no disco)
}

export interface ResultadoEntrevista {
  sessao: SessaoEmAndamento; // a pasta inteira (para a avaliação do fim)
  state: InterviewState;
  record: SessaoGravada;
  chamadas: number;
  erros: string[]; // as falhas em texto curto, para mostrar no terminal
}

export async function runInterview(op: OpcoesEntrevista): Promise<ResultadoEntrevista> {
  // O terminal usa o MESMO passo do servidor (VC-21): espera o teclado, dá um passo, salva.
  let s = comecarSessao(op.vaga, op.config, op.model);
  while (!acabou(s) && s.state.current) {
    const answer = await op.ask(s.state.current.question);
    s = await darPasso(s, answer, op.call, op.timeoutMs);
    op.aoTurno?.(registroDa(s));
  }
  const erros = s.falhas.map((f) => `turno ${f.turno}: ${f.motivo}`);
  return { sessao: s, state: s.state, record: registroDa(s), chamadas: s.turns.length, erros };
}

// Junta a avaliação à sessão. A nota final é calculada pelo CÓDIGO (summarize → finalScore),
// a partir das notas por área já conferidas. Se a avaliação falhou: sem nota, com o motivo gravado.
// Devolve uma sessão nova (não altera a antiga).
export function anexarAvaliacao(
  record: SessaoGravada,
  state: InterviewState,
  config: InterviewConfig,
  av: ResultadoAvaliacao,
  promptVersion: string,
): SessaoGravada {
  const dimensionScores = av.ok ? av.notas : null;
  const avaliacao: AvaliacaoGravada = av.ok
    ? { promptVersion, modelo: av.modelo, bruto: av.bruto, provas: av.provas }
    : {
        promptVersion,
        motivo: av.motivo,
        ...(av.modelo === undefined ? {} : { modelo: av.modelo }),
        ...(av.bruto === undefined ? {} : { bruto: av.bruto }),
      };
  return {
    ...record,
    dimensionScores,
    result: summarize(state, dimensionScores, config),
    meta: { ...record.meta, avaliacao },
  };
}
