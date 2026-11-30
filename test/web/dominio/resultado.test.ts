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
  });
});

test("resultado: sem nota e sem áreas vira 'sem nota' com revisão humana", () => {
  assert.deepEqual(resultadoNaTela({ finalScore: null, notas: null, revisaoHumana: true }), {
    nota: "sem nota",
    areas: null,
    revisaoHumana: true,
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
