// VC-53 (etapa A): quando o botão Começar fica ligado. Quem confere o código é o servidor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { podeComecar, LIMITE_CONVITE } from "../../../web/src/dominio/convite.js";
import { LIMITE_CONVITE as LIMITE_DO_SERVIDOR } from "../../../src/api/models/pedidos.ts";

test("VC-53: com convite exigido, só começa com algo escrito; sem exigir, sempre", () => {
  const e = { exigeConvite: true, convite: "", enviando: false };
  assert.equal(podeComecar(e), false);
  assert.equal(podeComecar({ ...e, convite: "   " }), false);
  assert.equal(podeComecar({ ...e, convite: "7K2P" }), true, "a tela não julga o código: manda e o servidor diz");
  assert.equal(podeComecar({ ...e, exigeConvite: false }), true);
  assert.equal(podeComecar({ ...e, convite: "7K2P", enviando: true }), false);
});

test("VC-53: o limite da tela é o mesmo do servidor", () => {
  assert.equal(LIMITE_CONVITE, LIMITE_DO_SERVIDOR);
});
