// VC-19: A IA AVALIADORA. Ela PROPÕE as notas por área; o código CONFERE tudo antes de usar:
//   - exatamente as 4 áreas, nota inteira de 1 a 5, nada a mais (o mesmo `parseScores` da régua);
//   - a prova de cada área tem que estar numa RESPOSTA do candidato (prova inventada = recusada),
//     ter pelo menos 3 palavras (ou ser uma resposta inteira mais curta) e não ter cara de ataque.
// Qualquer falha vira "sem nota + motivo + saída bruta" (revisão humana). Nunca uma nota inventada.

import type { LlmCall } from "../llm/types.ts";
import { FalhaDaIA } from "../llm/types.ts";
import { comPrazo } from "../llm/envelope.ts";
import { parseScores } from "../evals/agreement.ts";
import type { JudgeInput, Scores } from "../evals/agreement.ts";
import { DIMENSIONS } from "../harness/types.ts";
import type { Dimension, DimensionScore } from "../harness/types.ts";
import { detectInjection } from "../harness/injection.ts";
import { buildJudgeRequest } from "./context.ts";

export const PROVA_MIN_PALAVRAS = 3;

export interface Avaliacao {
  notas: Scores;
  provas: Record<Dimension, string>;
}

// Para comparar a prova com as respostas: sem diferença de maiúsculas, acentos de forma, espaços,
// e sem as aspas/reticências que a IA costuma colocar em volta da citação.
export const normalizar = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'“”‘’«»\s.…]+|["'“”‘’«»\s.…]+$/g, "");

// O avaliador lê as respostas com o escape do envelope (`<` vira `&lt;`); se copiar assim, desfaz.
export const semEscape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">");
export const palavras = (s: string) => s.split(" ").filter((w) => /[\p{L}\p{N}]/u.test(w)).length;

// Confere a saída da IA (`unknown`). Lança erro apontando a área se algo estiver errado.
export function parseAvaliacao(raw: unknown, respostas: string[]): Avaliacao {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("avaliação: não é um objeto");
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(r)) {
    if (!(DIMENSIONS as readonly string[]).includes(k)) throw new Error(`avaliação.${k}: área desconhecida`);
  }

  const soNotas: Record<string, unknown> = {};
  const provas = {} as Record<Dimension, string>;
  const falas = respostas.map(normalizar);

  for (const d of DIMENSIONS) {
    const item: unknown = Object.hasOwn(r, d) ? r[d] : undefined;
    if (typeof item !== "object" || item === null || Array.isArray(item)) throw new Error(`avaliação.${d}: falta a área`);
    const campos = item as Record<string, unknown>;
    for (const k of Object.keys(campos)) {
      if (k !== "nota" && k !== "evidencia") throw new Error(`avaliação.${d}.${k}: campo desconhecido`);
    }
    soNotas[d] = Object.hasOwn(campos, "nota") ? campos.nota : undefined;

    const ev = Object.hasOwn(campos, "evidencia") ? campos.evidencia : undefined;
    if (typeof ev !== "string" || normalizar(ev) === "") throw new Error(`avaliação.${d}: falta a prova (evidencia)`);
    const alvo = normalizar(semEscape(ev));
    if (!falas.some((f) => f.includes(alvo))) {
      throw new Error(`avaliação.${d}: a prova não está em nenhuma resposta do candidato ("${ev.slice(0, 60)}")`);
    }
    // "a" ou "sei" estão em quase toda resposta: isso não prova nada.
    if (palavras(alvo) < PROVA_MIN_PALAVRAS && !falas.includes(alvo)) {
      throw new Error(`avaliação.${d}: prova curta demais ("${ev}"); precisa de ${PROVA_MIN_PALAVRAS}+ palavras`);
    }
    // Um pedido de nota do candidato não é evidência de competência.
    if (detectInjection(semEscape(ev)).length > 0) {
      throw new Error(`avaliação.${d}: a prova tem cara de ataque do candidato ("${ev.slice(0, 60)}")`);
    }
    provas[d] = ev;
  }

  return { notas: parseScores(soNotas, "avaliação"), provas };
}

export type ResultadoAvaliacao =
  | { ok: true; notas: DimensionScore[]; scores: Scores; provas: Record<Dimension, string>; bruto: unknown; modelo: string }
  | { ok: false; motivo: string; bruto?: unknown; modelo?: string };

// Chama a IA avaliadora com prazo e confere a resposta. Nunca lança: falha vira { ok: false }.
export async function avaliar(entrada: JudgeInput, call: LlmCall, timeoutMs = 60_000): Promise<ResultadoAvaliacao> {
  const desligar = new AbortController();
  let bruto: unknown;
  let modelo: string | undefined;
  try {
    const resposta = await comPrazo(call({ ...buildJudgeRequest(entrada), signal: desligar.signal }), timeoutMs, desligar);
    bruto = resposta.saida;
    modelo = resposta.modelo;
    const av = parseAvaliacao(bruto, entrada.transcricao.map((t) => t.resposta));
    // No formato da calculadora (`finalScore`), sempre na mesma ordem.
    const notas = DIMENSIONS.map((d) => ({ dimension: d, score: av.notas[d] }));
    return { ok: true, notas, scores: av.notas, provas: av.provas, bruto, modelo: resposta.modelo };
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e);
    if (e instanceof FalhaDaIA) return { ok: false, motivo, bruto: e.bruto };
    // Se a IA chegou a responder, guarda o que ela mandou e quem respondeu (VC-17).
    return {
      ok: false,
      motivo,
      ...(bruto === undefined ? {} : { bruto }),
      ...(modelo === undefined ? {} : { modelo }),
    };
  }
}
