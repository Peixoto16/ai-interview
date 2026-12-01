// A AVALIAÇÃO DO FIM (VC-19/VC-20), numa função só: usada pelo terminal E pelo servidor.
// Só chama a IA avaliadora se a calibração gravada liberar este modelo, esta versão e este gabarito.
// Sem calibração (ou arquivo ilegível): a sessão fica sem nota, com o motivo. Nunca uma nota inventada.

import { readFileSync, existsSync } from "node:fs";
import type { LlmCall } from "../llm/types.ts";
import type { GoldenItem } from "../evals/agreement.ts";
import { avaliar } from "../judge/avaliador.ts";
import type { ResultadoAvaliacao } from "../judge/avaliador.ts";
import { podeDarNota, exigirMesmoModelo, impressaoDoGabarito, arquivoDaCalibracao } from "../judge/calibracao.ts";
import { JUDGE_PROMPT_VERSION } from "../judge/context.ts";
import { anexarAvaliacao, anexarFeedback } from "./entrevista.ts";
import { gerarFeedback } from "../orientador/feedback.ts";
import type { ResultadoFeedback } from "../orientador/feedback.ts";
import { COACH_PROMPT_VERSION } from "../orientador/context.ts";
import type { SessaoGravada } from "./entrevista.ts";
import { registroDa } from "./passo.ts";
import type { SessaoEmAndamento } from "./passo.ts";

export interface ArquivosDaNota {
  calibracao: unknown; // undefined = não existe
  gabarito: unknown; // { itens: GoldenItem[] }
}

export interface ResultadoDoFim {
  registro: SessaoGravada;
  liberada: boolean;
  motivo?: string; // por que não liberou
  av?: ResultadoAvaliacao; // a avaliação (quando liberou)
  fb?: ResultadoFeedback; // o feedback do orientador (só com nota e sem bandeira, VC-35)
}

// Lê do disco a calibração deste modelo e o gabarito (lança se o arquivo estiver quebrado).
export function lerDoDisco(modelo: string): ArquivosDaNota {
  const arq = arquivoDaCalibracao(modelo, JUDGE_PROMPT_VERSION);
  return {
    calibracao: existsSync(arq) ? JSON.parse(readFileSync(arq, "utf8")) : undefined,
    gabarito: JSON.parse(readFileSync("evals/golden-set.json", "utf8")),
  };
}

export async function avaliarSeLiberado(
  s: SessaoEmAndamento,
  id: string,
  d: { call: LlmCall; ler: () => ArquivosDaNota },
): Promise<ResultadoDoFim> {
  const semNota = registroDa(s);
  let liberada: ReturnType<typeof podeDarNota>;
  try {
    const { calibracao, gabarito } = d.ler();
    liberada = podeDarNota(calibracao, {
      modelo: s.model,
      promptVersion: JUDGE_PROMPT_VERSION,
      gabarito: impressaoDoGabarito((gabarito as { itens: GoldenItem[] }).itens),
    });
  } catch (e) {
    // Arquivo quebrado não derruba o fim da entrevista: só não libera a nota.
    liberada = { ok: false, motivo: `não deu para ler a calibração ou o gabarito: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!liberada.ok) return { registro: semNota, liberada: false, motivo: liberada.motivo };

  const transcricao = s.state.turns.map((t) => ({ pergunta: t.question, resposta: t.answer }));
  // Quem respondeu tem que ser um modelo medido na calibração (o nome pedido é um apelido).
  const av = exigirMesmoModelo(await avaliar({ id, vaga: s.vaga.titulo, transcricao }, d.call), liberada.modelos);
  const registro = anexarAvaliacao(semNota, s.state, s.config, av, JUDGE_PROMPT_VERSION);

  // A 3a etapa (Fase 10, VC-35): o orientador explica a nota ao candidato. Só roda com nota E sem
  // nenhuma bandeira de injeção (quem tentou trapacear não recebe dicas). Nunca lança: falha vira
  // "sem feedback + motivo", e a nota continua.
  if (!av.ok || registro.result.finalScore === null || registro.result.flags.length > 0) return { registro, liberada: true, av };
  const fb = await gerarFeedback({ vaga: s.vaga.titulo, transcricao, notas: av.scores }, d.call);
  return { registro: anexarFeedback(registro, fb, COACH_PROMPT_VERSION), liberada: true, av, fb };
}
