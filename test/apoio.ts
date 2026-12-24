// Peças falsas compartilhadas pelos testes da Fase 7 (passo, store, api, servidor).
// Não é arquivo de teste (não termina em .test.ts): só é importado por eles.
import type { LlmCall, LlmRequest } from "../src/llm/types.ts";
import type { Vaga } from "../src/policy/context.ts";
import { contasNaMemoria } from "../src/store/contas.ts";
import { impressaoDoToken } from "../src/conta/token.ts";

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

// Ninguém gasta a vez: para os testes que chamam o service direto e não são sobre contas.
export const contasLivres = { usarVez: async () => true, devolverVez: async () => {} };

// Contas na memória com duas pessoas já dentro: a Ana (conta 1) e a Bia (conta 2).
const TOKEN_DA_ANA = "a".repeat(43);
const TOKEN_DA_BIA = "b".repeat(43);
export const COOKIE_DA_ANA = `ai_interview=${TOKEN_DA_ANA}`;
export const COOKIE_DA_BIA = `ai_interview=${TOKEN_DA_BIA}`;
export function contasComGente() {
  const contas = contasNaMemoria(); // na memória cada chamada já aconteceu quando volta: não precisa esperar
  void contas.criar("Ana Prado", "ana@exemplo.com", "hash");
  void contas.criar("Bia Souza", "bia@exemplo.com", "hash");
  void contas.abrirEntrada(1, impressaoDoToken(TOKEN_DA_ANA), Infinity, "hash");
  void contas.abrirEntrada(2, impressaoDoToken(TOKEN_DA_BIA), Infinity, "hash");
  return contas;
}
