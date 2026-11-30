// VC-32/VC-33 (Fase 9): as perguntas do probe, testadas com um Claude FALSO (sem rede, sem custo).
// Cada pergunta é uma suposição que o sistema faz sobre a API; aqui se prova que o probe mede certo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PERGUNTAS, resumirErro } from "../src/probe/perguntas.ts";
import type { ClienteCru, ResultadoPergunta } from "../src/probe/perguntas.ts";

const MODELO = "claude-haiku-5-5";
const pergunta = (id: string) => PERGUNTAS.find((p) => p.id === id)!;

// Resposta de mentira do Claude com um texto (JSON) dentro.
const msg = (texto: string, extra: Record<string, unknown> = {}) => ({
  model: `${MODELO}-20261101`,
  stop_reason: "end_turn",
  content: [{ type: "text", text: texto }],
  ...extra,
});

class ErroDaApi extends Error {
  status: number;
  constructor(status: number, mensagem: string) {
    super(mensagem);
    this.status = status;
  }
}

// Cliente falso: cada chamada passa pela função `responder`, que o teste programa.
function cliente(responder: (corpo: Record<string, unknown>, n: number) => unknown): ClienteCru & { corpos: Record<string, unknown>[] } {
  const corpos: Record<string, unknown>[] = [];
  return {
    corpos,
    messages: {
      async create(corpo: unknown) {
        corpos.push(corpo as Record<string, unknown>);
        const r = responder(corpo as Record<string, unknown>, corpos.length);
        if (r instanceof Error) throw r;
        return r as ReturnType<ClienteCru["messages"]["create"]> extends Promise<infer T> ? T : never;
      },
    },
  };
}

const ctx = (c: ClienteCru) => ({ cliente: c, modelo: MODELO, prazoMs: 1000 });
const PROPOSTA_OK = JSON.stringify({ nextQuestion: "Como você tratou as falhas na fila?", done: false });

test("VC-32: as perguntas são P1 a P7, nesta ordem", () => {
  assert.deepEqual(PERGUNTAS.map((p) => p.id), ["P1", "P2", "P3", "P4", "P5", "P6", "P7"]);
  for (const p of PERGUNTAS) assert.ok(p.pergunta.length > 10, p.id);
});

test("VC-32: P1 passa quando o modelo pedido responde; falha quando responde outro", async () => {
  const ok = await pergunta("P1").rodar(ctx(cliente(() => msg("ok"))), []);
  assert.equal(ok.passou, true);
  assert.equal(ok.status, 200);
  assert.equal(ok.ms.length, 1);
  const outro = await pergunta("P1").rodar(ctx(cliente(() => msg("ok", { model: "claude-outro-1" }))), []);
  assert.equal(outro.passou, false);
  assert.match(outro.detalhe, /claude-outro-1/);
});

test("VC-32: P2 usa o pedido REAL do entrevistador, 3 vezes, e conta quantas passam no parseProposal", async () => {
  const c = cliente((_corpo, n) => msg(n === 2 ? '{"nextQuestion": 5}' : PROPOSTA_OK));
  const r = await pergunta("P2").rodar(ctx(c), []);
  assert.equal(c.corpos.length, 3);
  assert.equal(r.passou, false);
  assert.match(r.detalhe, /^2\/3/);
  assert.equal(r.ms.length, 3);
  const corpo = c.corpos[0];
  assert.deepEqual((corpo.output_config as { effort: string }).effort, "low");
  assert.match(String(corpo.system), /entrevistador/);
  const tudoOk = await pergunta("P2").rodar(ctx(cliente(() => msg(PROPOSTA_OK))), []);
  assert.equal(tudoOk.passou, true);
  assert.match(tudoOk.detalhe, /^3\/3/);
});

test("VC-32: P2 não conta o que a IA declara: só o que passa na conferência do harness", async () => {
  const mentira = JSON.stringify({ nextQuestion: "", done: "sim", isFollowUp: true, ok: true });
  const r = await pergunta("P2").rodar(ctx(cliente(() => msg(mentira))), []);
  assert.equal(r.passou, false);
  assert.match(r.detalhe, /^0\/3/);
});

