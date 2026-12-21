// A API em CAMADAS (Fase 7): router → controller → service → store, com os models no meio.
// Cada camada testada sozinha, e testes de "estrutura" que provam quem pode conhecer quem.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lerComecar, lerResposta, LIMITE_RESPOSTA } from "../src/api/models/pedidos.ts";
import { resultadoVisivel } from "../src/api/models/respostas.ts";
import { SessaoNaoEncontrada, EntrevistaEncerrada, SessaoOcupada, ServidorCheio, VagaDesconhecida } from "../src/api/models/erros.ts";
import { criarServicoDeEntrevista } from "../src/api/services/entrevista.service.ts";
import type { DepsDoServico } from "../src/api/services/entrevista.service.ts";
import { storeNaMemoria } from "../src/store/sessoes.ts";
import { registroDa, comecarSessao } from "../src/loop/passo.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { DIMENSIONS } from "../src/harness/types.ts";
import type { LlmCall } from "../src/llm/types.ts";
import { vaga, resposta, claudeBom, orcamentoLivre, contasLivres } from "./apoio.ts";

// ---- models: o formato do que entra ----

test("models: lerComecar aceita só {vagaId: texto}", () => {
  assert.deepEqual(lerComecar('{"vagaId":"backend"}'), { ok: true, dado: { vagaId: "backend" } });
  for (const ruim of ["{x", "[]", "null", "", '{"vagaId":5}', "{}", '{"vagaId":"backend","contaId":2}', '{"vagaId":"b","sessionId":"x"}']) {
    assert.equal(lerComecar(ruim).ok, false, ruim);
  }
});

test("models: lerResposta aceita só {resposta: texto não vazio de até 4000}", () => {
  assert.deepEqual(lerResposta('{"resposta":"oi"}'), { ok: true, dado: { resposta: "oi" } });
  assert.equal(lerResposta(JSON.stringify({ resposta: "x".repeat(LIMITE_RESPOSTA) })).ok, true);
  for (const ruim of ['{"resposta":"  "}', '{"resposta":1}', JSON.stringify({ resposta: "x".repeat(LIMITE_RESPOSTA + 1) }), '{"resposta":"a","b":1}']) {
    assert.equal(lerResposta(ruim).ok, false, ruim.slice(0, 40));
  }
});

test("models: resultadoVisivel mostra só nota final, notas por área, revisão humana e o feedback verificado", () => {
  const s = registroDa(comecarSessao(vaga, DEFAULT_CONFIG, "fake"));
  assert.deepEqual(Object.keys(resultadoVisivel(s)).sort(), ["feedback", "finalScore", "notas", "revisaoHumana"]);
  assert.equal(resultadoVisivel(s).feedback, null); // sem feedback gravado → null
  assert.equal(resultadoVisivel(s).revisaoHumana, true); // sem nota → revisão
});

test("models: se faltar a nota de alguma das 4 áreas, notas = null e vai para revisão humana", () => {
  const base = registroDa(comecarSessao(vaga, DEFAULT_CONFIG, "fake"));
  const tres = DIMENSIONS.slice(0, 3).map((d) => ({ dimension: d, score: 4 }));
  const r = { ...base, dimensionScores: tres, result: { ...base.result, finalScore: 80, flags: [], incomplete: false } } as typeof base;
  const v = resultadoVisivel(r);
  assert.equal(v.notas, null);
  assert.equal(v.revisaoHumana, true);
  assert.ok(!JSON.stringify(v).includes("undefined"));
});

// ---- service: o "como" da entrevista, sem HTTP ----

function deps(extra: Partial<DepsDoServico> = {}): DepsDoServico {
  return { store: storeNaMemoria(), vagas: new Map([["backend", vaga]]), call: claudeBom(), config: DEFAULT_CONFIG, model: "fake", contas: contasLivres, orcamento: orcamentoLivre, ...extra };
}

test("service: começar, responder e ver (sem nenhum status HTTP)", async () => {
  const sv = criarServicoDeEntrevista(deps());
  const { sessionId, pergunta } = await sv.comecar("backend", 1);
  assert.equal(pergunta, vaga.openingQuestion);
  assert.deepEqual(await sv.ver(sessionId, 1), { encerrada: false, pergunta });
  const r = await sv.responder(sessionId, resposta(0), 1);
  assert.ok("pergunta" in r && typeof r.pergunta === "string");
});

