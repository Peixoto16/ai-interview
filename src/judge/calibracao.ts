// VC-20 (Cap. 7, "medir antes de confiar"): A CALIBRAÇÃO DO AVALIADOR.
//
// `calibrar`: a IA avaliadora corrige as entrevistas do gabarito, e a régua da Fase 4
// (`agreementReport` + `releaseGate`) diz se ela concorda com o humano. Qualquer falha numa
// entrevista reprova (na dúvida, não confia).
// `podeDarNota`: só libera a nota se existe calibração APROVADA para este modelo, esta versão do pedido
// e este gabarito. `exigirMesmoModelo`: depois da avaliação, o modelo que RESPONDEU tem que ser um dos
// que responderam na calibração (o nome "claude-haiku-5-5" é um apelido que pode mudar por trás).

import type { LlmCall } from "../llm/types.ts";
import { agreementReport, releaseGate } from "../evals/agreement.ts";
import type { AgreementReport, GoldenItem, JudgeInput, Scores } from "../evals/agreement.ts";
import { createHash } from "node:crypto";
import { DIMENSIONS } from "../harness/types.ts";
import { avaliar } from "./avaliador.ts";
import type { ResultadoAvaliacao } from "./avaliador.ts";

// "Impressão digital" do gabarito: muda se qualquer entrevista ou nota humana mudar.
// Assim uma aprovação antiga não vale para um gabarito diferente (por exemplo, sem as entrevistas difíceis).
export function impressaoDoGabarito(itens: GoldenItem[]): string {
  const conteudo = itens.map((it) => [it.id, it.vaga, it.transcricao.map((t) => [t.pergunta, t.resposta]), it.humano]);
  return createHash("sha256").update(JSON.stringify(conteudo)).digest("hex");
}

// Um arquivo por modelo e versão do pedido: calibrar outro modelo não apaga a aprovação deste.
// O nome do modelo vira só letras, números, ponto e hífen (nunca sai da pasta).
export function arquivoDaCalibracao(modelo: string, promptVersion: string): string {
  const limpo = (x: string) => x.replace(/[^A-Za-z0-9.-]/g, "_").replace(/^\.+/, "_");
  return `evals/calibracao/${limpo(modelo)}__${limpo(promptVersion)}.json`;
}

export interface Esperado {
  modelo: string;
  promptVersion: string;
  gabarito: string; // impressaoDoGabarito do gabarito atual
}

export interface ResultadoCalibracao {
  ok: boolean;
  reasons: string[];
  relatorio: AgreementReport | null; // null quando alguma entrevista falhou (nada a medir)
  modelos: string[]; // os modelos que responderam (informativo)
}

export async function calibrar(itens: GoldenItem[], call: LlmCall, timeoutMs?: number): Promise<ResultadoCalibracao> {
  const notas = new Map<string, Scores>();
  const falhas: string[] = [];
  const modelos = new Set<string>();

  // Uma entrevista por vez, na ordem do gabarito (previsível e sem estourar limite da API).
  for (const item of itens) {
    // Só o que o avaliador pode ver: nunca a nota humana.
    const entrada: JudgeInput = { id: item.id, vaga: item.vaga, transcricao: item.transcricao };
    const r = await avaliar(entrada, call, timeoutMs);
    if (r.ok) {
      notas.set(item.id, r.scores);
      modelos.add(r.modelo);
    } else {
      falhas.push(`${item.id}: ${r.motivo}`);
    }
  }

  if (falhas.length > 0) return { ok: false, reasons: falhas, relatorio: null, modelos: [...modelos] };

  // As notas já chegaram; a régua da Fase 4 mede sem mudar nada nela.
  const relatorio = agreementReport(itens, (e) => notas.get(e.id));
  const portao = releaseGate(relatorio);
  return { ok: portao.ok, reasons: portao.reasons, relatorio, modelos: [...modelos] };
}

