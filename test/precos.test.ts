// Etapa A (VC-50, VC-51): as contas de dinheiro. Funções puras, em micro-dólares inteiros
// (US$ 1 = 1.000.000), sempre arredondando para CIMA: na dúvida, o teto conta a mais, nunca a menos.
import { test } from "node:test";
import assert from "node:assert/strict";
import { precoDe, custoMicro, reservaMicro, diaDe } from "../src/gasto/precos.ts";
import { MODELO_PADRAO } from "../src/policy/claude.ts";

const haiku = precoDe("claude-haiku-5-5");

test("VC-51: custo em micro-dólares, arredondado para cima, com o preço de pedido longo", () => {
  assert.equal(custoMicro(haiku, { entrada: 100_000, saida: 1000 }), 10_500); // 100 mil ainda é o preço normal
  assert.equal(custoMicro(haiku, { entrada: 100_001, saida: 1000 }), 52_501); // passou: a outra faixa, para tudo
  assert.equal(custoMicro(haiku, { entrada: 1, saida: 0 }), 1);
  assert.equal(custoMicro(haiku, { entrada: 70, saida: 0 }), 7); // sem sobra de conta quebrada (0,1 × 70 = 7,000000000000001)
  assert.equal(custoMicro(haiku, { entrada: 0, saida: 0 }), 0);
});

test("VC-51: os modelos maiores custam o preço deles", () => {
  assert.equal(custoMicro(precoDe("claude-sonnet-5-5"), { entrada: 1000, saida: 1000 }), 12_000);
  assert.equal(custoMicro(precoDe("claude-opus-5-5"), { entrada: 1000, saida: 1000 }), 24_000);
});

test("VC-51: a reserva nunca é menor que o custo possível (um byte nunca vira mais de um token)", () => {
  const req = { system: "é", user: "abc", schema: {}, maxTokens: 4000 };
  // 2 + 3 bytes, mais os 2 de "{}", mais 1000 de folga; e a saída inteira
  assert.equal(reservaMicro(haiku, req), custoMicro(haiku, { entrada: 1007, saida: 4000 }));
});

test("VC-51: modelo sem preço é erro; o modelo padrão tem preço", () => {
  for (const m of ["claude-inventado", "__proto__", "constructor", ""]) assert.throws(() => precoDe(m), /sem preço/);
  assert.ok(precoDe(MODELO_PADRAO));
});

test("VC-50: o dia vira à meia-noite de São Paulo", () => {
  assert.equal(diaDe(Date.parse("2026-12-19T02:59:59Z")), "2026-12-18");
  assert.equal(diaDe(Date.parse("2026-12-19T03:00:00Z")), "2026-12-19");
  assert.equal(diaDe(Date.parse("2027-01-05T12:00:00Z")), "2027-01-05"); // sempre com dois dígitos
});