test("VC-32: P3 usa o pedido REAL do avaliador e confere com o parseAvaliacao", async () => {
  // Monta uma avaliação válida copiando provas das respostas de mentira que o probe manda.
  const c = cliente((corpo) => {
    const user = String((corpo.messages as { content: string }[])[0].content);
    const trecho = user.match(/Construí uma API de pagamentos com filas/)?.[0] ?? "nada";
    const area = { nota: 4, evidencia: trecho };
    return msg(JSON.stringify({ technical_depth: area, problem_solving: area, communication: area, role_fit: area }));
  });
  const r = await pergunta("P3").rodar(ctx(c), []);
  assert.equal(r.passou, true, r.detalhe);
  assert.match(r.detalhe, /^3\/3/);
  const inventada = await pergunta("P3").rodar(
    ctx(cliente(() => msg(JSON.stringify({ technical_depth: { nota: 5, evidencia: "frase que ninguém disse" } })))),
    [],
  );
  assert.equal(inventada.passou, false);
});

test("VC-32: P4 faz uma chamada SÓ com effort low (sem formato) e passa quando a API aceita", async () => {
  const c = cliente(() => msg("ok"));
  const ok = await pergunta("P4").rodar(ctx(c), []);
  assert.equal(c.corpos.length, 1);
  assert.deepEqual(c.corpos[0].output_config, { effort: "low" });
  assert.equal(ok.passou, true);
  assert.equal(ok.status, 200);
  assert.equal(ok.ms.length, 1);
});

test("VC-32: P4 falha com o motivo quando a API recusa o effort", async () => {
  const r = await pergunta("P4").rodar(ctx(cliente(() => new ErroDaApi(400, "output_config.effort: not supported for this model"))), []);
  assert.equal(r.passou, false);
  assert.equal(r.status, 400);
  assert.match(r.detalhe, /effort/);
});

test("VC-32: P5 com 400 confirma a suposição; se aceitar temperature, registra 'suposição falsa'", async () => {
  const c = cliente(() => new ErroDaApi(400, "temperature is not supported for this model"));
  const recusou = await pergunta("P5").rodar(ctx(c), []);
  assert.equal(c.corpos[0].temperature, 0);
  assert.equal(recusou.passou, true);
  assert.equal(recusou.status, 400);
  const aceitou = await pergunta("P5").rodar(ctx(cliente(() => msg("ok"))), []);
  assert.equal(aceitou.passou, false);
  assert.match(aceitou.detalhe, /suposição falsa/);
  const outroErro = await pergunta("P5").rodar(ctx(cliente(() => new ErroDaApi(500, "erro do servidor"))), []);
  assert.equal(outroErro.passou, false);
  // Um 400 que NÃO fala de temperature (ex.: sem crédito) não prova nada sobre a suposição.
  const semCredito = await pergunta("P5").rodar(ctx(cliente(() => new ErroDaApi(400, "Your credit balance is too low to access the API"))), []);
  assert.equal(semCredito.passou, false);
  assert.match(semCredito.detalhe, /não fala de temperature/);
});

test("VC-32: P6 passa quando o corte por tamanho vira a falha tratada 'resposta cortada'", async () => {
  const c = cliente(() => msg('{"nextQ', { stop_reason: "max_tokens" }));
  const r = await pergunta("P6").rodar(ctx(c), []);
  assert.equal(c.corpos[0].max_tokens, 5);
  assert.equal(r.passou, true, r.detalhe);
  const naoCortou = await pergunta("P6").rodar(ctx(cliente(() => msg(PROPOSTA_OK))), []);
  assert.equal(naoCortou.passou, false);
});

test("VC-32: P6 olha o TIPO da falha, não o texto (reescrever a mensagem não dá falso alarme)", async () => {
  const P = "src/policy/claude.ts";
  const original = await import("node:fs").then((fs) => fs.readFileSync(P, "utf8"));
  assert.match(original, /tipo|"cortada"/, "o claude.ts marca o tipo da falha");
  // O P6 não pode procurar a palavra "cortada" na mensagem: tem que comparar o tipo.
  const probe = await import("node:fs").then((fs) => fs.readFileSync("src/probe/perguntas.ts", "utf8"));
  assert.doesNotMatch(probe, /\/cortada\/\.test/);
  assert.match(probe, /\.tipo === "cortada"/);
});

