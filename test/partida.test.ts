// Revisão da etapa C (M2): quando o Render acorda, o Neon também está dormindo. Ligar tenta mais de uma vez.
import { test } from "node:test";
import assert from "node:assert/strict";
import { prepararComInsistencia } from "../src/store/postgres.ts";

test("Revisão (M2): o banco falha na 1ª tentativa e responde na 2ª → liga, e avisa a espera", async () => {
  let vezes = 0;
  const avisos: number[] = [];
  await prepararComInsistencia(async () => { if (++vezes === 1) throw new Error("acordando"); }, { esperasMs: [1, 1], aoEsperar: (n) => avisos.push(n) });
  assert.deepEqual([vezes, avisos], [2, [1]]);
});

test("Revisão (M2): o banco nunca responde → desiste depois de 3 tentativas e lança o último erro", async () => {
  let vezes = 0;
  await assert.rejects(prepararComInsistencia(async () => { vezes++; throw new Error(`falha ${vezes}`); }, { esperasMs: [1, 1] }), /falha 3/);
  assert.equal(vezes, 3);
});
