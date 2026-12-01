// VC-25/VC-30 (Fase 8): o resultado em texto para a tela (nota, áreas, revisão humana).
import { test } from "node:test";
import assert from "node:assert/strict";
import { resultadoNaTela } from "../../../web/src/dominio/resultado.js";

const notas = { technical_depth: 4, problem_solving: 4, communication: 3, role_fit: 5 };

test("resultado: nota final e as 4 áreas na ordem, com nomes em português", () => {
  assert.deepEqual(resultadoNaTela({ finalScore: 78, notas, revisaoHumana: false }), {
    nota: "78 de 100",
    areas: [
      { nome: "Profundidade técnica", nota: 4 },
      { nome: "Resolução de problemas", nota: 4 },
      { nome: "Comunicação", nota: 3 },
      { nome: "Aderência à vaga", nota: 5 },
    ],
    revisaoHumana: false,
    feedback: null,
  });
});

test("resultado: sem nota e sem áreas vira 'sem nota' com revisão humana", () => {
  assert.deepEqual(resultadoNaTela({ finalScore: null, notas: null, revisaoHumana: true }), {
    nota: "sem nota",
    areas: null,
    revisaoHumana: true,
    feedback: null,
  });
});

test("resultado: formato errado lança (dado do servidor é conferido)", () => {
  const ruins = [
    null,
    {},
    { finalScore: "78", notas, revisaoHumana: false },
    { finalScore: 78, notas: { technical_depth: 4 }, revisaoHumana: false },
    { finalScore: 78, notas: { ...notas, role_fit: "5" }, revisaoHumana: false },
    { finalScore: 78, notas, revisaoHumana: "não" },
  ];
  for (const ruim of ruins) assert.throws(() => resultadoNaTela(ruim), Error, JSON.stringify(ruim));
});

// ---- Fase 10: o feedback do orientador na tela ----

const AREA_FB = { bom: "Explicou bem a fila.", melhorar: "Faltou exemplo.", citacao: "API de pagamentos com filas", dica: "Use um exemplo." };
const FEEDBACK = ["technical_depth", "problem_solving", "communication", "role_fit"].map((area) => ({ area, ...AREA_FB }));

test("VC-35: lê o feedback das 4 áreas, na ordem, com o nome em português e a nota da área", () => {
  const r = resultadoNaTela({ finalScore: 78, notas, revisaoHumana: false, feedback: FEEDBACK });
  assert.deepEqual(r.feedback?.map((f) => [f.nome, f.nota]), [
    ["Profundidade técnica", 4],
    ["Resolução de problemas", 4],
    ["Comunicação", 3],
    ["Aderência à vaga", 5],
  ]);
  assert.deepEqual(r.feedback?.[2], { nome: "Comunicação", nota: 3, ...AREA_FB });
});

test("VC-35: feedback torto vira null e a nota continua (nunca quebra a tela de resultado)", () => {
  const tortos = [
    FEEDBACK.slice(0, 3), // faltando uma área
    FEEDBACK.map((f, i) => (i === 1 ? { ...f, dica: 5 } : f)), // campo que não é texto
    FEEDBACK.map((f, i) => (i === 0 ? { ...f, area: "salario" } : f)), // área desconhecida
    "texto",
    [null, null, null, null],
  ];
  for (const fb of tortos) {
    const r = resultadoNaTela({ finalScore: 78, notas, revisaoHumana: false, feedback: fb });
    assert.equal(r.feedback, null, JSON.stringify(fb).slice(0, 60));
    assert.equal(r.nota, "78 de 100");
  }
});

test("VC-35: sem notas por área, o feedback não aparece", () => {
  assert.equal(resultadoNaTela({ finalScore: null, notas: null, revisaoHumana: true, feedback: FEEDBACK }).feedback, null);
});
