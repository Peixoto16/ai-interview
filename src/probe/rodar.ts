// RODAR O PROBE (Fase 9): passa pelas perguntas uma a uma e monta o relatório (VC-32, VC-33).
// Uma pergunta que quebra vira uma falha com motivo e não para as outras. O relatório nunca leva
// a chave e todo detalhe sai curto, mesmo que a pergunta tenha devolvido algo comprido.

import { VERSION as VERSAO_DO_SDK } from "@anthropic-ai/sdk/version";
import { PERGUNTAS, limpar, resumirErro } from "./perguntas.ts";
import type { ClienteCru, Pergunta, ResultadoPergunta } from "./perguntas.ts";

export const PRAZO_PADRAO_MS = 60_000; // a avaliação de verdade leva até ~60 s

export interface RelatorioProbe {
  data: string; // quando rodou (ISO)
  modelo: string; // o modelo pedido
  sdk: string; // versão do SDK da Anthropic (a resposta pode mudar com ela)
  prazoMs: number;
  passou: boolean; // todas as perguntas passaram
  resultados: ResultadoPergunta[];
}

export async function rodarProbe(op: {
  cliente: ClienteCru;
  modelo: string;
  prazoMs?: number;
  agora?: () => Date;
  perguntas?: readonly Pergunta[];
}): Promise<RelatorioProbe> {
  const prazoMs = op.prazoMs ?? PRAZO_PADRAO_MS;
  const data = (op.agora ?? (() => new Date()))().toISOString();
  const resultados: ResultadoPergunta[] = [];

  for (const p of op.perguntas ?? PERGUNTAS) {
    let medida;
    try {
      medida = await p.rodar({ cliente: op.cliente, modelo: op.modelo, prazoMs }, resultados);
    } catch (e) {
      medida = { passou: false, ...resumirErro(e), ms: [] };
    }
    resultados.push({ id: p.id, pergunta: p.pergunta, ...medida, detalhe: limpar(medida.detalhe) });
  }

  return { data, modelo: op.modelo, sdk: VERSAO_DO_SDK, prazoMs, passou: resultados.every((r) => r.passou), resultados };
}
