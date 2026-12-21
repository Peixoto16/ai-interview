// QUANTO CUSTA (etapa A, VC-50/VC-51): as contas de dinheiro. Funções puras: sem rede, sem banco.
//
// O dinheiro anda sempre em MICRO-DÓLARES inteiros (US$ 1 = 1.000.000), arredondado para cima: número
// inteiro não acumula erro de conta, e na dúvida o teto conta a mais, nunca a menos.
// Preço "por milhão de tokens" em dólar é o mesmo número que micro-dólares por token.

import type { LlmRequest, Uso } from "../llm/types.ts";

export interface Preco {
  entrada: number;
  saida: number;
  longo?: { acimaDe: number; entrada: number; saida: number }; // pedido grande: outro preço, para tudo
}

// Conferidos em 18/12/2026 em platform.claude.com/docs/en/about-claude/pricing.
// Mudou de modelo ou a Anthropic mudou o preço? Atualize aqui. Sem preço, o servidor não liga.
const PRECOS = new Map<string, Preco>([
  ["claude-haiku-5-5", { entrada: 0.1, saida: 0.5, longo: { acimaDe: 100_000, entrada: 0.5, saida: 2.5 } }],
  ["claude-sonnet-5-5", { entrada: 2, saida: 10 }],
  ["claude-opus-5-5", { entrada: 4, saida: 20 }],
]);

export function precoDe(modelo: string): Preco {
  const p = PRECOS.get(modelo); // Map: "__proto__" não acha nada escondido
  if (!p) throw new Error(`modelo sem preço cadastrado: ${modelo} (acrescente em src/gasto/precos.ts)`);
  return p;
}

// A conta é feita em centésimos de micro-dólar, para 0,1 × 70 dar 7 certinho (e não 7,000000000000001 → 8).
export function custoMicro(p: Preco, uso: Uso): number {
  const faixa = p.longo && uso.entrada > p.longo.acimaDe ? p.longo : p;
  const centesimos = uso.entrada * Math.round(faixa.entrada * 100) + uso.saida * Math.round(faixa.saida * 100);
  return Math.ceil(centesimos / 100);
}

const FOLGA_TOKENS = 1000; // o que a API acrescenta em volta do pedido (papéis, formato da resposta)

// O PIOR caso de uma chamada, antes de fazê-la. Um token tem pelo menos um byte, então contar os bytes
// do pedido nunca dá menos que os tokens de verdade; e a saída entra inteira (o limite pedido).
export function reservaMicro(p: Preco, req: LlmRequest): number {
  const bytes = Buffer.byteLength(req.system) + Buffer.byteLength(req.user) + Buffer.byteLength(JSON.stringify(req.schema));
  return custoMicro(p, { entrada: bytes + FOLGA_TOKENS, saida: req.maxTokens });
}

// O dia do dono, não o do servidor: na hospedagem o relógio costuma estar em UTC (vira às 21h daqui).
const DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" });

export function diaDe(ms: number): string {
  const p = Object.fromEntries(DIA.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
