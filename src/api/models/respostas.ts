// MODEL: o formato do que SAI (os "DTOs" de saída). É aqui que se decide o que o candidato
// pode ver (VC-25): no fim, só a nota final, a nota por área, se vai para revisão humana e o
// feedback VERIFICADO do orientador (VC-35: só os 4 campos de cada área, nada do registro interno).
// Nada de saída bruta da IA, contadores, provas ou detalhe das bandeiras.

import { DIMENSIONS } from "../../harness/types.ts";
import type { Dimension } from "../../harness/types.ts";
import type { SessaoGravada } from "../../loop/entrevista.ts";

export interface ComecouDto {
  sessionId: string;
  pergunta: string;
}

export type PassoDto = { pergunta: string } | { fim: true };

export interface ResultadoVisivel {
  finalScore: number | null;
  notas: Record<Dimension, number> | null;
  revisaoHumana: boolean; // bandeira, entrevista incompleta ou sem nota
  feedback: FeedbackVisivel[] | null; // VC-35: só o que passou no verificador; senão null
}

export interface FeedbackVisivel {
  area: Dimension;
  bom: string;
  melhorar: string;
  citacao: string;
  dica: string;
}

// O que a tela vê de cada vaga na lista (VC-26): sem as perguntas da vaga.
export interface VagaVisivel {
  id: string;
  titulo: string;
  descricao: string;
}

export type SituacaoDto =
  | { encerrada: false; pergunta: string }
  | { encerrada: true; avaliando: true } // a última resposta chegou e a nota está sendo calculada
  | { encerrada: true; resultado: ResultadoVisivel };

export function resultadoVisivel(r: SessaoGravada): ResultadoVisivel {
  const finalScore = r.result.finalScore;
  let notas: Record<Dimension, number> | null = null;
  if (finalScore !== null && Array.isArray(r.dimensionScores)) {
    const porArea = new Map((r.dimensionScores as { dimension: Dimension; score: number }[]).map((n) => [n.dimension, n.score]));
    // Faltou alguma das 4 áreas? Não mostra um quadro pela metade (o JSON apagaria a área calado).
    if (DIMENSIONS.every((d) => typeof porArea.get(d) === "number")) {
      notas = Object.fromEntries(DIMENSIONS.map((d) => [d, porArea.get(d)])) as Record<Dimension, number>;
    }
  }
  const revisaoHumana = r.result.flags.length > 0 || r.result.incomplete || finalScore === null || notas === null;
  // Feedback: só com nota, sem bandeira (segundo cadeado: o orientador já não roda com bandeira) e só o texto verificado. Monta objetos NOVOS só com os 4 campos (lista
  // fixa): motivo, bruto, modelo e versão do orientador nunca saem daqui.
  const texto = r.meta.feedback?.texto;
  const feedback =
    finalScore !== null && r.result.flags.length === 0 && texto
      ? DIMENSIONS.map((d) => ({ area: d, bom: texto[d].bom, melhorar: texto[d].melhorar, citacao: texto[d].citacao, dica: texto[d].dica }))
      : null;
  return { finalScore, notas, revisaoHumana, feedback };
}