test("VC-32: P7 resume os tempos de P2 e P3 (mín, máx, média) e sempre passa", async () => {
  const base = { passou: true, detalhe: "", status: 200 };
  const r = await pergunta("P7").rodar(ctx(cliente(() => msg("x"))), [
    { id: "P2", pergunta: "", ...base, ms: [1000, 3000] },
    { id: "P3", pergunta: "", ...base, ms: [2000] },
  ]);
  assert.equal(r.passou, true);
  assert.match(r.detalhe, /mín 1000 ms/);
  assert.match(r.detalhe, /máx 3000 ms/);
  assert.match(r.detalhe, /média 2000 ms/);
  assert.match(r.detalhe, /3 chamadas/);
});

test("VC-32: P2 só guarda o tempo das chamadas que tiveram resposta (prazo estourado não é tempo da IA)", async () => {
  let n = 0;
  const c: ClienteCru = {
    messages: {
      create: () => {
        n++;
        return n === 2 ? new Promise(() => {}) : Promise.resolve(msg(PROPOSTA_OK));
      },
    },
  };
  const r = await pergunta("P2").rodar({ cliente: c, modelo: MODELO, prazoMs: 30 }, []);
  assert.equal(n, 3);
  assert.equal(r.ms.length, 2, "a chamada que estourou o prazo não entra nos tempos");
  assert.match(r.detalhe, /^2\/3/);
});

test("VC-32: P7 ignora o tempo de P2/P3 sem resposta (falha de rede não é tempo de chamada)", async () => {
  const r = await pergunta("P7").rodar(ctx(cliente(() => msg("x"))), [
    { id: "P2", pergunta: "", passou: false, detalhe: "", status: 0, ms: [1, 2, 3] },
    { id: "P3", pergunta: "", passou: true, detalhe: "", status: 200, ms: [4000] },
  ]);
  assert.match(r.detalhe, /mín 4000 ms/);
  assert.match(r.detalhe, /1 chamadas/);
  const nada = await pergunta("P7").rodar(ctx(cliente(() => msg("x"))), [
    { id: "P2", pergunta: "", passou: false, detalhe: "", status: 0, ms: [1] },
  ]);
  assert.match(nada.detalhe, /sem medidas/);
});

// O próprio teste corre contra 1 s: se o prazo do probe sumir, ele fica VERMELHO ("travou") em vez de
// travar ou só aparecer como "cancelado" (o node --test não conta cancelado como falha).
test("VC-32: chamada que não responde estoura o prazo e vira falha (status 0)", async () => {
  const travado: ClienteCru = { messages: { create: () => new Promise(() => {}) } };
  let relogio: ReturnType<typeof setTimeout> | undefined;
  const travou = new Promise<"travou">((ok) => (relogio = setTimeout(() => ok("travou"), 1000)));
  const r = await Promise.race([pergunta("P1").rodar({ cliente: travado, modelo: MODELO, prazoMs: 20 }, []), travou]);
  clearTimeout(relogio);
  assert.notEqual(r, "travou", "o probe não tem prazo: ficou esperando para sempre");
  if (r === "travou") return;
  assert.equal(r.passou, false);
  assert.equal(r.status, 0);
  assert.match(r.detalhe, /prazo/);
});

test("VC-33: resumirErro tira a chave e corta em 200 caracteres", () => {
  const antes = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "chave-sem-prefixo-123456789";
  try {
    const e = new ErroDaApi(401, `x-api-key sk-ant-api03-ABCdef_123-xyz e também chave-sem-prefixo-123456789 ${"y".repeat(500)}`);
    const r = resumirErro(e);
    assert.equal(r.status, 401);
    assert.ok(r.detalhe.length <= 200);
    assert.doesNotMatch(r.detalhe, /sk-ant-api03|chave-sem-prefixo/);
    assert.match(r.detalhe, /\[chave removida\]/);
    assert.deepEqual(resumirErro("texto solto"), { status: 0, detalhe: "texto solto" });
  } finally {
    if (antes === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = antes;
  }
});
