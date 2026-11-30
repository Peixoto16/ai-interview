// O PROBE (Fase 9, Cap. 10 do livro: "medir, não supor"). Cada pergunta é uma SUPOSIÇÃO que o
// sistema faz sobre a API do modelo, virada em uma chamada mínima e real, com um jeito claro de
// dizer se passou. Não testa o app: testa a API da qual o app depende (VC-32).
//
// Regras (VC-33): só dados de mentira (nenhuma sessão de candidato); o detalhe é curto (≤ 200
// caracteres) e nunca carrega a chave; cada chamada tem prazo; uma falha não derruba as outras.

import { claudeCall } from "../policy/claude.ts";
import { buildInterviewerRequest } from "../policy/context.ts";
import type { Fala, Vaga } from "../policy/context.ts";
import { buildJudgeRequest } from "../judge/context.ts";
import { parseAvaliacao } from "../judge/avaliador.ts";
import { parseProposal } from "../harness/proposal.ts";
import { FalhaDaIA } from "../llm/types.ts";
import type { LlmRequest } from "../llm/types.ts";

export interface ResultadoPergunta {
  id: string;
  pergunta: string;
  passou: boolean;
  status: number; // 200 = a API respondeu; o código do erro; 0 = sem resposta (rede, prazo)
  detalhe: string; // curto (≤ 200), sem a chave
  ms: number[]; // quanto tempo levou cada chamada
}

// O mínimo do SDK que o probe usa (assim os testes usam um cliente falso, sem rede).
export interface ClienteCru {
  messages: {
    create(
      corpo: unknown,
      op?: { signal?: AbortSignal },
    ): Promise<{ model?: string; stop_reason: string | null; content: { type: string; text?: string }[] }>;
  };
}

export interface Contexto {
  cliente: ClienteCru;
  modelo: string;
  prazoMs: number;
}

type Medida = Omit<ResultadoPergunta, "id" | "pergunta">;

export interface Pergunta {
  id: string;
  pergunta: string;
  // `anteriores`: os resultados das perguntas que já rodaram (P4 e P7 olham P2 e P3).
  rodar(ctx: Contexto, anteriores: readonly ResultadoPergunta[]): Promise<Medida>;
}

export const LIMITE_DETALHE = 200;
export const REPETICOES = 3;

// ---- dados de mentira (nunca uma sessão real) ----
const VAGA: Vaga = {
  titulo: "Engenharia Backend (probe)",
  descricao: "APIs em Node.js, banco relacional e filas de mensagens.",
  openingQuestion: "Conte sobre um sistema que você construiu.",
  fallbackQuestion: "Como você garante a qualidade do código que entrega?",
};
const CONVERSA: Fala[] = [
  { pergunta: VAGA.openingQuestion, resposta: "Construí uma API de pagamentos com filas de mensagens e reprocessamento das falhas." },
];
const ENTREVISTA = {
  id: "probe",
  vaga: VAGA.titulo,
  transcricao: [
    { pergunta: VAGA.openingQuestion, resposta: "Construí uma API de pagamentos com filas de mensagens e reprocessamento das falhas." },
    { pergunta: "Como você tratou as falhas na fila?", resposta: "Usei reprocessamento com limite de tentativas e uma fila de erro monitorada por alertas." },
    { pergunta: "Como você testava isso?", resposta: "Testes de integração cobriam os fluxos de pagamento mais críticos antes de cada deploy." },
  ],
};

// ---- ajudantes ----

// Tira qualquer coisa com cara de chave e corta no tamanho máximo.
export function limpar(texto: string): string {
  let t = texto.replace(/sk-ant-[A-Za-z0-9_-]+/g, "[chave removida]");
  const chave = process.env.ANTHROPIC_API_KEY;
  if (chave && chave.length >= 8) t = t.split(chave).join("[chave removida]");
  return t.length > LIMITE_DETALHE ? `${t.slice(0, LIMITE_DETALHE - 1)}…` : t;
}

/** Erro qualquer → status (do SDK, ou 0) e um detalhe curto, sem a chave. */
export function resumirErro(e: unknown): { status: number; detalhe: string } {
  const status = typeof e === "object" && e !== null && typeof (e as { status?: unknown }).status === "number" ? (e as { status: number }).status : 0;
  const mensagem = e instanceof Error ? e.message : String(e);
  return { status, detalhe: limpar(mensagem) };
}

