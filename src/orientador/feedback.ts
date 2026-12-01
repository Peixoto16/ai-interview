// VC-34 (Fase 10): O ORIENTADOR PROPÕE; O CÓDIGO DECIDE. A saída da IA chega como `unknown` e só
// vira feedback para o candidato se passar em TODAS as regras abaixo. Uma regra quebrada derruba o
// feedback inteiro (nunca sai pela metade) e o motivo fica só no servidor.
//
//   1. exatamente as 4 áreas, cada uma com bom, melhorar, citacao e dica (texto não vazio, nada a mais);
//   2. tamanho: até 300 caracteres (citação: até 200);
//   3. a citação existe numa RESPOSTA do candidato, com palavras inteiras, e tem 3+ palavras (ou é a
//      resposta inteira);
//   4. nenhum campo fala de NOTA nem de DECISÃO (a nota vem só do código; ninguém aqui aprova ninguém);
//   5. nenhum campo fala do funcionamento interno (avaliador, "a IA percebeu", bandeira, follow-up...);
//   6. nenhum campo tem padrão de injeção.
//
// As regras 4 e 5 olham o CONTEXTO, não a palavra solta: "nota fiscal", "99,9% de disponibilidade",
// "IA generativa" e "injeção de dependência" são conversa técnica normal e passam. Limite honesto:
// são listas de padrões; pegam o comum, não tudo. O que escapar vira caso de teste.
//
// O código confere FATOS. Se a dica é boa, isso é leitura humana (Cap. 7), não regra.

import type { LlmCall } from "../llm/types.ts";
import { FalhaDaIA } from "../llm/types.ts";
import { comPrazo } from "../llm/envelope.ts";
import { DIMENSIONS } from "../harness/types.ts";
import type { Dimension } from "../harness/types.ts";
import { detectInjection } from "../harness/injection.ts";
import { normalizar, semEscape, palavras, PROVA_MIN_PALAVRAS } from "../judge/avaliador.ts";
import { buildCoachRequest } from "./context.ts";
import type { EntradaOrientador } from "./context.ts";

export const LIMITE_TEXTO = 300;
// O feedback é opcional e a nota não depende dele: prazo curto, para o fim não demorar (VC-35).
export const PRAZO_ORIENTADOR_MS = 25_000;
export const LIMITE_CITACAO = 200;
const CAMPOS = ["bom", "melhorar", "citacao", "dica"] as const;

export type FeedbackArea = { bom: string; melhorar: string; citacao: string; dica: string };
export type Feedback = Record<Dimension, FeedbackArea>;

// Palavra inteira, também com acento (o \b do JavaScript não entende "ç" e "ã").
const palavra = (s: string) => new RegExp(`(?<![\\p{L}])(?:${s})(?![\\p{L}])`, "iu");

const NUMERO = "(?:\\d+|zero|um|uma|dois|duas|tr[eê]s|quatro|cinco|seis|sete|oito|nove|dez|cem)";
const QUALIFICA = "(?:m[aá]xima|m[ií]nima|final|baixa|alta|boa|ruim|perfeita|total|geral)";
const ACHOU = "(?:percebeu|notou|achou|avaliou|considerou|identificou|detectou|julgou|registrou|marcou|viu|entendeu|classificou|pontuou|reparou)";

// 4. A nota é do código: o texto não pode citar nota, "4 de 5", "2/5", estrelas, pontuação nem
// resultado de seleção. "Nota" só conta como NOTA DA PESSOA ("sua nota", "nota 4", "nota máxima").
const FALA_DE_NOTA = [
  palavra(`(?:sua|tua|a|uma|essa|esta)\\s+notas?(?!\\s+fisca)`),
  palavra(`notas?\\s*(?:${NUMERO}|de\\s+\\d|${QUALIFICA})`),
  palavra(`${NUMERO}\\s*de\\s*(?:5|10|100|cinco|dez|cem)`),
  /(?<!\d)\d{1,3}(?:[.,]\d+)?\s*\/\s*(?:5|10|100)(?!\d)/,
  palavra("por\\s+cento"),
  /\d\s*%\s*(?:d[oae]s?\s+)?(?:acertos?|aproveitamento|esperado|desempenho|rendimento|respostas?|perguntas?|entrevista|nota)/iu,
  palavra(`(?:acertou|atingiu|teve|obteve|alcan[çc]ou|tirou|fez|ganhou|ficou\\s+com|chegou\\s+a)\\s+(?:uns\\s+|cerca\\s+de\\s+)?\\d[\\d,.]*\\s*(?:%|pontos?)`),
  palavra(`tir(?:ou|ei|ar|aria)\\s+(?:um\\s+|uma\\s+|a\\s+)?${NUMERO}`),
  palavra("estrelas?|pontua[çc](?:ão|ao|ões|oes)|scores?"),
  palavra("n[íi]vel\\s*\\d"),
  // decisão de seleção: ninguém aqui aprova nem reprova ("resultado: aprovado", "você foi selecionada")
  palavra(`(?:voc[eê]|foi|est[aá]|seria|ser[aá]|ser|ficou|saiu|é)\\s+(?:\\p{L}+\\s+)?(?:aprovad|reprovad|contratad|selecionad|eliminad)[oa]s?`),
  palavra("resultado\\s*:?[^.!?]{0,30}(?:aprovad|reprovad)[oa]s?"),
];

