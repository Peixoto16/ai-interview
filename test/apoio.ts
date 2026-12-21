// Peças falsas compartilhadas pelos testes da Fase 7 (passo, store, api, servidor).
// Não é arquivo de teste (não termina em .test.ts): só é importado por eles.
import type { LlmCall, LlmRequest } from "../src/llm/types.ts";
import type { Vaga } from "../src/policy/context.ts";
import type { Portaria, UsoDoConvite } from "../src/store/convites.ts";

export const vaga: Vaga = {
  titulo: "Engenharia Backend",
  descricao: "APIs em Node.js, bancos relacionais e filas.",
  openingQuestion: "Conte sobre um sistema que você construiu.",
  fallbackQuestion: "Como você garante a qualidade do código que entrega?",
};

export const RESPOSTAS = [
  "Construí uma API de pagamentos com filas de mensagens e reprocessamento.",
  "Nas filas usei reprocessamento com limite de tentativas e fila de erro.",
  "Monitorava a fila de erro com alertas e um painel de métricas.",
  "Os testes de integração cobriam os fluxos de pagamento mais críticos.",
];

export const resposta = (i: number) => RESPOSTAS[i % RESPOSTAS.length];

// Claude falso: faz follow-ups (repete palavras da última resposta) e quer encerrar a partir da 6a chamada.
export function claudeBom(): LlmCall & { pedidos: LlmRequest[] } {
  const pedidos: LlmRequest[] = [];
  const call = async (req: LlmRequest) => {
    pedidos.push(req);
    const n = pedidos.length;
    return {
      saida: {
        nextQuestion:
          n % 2 === 1
            ? `Sobre filas e reprocessamento, como funcionava o limite de tentativas? (${n})`
            : `Pergunta nova ${n}: fale de outro projeto.`,
        done: n >= 6,
      },
      modelo: "claude-falso-respondeu",
    };
  };
  return Object.assign(call, { pedidos });
}

// Etapa A: um orçamento que nunca acaba, para os testes que não são sobre dinheiro.
export const orcamentoLivre = { podeComecar: async () => true, contarEntrevista: async () => {} };

// Uma portaria que responde sempre o mesmo e anota quem bateu na porta.
export function portariaFalsa(resultado: UsoDoConvite): Portaria & { usados: string[]; devolvidos: number[] } {
  const usados: string[] = [];
  const devolvidos: number[] = [];
  return {
    usados,
    devolvidos,
    usar: async (codigo) => (usados.push(codigo), resultado),
    devolver: async (id) => void devolvidos.push(id),
  };
}