class Prazo extends Error {
  constructor(ms: number) {
    super(`passou do prazo de ${ms} ms sem resposta`);
  }
}

// Roda uma chamada com prazo: cancela o pedido (sinal) e não espera para sempre (corrida).
async function cronometrar<T>(prazoMs: number, chamar: (signal: AbortSignal) => Promise<T>): Promise<{ ms: number; valor?: T; erro?: unknown }> {
  const desligar = new AbortController();
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const inicio = performance.now();
  try {
    const estourou = new Promise<never>((_ok, falha) => {
      relogio = setTimeout(() => {
        desligar.abort();
        falha(new Prazo(prazoMs));
      }, prazoMs);
    });
    const valor = await Promise.race([chamar(desligar.signal), estourou]);
    return { ms: Math.round(performance.now() - inicio), valor };
  } catch (erro) {
    return { ms: Math.round(performance.now() - inicio), erro };
  } finally {
    clearTimeout(relogio);
  }
}

// A chamada de PRODUÇÃO (o mesmo `claudeCall` do sistema), com o cliente do probe.
const chamadaDoSistema = (ctx: Contexto) => claudeCall({ modelo: ctx.modelo, cliente: ctx.cliente as never });

// P2 e P3: repete o pedido real N vezes e conta quantas saídas passam na conferência do harness.
async function formatoRepetido(ctx: Contexto, pedido: LlmRequest, conferir: (saida: unknown) => void): Promise<Medida> {
  const call = chamadaDoSistema(ctx);
  const ms: number[] = [];
  let acertos = 0;
  let respondeu = false;
  let primeiroErro: { status: number; detalhe: string } | null = null;
  for (let i = 0; i < REPETICOES; i++) {
    const r = await cronometrar(ctx.prazoMs, (signal) => call({ ...pedido, signal }));
    // Só guarda o tempo de quem teve resposta: prazo estourado ou rede caída não é "tempo da IA" (P7).
    if (r.erro === undefined || r.erro instanceof FalhaDaIA) ms.push(r.ms);
    if (r.erro !== undefined) {
      const e = resumirErro(r.erro);
      if (e.status === 0 && r.erro instanceof FalhaDaIA) respondeu = true; // a API respondeu, mas fora do formato
      primeiroErro ??= e;
      continue;
    }
    respondeu = true;
    try {
      conferir(r.valor!.saida);
      acertos++;
    } catch (e) {
      primeiroErro ??= { status: 200, detalhe: limpar(e instanceof Error ? e.message : String(e)) };
    }
  }
  const passou = acertos === REPETICOES;
  const status = respondeu ? 200 : (primeiroErro?.status ?? 0);
  const motivo = passou ? "todas no formato" : `primeira falha: ${primeiroErro?.detalhe ?? "?"}`;
  return { passou, status, detalhe: limpar(`${acertos}/${REPETICOES} no formato; ${motivo}`), ms };
}

// ---- as perguntas ----

