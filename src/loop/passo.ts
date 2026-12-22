// O PASSO DO LAÇO (Fase 7, VC-21): uma resposta do candidato → uma chamada à IA → o harness decide.
//
// No terminal o laço "espera o teclado". Na internet cada resposta chega num pedido separado,
// então o laço vira UM PASSO por resposta: recebe a sessão até aqui e devolve uma sessão NOVA
// (a antiga não muda). O terminal (runInterview) e o servidor usam este mesmo passo, então os dois
// geram a mesma sessão gravada para as mesmas respostas.
//
// Como antes, este arquivo NÃO decide nada da entrevista: quem conta, confere e encerra é o
// harness (applyTurn). Aqui ficam só os freios: uma chamada por resposta (VC-16), prazo com
// cancelamento e falha virando plano B gravado (VC-14, VC-17).

import { FalhaDaIA } from "../llm/types.ts";
import { comPrazo } from "../llm/envelope.ts";
import type { LlmCall } from "../llm/types.ts";
import type { InterviewConfig, InterviewState } from "../harness/types.ts";
import type { RecordedTurn } from "../harness/session.ts";
import { validateConfig } from "../harness/config.ts";
import { startInterview, applyTurn } from "../harness/turn.ts";
import { summarize } from "../harness/session.ts";
import { buildInterviewerRequest, PROMPT_VERSION } from "../policy/context.ts";
import type { Vaga } from "../policy/context.ts";
import type { FalhaGravada, SessaoGravada } from "./entrevista.ts";

// A pasta da entrevista entre um passo e outro: tudo que é preciso para dar o próximo passo.
export interface SessaoEmAndamento {
  readonly vaga: Vaga;
  readonly config: InterviewConfig;
  readonly model: string; // o modelo pedido
  readonly state: InterviewState;
  readonly turns: readonly RecordedTurn[];
  readonly falhas: readonly FalhaGravada[];
  readonly modeloQueRespondeu?: string;
}

export function comecarSessao(vaga: Vaga, config: InterviewConfig, model: string): SessaoEmAndamento {
  validateConfig(config);
  return { vaga, config, model, state: startInterview(vaga), turns: [], falhas: [] };
}

// Freio duro: além do que o harness decide, nunca passa do teto de perguntas.
export function acabou(s: SessaoEmAndamento): boolean {
  return s.state.done || !s.state.current || s.turns.length >= s.config.maxQuestions;
}

export async function darPasso(
  s: SessaoEmAndamento,
  answer: string,
  call: LlmCall,
  timeoutMs = 45_000,
): Promise<SessaoEmAndamento> {
  if (acabou(s) || !s.state.current) throw new Error("entrevista encerrada: não aceita mais respostas");
  const pergunta = s.state.current.question;

  // A IA vê a conversa INCLUINDO a resposta que acabou de chegar, e propõe a próxima.
  const conversa = [
    ...s.state.turns.map((t) => ({ pergunta: t.question, resposta: t.answer })),
    { pergunta, resposta: answer },
  ];
  let proposal: unknown = null;
  let modeloQueRespondeu = s.modeloQueRespondeu;
  let falha: FalhaGravada | undefined;
  const desligar = new AbortController();
  try {
    const pedido = { ...buildInterviewerRequest(s.vaga, conversa), signal: desligar.signal };
    const resposta = await comPrazo(call(pedido), timeoutMs, desligar);
    proposal = resposta.saida;
    modeloQueRespondeu = resposta.modelo;
  } catch (e) {
    falha = { turno: s.turns.length + 1, motivo: e instanceof Error ? e.message : String(e) };
    if (e instanceof FalhaDaIA) falha.bruto = e.bruto;
    // proposal fica null → o harness não aceita → pergunta de reserva (plano B)
  }

  return {
    ...s,
    state: applyTurn(s.state, proposal, answer, s.config),
    turns: [...s.turns, { proposal, answer }],
    falhas: falha ? [...s.falhas, falha] : s.falhas,
    ...(modeloQueRespondeu === undefined ? {} : { modeloQueRespondeu }),
  };
}

// A sessão no formato gravado (o mesmo de sempre: o replay e o avaliador leem isto).
export function registroDa(s: SessaoEmAndamento): SessaoGravada {
  return {
    job: {
      openingQuestion: s.vaga.openingQuestion,
      fallbackQuestion: s.vaga.fallbackQuestion,
      ...(s.vaga.switchQuestions ? { switchQuestions: [...s.vaga.switchQuestions] } : {}), // VC-59: o replay refaz as trocas
    },
    config: s.config,
    turns: [...s.turns],
    dimensionScores: null, // a nota chega no fim (o avaliador)
    result: summarize(s.state, null, s.config),
    meta: {
      model: s.modeloQueRespondeu ?? s.model,
      modeloPedido: s.model,
      promptVersion: PROMPT_VERSION,
      falhas: [...s.falhas],
    },
  };
}
