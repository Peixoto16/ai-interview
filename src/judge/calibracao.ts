// VC-20 (Cap. 7, "medir antes de confiar"): A CALIBRAÇÃO DO AVALIADOR.
//
// `calibrar`: a IA avaliadora corrige as entrevistas do gabarito, e a régua da Fase 4
// (`agreementReport` + `releaseGate`) diz se ela concorda com o humano. Qualquer falha numa
// entrevista reprova (na dúvida, não confia).
// `podeDarNota`: só libera a nota se existe calibração APROVADA para este modelo e esta versão do pedido.

import type { LlmCall } from "../llm/types.ts";
import { agreementReport, releaseGate } from "../evals/agreement.ts";
import type { AgreementReport, GoldenItem, JudgeInput, Scores } from "../evals/agreement.ts";
import { avaliar } from "./avaliador.ts";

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

// O arquivo de calibração é dado de fora: confere tudo e, na dúvida, NÃO libera.
export function podeDarNota(cal: unknown, modelo: string, promptVersion: string): { ok: true } | { ok: false; motivo: string } {
  if (typeof cal !== "object" || cal === null || Array.isArray(cal)) {
    return { ok: false, motivo: "não há calibração do avaliador (rode npm run calibrar)" };
  }
  const c = cal as Record<string, unknown>;
  const campo = (k: string) => (Object.hasOwn(c, k) ? c[k] : undefined);
  if (typeof campo("ok") !== "boolean" || typeof campo("model") !== "string" || typeof campo("promptVersion") !== "string") {
    return { ok: false, motivo: "arquivo de calibração inválido (rode npm run calibrar de novo)" };
  }
  if (campo("ok") !== true) return { ok: false, motivo: "o avaliador foi reprovado na calibração" };
  if (campo("model") !== modelo) {
    return { ok: false, motivo: `a calibração foi feita com outro modelo (${String(campo("model"))}); calibre o ${modelo}` };
  }
  if (campo("promptVersion") !== promptVersion) {
    return { ok: false, motivo: `a calibração é de outra versão do pedido (${String(campo("promptVersion"))}); calibre de novo` };
  }
  return { ok: true };
}