test("service: cada problema vira um ERRO COM NOME (quem traduz para HTTP é o controller)", async () => {
  const sv = criarServicoDeEntrevista(deps({ store: storeNaMemoria({ limite: 1 }) }));
  await assert.rejects(sv.comecar("inventada", 1), VagaDesconhecida);
  const { sessionId } = await sv.comecar("backend", 1);
  await assert.rejects(sv.comecar("backend", 1), ServidorCheio);
  await assert.rejects(sv.responder("00000000-0000-4000-8000-000000000000", "oi", 1), SessaoNaoEncontrada);
  await assert.rejects(sv.ver("00000000-0000-4000-8000-000000000000", 1), SessaoNaoEncontrada);
  for (let i = 0; i < 20 && !(await sv.ver(sessionId, 1)).encerrada; i++) await sv.responder(sessionId, resposta(i), 1);
  await assert.rejects(sv.responder(sessionId, "mais", 1), EntrevistaEncerrada);
});

test("service: listarVagas devolve só id, titulo e descricao (sem HTTP)", () => {
  assert.deepEqual(criarServicoDeEntrevista(deps()).listarVagas(), [{ id: "backend", titulo: vaga.titulo, descricao: vaga.descricao }]);
});

test("service: segunda resposta ao mesmo tempo → SessaoOcupada", async () => {
  let soltar!: () => void;
  const espera = new Promise<void>((r) => (soltar = r));
  const lenta: LlmCall = async () => {
    await espera;
    return { saida: { nextQuestion: "Outra pergunta?", done: false }, modelo: "x" };
  };
  const sv = criarServicoDeEntrevista(deps({ call: lenta }));
  const { sessionId } = await sv.comecar("backend", 1);
  const primeira = sv.responder(sessionId, "primeira", 1);
  await assert.rejects(sv.responder(sessionId, "segunda", 1), SessaoOcupada);
  soltar();
  await primeira;
});

// ---- estrutura: quem pode conhecer quem ----