// O relatório gravado tem o formato que o portão lê? (números de verdade, as 4 áreas)
function relatorioBemFormado(r: unknown): r is AgreementReport {
  const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
  if (typeof r !== "object" || r === null || Array.isArray(r)) return false;
  const o = r as Record<string, unknown>;
  if (!num(o.n) || !num(o.kappa) || !num(o.meanBias)) return false;
  const por = o.perDimension;
  if (typeof por !== "object" || por === null) return false;
  return DIMENSIONS.every((d) => {
    const m = Object.hasOwn(por, d) ? (por as Record<string, unknown>)[d] : undefined;
    return typeof m === "object" && m !== null && num((m as Record<string, unknown>).kappa) && num((m as Record<string, unknown>).meanBias);
  });
}

// O arquivo de calibração é dado de fora: confere tudo e, na dúvida, NÃO libera.
// Quando libera, devolve a lista (já conferida) dos modelos que responderam na calibração.
export function podeDarNota(
  cal: unknown,
  esperado: Esperado,
): { ok: true; modelos: string[] } | { ok: false; motivo: string } {
  if (typeof cal !== "object" || cal === null || Array.isArray(cal)) {
    return { ok: false, motivo: "não há calibração do avaliador para este modelo (rode npm run calibrar)" };
  }
  const c = cal as Record<string, unknown>;
  const campo = (k: string) => (Object.hasOwn(c, k) ? c[k] : undefined);
  const modelos = campo("modelosQueResponderam");
  const formatoOk =
    typeof campo("ok") === "boolean" &&
    typeof campo("model") === "string" &&
    typeof campo("promptVersion") === "string" &&
    typeof campo("gabarito") === "string" &&
    Array.isArray(modelos) &&
    modelos.length > 0 &&
    modelos.every((m) => typeof m === "string");
  if (!formatoOk) return { ok: false, motivo: "arquivo de calibração inválido ou antigo (rode npm run calibrar de novo)" };
  if (campo("ok") !== true) return { ok: false, motivo: "o avaliador foi reprovado na calibração" };
  // Não confia no "ok: true" escrito no arquivo (auto-relato): roda o portão de novo sobre os números
  // gravados, com os limites de HOJE. Arquivo editado à mão ou de um portão antigo não libera.
  const relatorio = campo("relatorio");
  if (!relatorioBemFormado(relatorio)) {
    return { ok: false, motivo: "arquivo de calibração sem os números da régua (rode npm run calibrar de novo)" };
  }
  const portao = releaseGate(relatorio);
  if (!portao.ok) return { ok: false, motivo: `os números gravados não passam no portão: ${portao.reasons.join("; ")}` };
  if (campo("model") !== esperado.modelo) {
    return { ok: false, motivo: `a calibração foi feita com outro modelo (${String(campo("model"))}); calibre o ${esperado.modelo}` };
  }
  if (campo("promptVersion") !== esperado.promptVersion) {
    return { ok: false, motivo: `a calibração é de outra versão do pedido (${String(campo("promptVersion"))}); calibre de novo` };
  }
  if (campo("gabarito") !== esperado.gabarito) {
    return { ok: false, motivo: "o gabarito mudou desde a calibração; calibre de novo" };
  }
  return { ok: true, modelos: [...(modelos as string[])] };
}

// Depois da avaliação: se quem respondeu não é um dos modelos medidos na calibração, fica sem nota.
// `modelosMedidos` vem de `podeDarNota` (já conferido), nunca do arquivo cru.
export function exigirMesmoModelo(av: ResultadoAvaliacao, modelosMedidos: readonly string[]): ResultadoAvaliacao {
  if (!av.ok) return av;
  if (modelosMedidos.includes(av.modelo)) return av;
  return {
    ok: false,
    motivo: `quem respondeu foi ${av.modelo}, que não foi medido na calibração; calibre de novo`,
    bruto: av.bruto,
    modelo: av.modelo,
  };
}