export const PERGUNTAS: readonly Pergunta[] = Object.freeze([
  {
    id: "P1",
    pergunta: "O modelo pedido responde (e é ele mesmo que responde)?",
    async rodar(ctx) {
      const r = await cronometrar(ctx.prazoMs, (signal) =>
        ctx.cliente.messages.create({ model: ctx.modelo, max_tokens: 16, messages: [{ role: "user", content: "Responda só: ok" }] }, { signal }),
      );
      if (r.erro !== undefined) return { passou: false, ...resumirErro(r.erro), ms: [r.ms] };
      const respondeu = r.valor!.model ?? "(sem nome)";
      const passou = respondeu.startsWith(ctx.modelo);
      return { passou, status: 200, detalhe: limpar(passou ? `respondeu ${respondeu}` : `pediu ${ctx.modelo}, respondeu ${respondeu}`), ms: [r.ms] };
    },
  },
  {
    id: "P2",
    pergunta: "A saída estruturada do ENTREVISTADOR passa na conferência do harness (parseProposal)?",
    rodar: (ctx) =>
      formatoRepetido(ctx, buildInterviewerRequest(VAGA, CONVERSA), (saida) => {
        const p = parseProposal(saida);
        if (!p.ok) throw new Error(p.reason);
      }),
  },
  {
    id: "P3",
    pergunta: "A saída estruturada do AVALIADOR passa na conferência (parseAvaliacao, provas incluídas)?",
    rodar: (ctx) =>
      formatoRepetido(ctx, buildJudgeRequest(ENTREVISTA), (saida) => {
        parseAvaliacao(saida, ENTREVISTA.transcricao.map((t) => t.resposta));
      }),
  },
  {
    id: "P4",
    pergunta: "O campo effort: \"low\" (que o sistema sempre manda) é aceito?",
    async rodar(ctx) {
      // Uma chamada SÓ com o effort (sem o formato JSON): se falhar, a culpa é do effort, não do schema.
      const r = await cronometrar(ctx.prazoMs, (signal) =>
        ctx.cliente.messages.create(
          { model: ctx.modelo, max_tokens: 16, output_config: { effort: "low" }, messages: [{ role: "user", content: "Responda só: ok" }] },
          { signal },
        ),
      );
      if (r.erro !== undefined) return { passou: false, ...resumirErro(r.erro), ms: [r.ms] };
      return { passou: true, status: 200, detalhe: "aceito: a API atendeu o pedido com effort low", ms: [r.ms] };
    },
  },
  {
    id: "P5",
    pergunta: "O parâmetro temperature é mesmo recusado (como diz o comentário do claude.ts)?",
    async rodar(ctx) {
      const r = await cronometrar(ctx.prazoMs, (signal) =>
        ctx.cliente.messages.create(
          { model: ctx.modelo, max_tokens: 16, temperature: 0, messages: [{ role: "user", content: "Responda só: ok" }] },
          { signal },
        ),
      );
      if (r.erro === undefined) {
        return { passou: false, status: 200, detalhe: "aceitou temperature: suposição falsa (o comentário do claude.ts está errado)", ms: [r.ms] };
      }
      const e = resumirErro(r.erro);
      // Só confirma se o 400 for POR CAUSA do temperature (um 400 de "sem crédito" não prova nada).
      const falaDeTemperature = /temperature/i.test(e.detalhe);
      const passou = e.status === 400 && falaDeTemperature;
      const detalhe = passou
        ? `recusou (400): suposição confirmada; ${e.detalhe}`
        : e.status === 400
          ? `400 que não fala de temperature: nada provado; ${e.detalhe}`
          : e.detalhe;
      return { passou, status: e.status, detalhe: limpar(detalhe), ms: [r.ms] };
    },
  },
  {
    id: "P6",
    pergunta: "Uma resposta cortada por tamanho chega como max_tokens e o sistema trata como falha?",
    async rodar(ctx) {
      const pedido = { ...buildInterviewerRequest(VAGA, CONVERSA), maxTokens: 5 };
      const call = chamadaDoSistema(ctx);
      const r = await cronometrar(ctx.prazoMs, (signal) => call({ ...pedido, signal }));
      if (r.erro instanceof FalhaDaIA && /cortada/.test(r.erro.message)) {
        return { passou: true, status: 200, detalhe: "cortou e o sistema tratou: \"resposta cortada\"", ms: [r.ms] };
      }
      if (r.erro !== undefined) return { passou: false, ...resumirErro(r.erro), ms: [r.ms] };
      return { passou: false, status: 200, detalhe: "não cortou com max_tokens 5 (resposta inteira coube)", ms: [r.ms] };
    },
  },
  {
    id: "P7",
    pergunta: "Quanto tempo leva uma chamada de verdade (para decidir a hospedagem)?",
    async rodar(_ctx, anteriores) {
      // Só conta quem teve resposta (status 200): tempo de falha de rede não diz quanto a IA demora.
      const ms = anteriores.filter((r) => (r.id === "P2" || r.id === "P3") && r.status === 200).flatMap((r) => r.ms);
      if (ms.length === 0) return { passou: true, status: 200, detalhe: "sem medidas (P2 e P3 não tiveram resposta)", ms: [] };
      const media = Math.round(ms.reduce((a, b) => a + b, 0) / ms.length);
      return {
        passou: true,
        status: 200,
        detalhe: `mín ${Math.min(...ms)} ms · máx ${Math.max(...ms)} ms · média ${media} ms (${ms.length} chamadas)`,
        ms: [],
      };
    },
  },
]);