const fonte = (arq: string) =>
  readFileSync(new URL(`../src/api/${arq}`, import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//")) // comentários podem explicar HTTP à vontade
    .join("\n");

test("estrutura: o service NÃO conhece HTTP (sem status, sem Pedido/Resposta)", () => {
  for (const s of ["entrevista", "conta"]) {
    const sv = fonte(`services/${s}.service.ts`);
    assert.doesNotMatch(sv, /\bstatus\b|\b[45]\d\d\b|Pedido|Resposta\b|node:http|[Cc]ookie/, s);
  }
});

test("estrutura: o controller NÃO mexe no laço nem no store (só fala com o service)", () => {
  for (const c of ["sessoes", "contas"]) assert.doesNotMatch(fonte(`controllers/${c}.controller.ts`), /loop\/|store\/|harness\/|darPasso|applyTurn/, c);
});

test("estrutura: o router só escolhe o controller (não chama service nem store)", () => {
  const rt = fonte("router.ts");
  assert.doesNotMatch(rt, /services\/|store\/|loop\/|harness\//);
});

test("estrutura: os models não importam nada de fora da API (são só formatos)", () => {
  for (const m of ["models/pedidos.ts", "models/erros.ts"]) assert.doesNotMatch(fonte(m), /from "\.\.\/\.\.\/(loop|store|llm)/, m);
});

// ---- Fase 10: o feedback que o candidato vê ----

const AREA_FB = { bom: "Explicou bem.", melhorar: "Faltou exemplo.", citacao: "API de pagamentos com filas", dica: "Use um exemplo." };
const comNota = () => {
  const base = registroDa(comecarSessao(vaga, DEFAULT_CONFIG, "fake"));
  return {
    ...base,
    dimensionScores: DIMENSIONS.map((d) => ({ dimension: d, score: 4 })),
    result: { ...base.result, finalScore: 75, flags: [], incomplete: false },
  } as typeof base;
};

test("VC-35: com feedback verificado, o candidato vê as 4 áreas na ordem, só com os 4 campos", () => {
  const r = comNota();
  const comFb = {
    ...r,
    meta: {
      ...r.meta,
      feedback: { promptVersion: "orientador-v1", modelo: "x", bruto: { segredo: "bruto" }, texto: Object.fromEntries(DIMENSIONS.map((d) => [d, AREA_FB])) as never },
    },
  };
  const v = resultadoVisivel(comFb);
  assert.deepEqual(v.feedback?.map((f) => f.area), [...DIMENSIONS]);
  assert.deepEqual(Object.keys(v.feedback![0]).sort(), ["area", "bom", "citacao", "dica", "melhorar"]);
  const tudo = JSON.stringify(v);
  for (const proibido of ["segredo", "bruto", "orientador-v1", "promptVersion", "modelo"]) assert.ok(!tudo.includes(proibido), `vazou: ${proibido}`);
});

test("VC-35: feedback recusado (só motivo) ou sem nota → feedback: null", () => {
  const r = comNota();
  const recusado = { ...r, meta: { ...r.meta, feedback: { promptVersion: "orientador-v1", motivo: "feedback.communication.citacao: inventada" } } };
  assert.equal(resultadoVisivel(recusado).feedback, null);
  assert.ok(!JSON.stringify(resultadoVisivel(recusado)).includes("inventada"));
  const semNota = { ...recusado, result: { ...r.result, finalScore: null }, meta: { ...r.meta, feedback: { promptVersion: "x", texto: Object.fromEntries(DIMENSIONS.map((d) => [d, AREA_FB])) as never } } };
  assert.equal(resultadoVisivel(semNota).feedback, null, "sem nota não mostra feedback");
});

test("VC-35: com bandeira, o feedback NÃO aparece, mesmo se estiver gravado (segundo cadeado)", () => {
  const r = comNota();
  const comBandeira = {
    ...r,
    result: { ...r.result, flags: [{ turn: 1, patterns: ["pedido-de-nota"] }] },
    meta: { ...r.meta, feedback: { promptVersion: "orientador-v1", texto: Object.fromEntries(DIMENSIONS.map((d) => [d, AREA_FB])) as never } },
  } as typeof r;
  assert.equal(resultadoVisivel(comBandeira).feedback, null);
});

// ---- Revisão da etapa B (I1): o GET não pode mostrar o resultado ANTIGO enquanto a nota é salva ----

test("VC-25/VC-36: ver() durante a avaliação nunca devolve o registro antigo como resultado final", async () => {
  const base = storeNaMemoria();
  let atrasarLer = false;
  let abrirLer!: () => void;
  const portaoDoLer = new Promise<void>((r) => (abrirLer = r));
  // Um banco "lento": lê a linha NA HORA, mas só entrega depois que o portão abrir.
  const store = {
    ...base,
    ler: async (id: string) => {
      const lido = await base.ler(id);
      if (atrasarLer) await portaoDoLer;
      return lido;
    },
  };
  let chegouNoFim!: () => void;
  const fim = new Promise<void>((r) => (chegouNoFim = r));
  let soltarAvaliacao!: () => void;
  const avaliacao = new Promise<void>((r) => (soltarAvaliacao = r));
  const sv = criarServicoDeEntrevista(
    deps({
      store,
      aoEncerrar: async (s) => {
        chegouNoFim();
        await avaliacao;
        const r = registroDa(s);
        return { ...r, dimensionScores: DIMENSIONS.map((d) => ({ dimension: d, score: 4 })), result: { ...r.result, finalScore: 77 } };
      },
    }),
  );
  const { sessionId } = await sv.comecar("backend", 1);
  let ultima: Promise<unknown> | undefined;
  for (let i = 0; i < 20 && !ultima; i++) {
    const p = sv.responder(sessionId, resposta(i), 1);
    if ((await Promise.race([p.then(() => "seguiu"), fim.then(() => "fim")])) === "fim") ultima = p;
  }
  assert.ok(ultima, "chegou na avaliação");

  atrasarLer = true;
  const vendo = sv.ver(sessionId, 1); // lê a linha de ANTES da nota (ainda avaliando)
  soltarAvaliacao(); // a nota é salva e a trava é solta enquanto o ver espera o banco
  await ultima;
  abrirLer();
  const r = await vendo;
  assert.ok(
    "avaliando" in r || ("resultado" in r && r.resultado.finalScore === 77),
    `mostrou o registro antigo: ${JSON.stringify(r)}`,
  );
});