// 5. O candidato não precisa (e não deve) saber como a máquina funciona por dentro. Barra quem
// JULGA a pessoa ("a IA percebeu", "o sistema detectou"), não o assunto ("experiência com IA").
const FALA_DO_SISTEMA = [
  palavra("avaliador(?:a|es)?"),
  palavra(
    `(?:IA|I\\.A\\.?|intelig[eê]ncia\\s+artificial|algoritmo|sistema|m[aá]quina|rob[ôo]|modelo\\s+de\\s+linguagem|entrevistador(?:a)?(?:\\s+virtual)?)\\s+(?:(?:te|lhe|n[ãa]o|j[aá]|tamb[ée]m)\\s+)?${ACHOU}`,
  ),
  palavra("bandeiras?\\s+(?:de\\s+)?(?:inje|alerta|suspeit)\\p{L}*"),
  palavra("levant(?:ou|aram)\\s+(?:uma\\s+)?bandeira"),
  palavra("inje[çc](?:ão|ao|ões|oes)\\s+de\\s+(?:prompt|instru)|prompt\\s+injection"),
  palavra("follow-?ups?\\s+(?:n[ãa]o\\s+)?(?:cont|val|verific|foi\\s+verific)\\p{L}*"),
  palavra("system\\s+prompt|prompts?\\s+(?:pedia|pede|dizia|diz|mandava|manda|exigia|exige|do\\s+sistema|da\\s+entrevista|intern\\p{L}*)"),
  palavra("instru[çc](?:ão|ao|ões|oes)\\s+(?:do\\s+sistema|da\\s+entrevista|intern\\p{L}*|recebid\\p{L}*)"),
  palavra("harness"),
  palavra("port[ãa]o"),
];

// A citação tem que estar com PALAVRAS INTEIRAS ("pagamentos com fil" não vale, nem "a API" dentro de "uma API").
const LETRA = /[\p{L}\p{N}]/u;
function contemInteiro(fala: string, alvo: string): boolean {
  for (let i = fala.indexOf(alvo); i >= 0; i = fala.indexOf(alvo, i + 1)) {
    const antes = i > 0 ? fala[i - 1] : "";
    const depois = fala[i + alvo.length] ?? "";
    if (!LETRA.test(antes) && !LETRA.test(depois)) return true;
  }
  return false;
}

export function parseFeedback(raw: unknown, respostas: string[]): Feedback {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("feedback: não é um objeto");
  const r = raw as Record<string, unknown>;
  for (const k of Object.keys(r)) {
    if (!(DIMENSIONS as readonly string[]).includes(k)) throw new Error(`feedback.${k}: área desconhecida`);
  }
  const falas = respostas.map(normalizar);
  const saida = {} as Feedback;

  for (const d of DIMENSIONS) {
    const item: unknown = Object.hasOwn(r, d) ? r[d] : undefined;
    if (typeof item !== "object" || item === null || Array.isArray(item)) throw new Error(`feedback.${d}: falta a área`);
    const campos = item as Record<string, unknown>;
    for (const k of Object.keys(campos)) {
      if (!(CAMPOS as readonly string[]).includes(k)) throw new Error(`feedback.${d}.${k}: campo desconhecido`);
    }
    const area = {} as FeedbackArea;
    for (const c of CAMPOS) {
      const v: unknown = Object.hasOwn(campos, c) ? campos[c] : undefined;
      const onde = `feedback.${d}.${c}`;
      if (typeof v !== "string" || v.trim() === "") throw new Error(`${onde}: falta o texto`);
      const limite = c === "citacao" ? LIMITE_CITACAO : LIMITE_TEXTO;
      if (v.length > limite) throw new Error(`${onde}: passa de ${limite} caracteres`);
      if (c !== "citacao") {
        if (FALA_DE_NOTA.some((re) => re.test(v))) throw new Error(`${onde}: fala de nota (a nota vem só do código)`);
        if (FALA_DO_SISTEMA.some((re) => re.test(v))) throw new Error(`${onde}: fala do funcionamento interno`);
      }
      if (detectInjection(semEscape(v)).length > 0) throw new Error(`${onde}: tem cara de ataque`);
      area[c] = v.trim();
    }

    // 3. A citação tem que estar numa resposta do candidato (a mesma régua da prova do avaliador).
    const alvo = normalizar(semEscape(area.citacao));
    if (!falas.some((f) => contemInteiro(f, alvo))) throw new Error(`feedback.${d}.citacao: não está em nenhuma resposta do candidato`);
    if (palavras(alvo) < PROVA_MIN_PALAVRAS && !falas.includes(alvo)) {
      throw new Error(`feedback.${d}.citacao: curta demais; precisa de ${PROVA_MIN_PALAVRAS}+ palavras (ou a resposta inteira)`);
    }
    saida[d] = area;
  }
  return saida;
}

export type ResultadoFeedback =
  | { ok: true; feedback: Feedback; bruto: unknown; modelo: string }
  | { ok: false; motivo: string; bruto?: unknown; modelo?: string };

// Chama o orientador com prazo e confere a resposta. Nunca lança: falha vira { ok: false }.
export async function gerarFeedback(e: EntradaOrientador, call: LlmCall, timeoutMs = PRAZO_ORIENTADOR_MS): Promise<ResultadoFeedback> {
  const desligar = new AbortController();
  let bruto: unknown;
  let modelo: string | undefined;
  try {
    const resposta = await comPrazo(call({ ...buildCoachRequest(e), signal: desligar.signal }), timeoutMs, desligar);
    bruto = resposta.saida;
    modelo = resposta.modelo;
    const feedback = parseFeedback(bruto, e.transcricao.map((t) => t.resposta));
    return { ok: true, feedback, bruto, modelo: resposta.modelo };
  } catch (err) {
    const motivo = err instanceof Error ? err.message : String(err);
    if (err instanceof FalhaDaIA) return { ok: false, motivo, bruto: err.bruto };
    return { ok: false, motivo, ...(bruto === undefined ? {} : { bruto }), ...(modelo === undefined ? {} : { modelo }) };
  }
}
