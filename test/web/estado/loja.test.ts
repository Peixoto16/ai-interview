// Fase 8: a "comanda" da tela. Guarda o estado, avisa quem assinou, e ninguém muda por fora.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarLoja, ESTADO_INICIAL } from "../../../web/src/estado/loja.js";

test("loja: o estado inicial é o combinado", () => {
  assert.deepEqual({ ...ESTADO_INICIAL }, {
    tela: "carregando",
    vagas: [],
    exigeConvite: true, // até o servidor dizer que não (VC-53)
    convite: "",
    vagaTitulo: null,
    sessionId: null,
    pergunta: null,
    rascunho: "",
    enviando: false,
    erro: null,
    resultado: null,
    tema: "claro",
    consultas: 0,
    voz: { ligada: false, fase: "parada", segundos: null, aviso: null, podeFalar: false, podeOuvir: false },
  });
});

test("loja: mudar junta o novo com o antigo e avisa cada assinante uma vez", () => {
  const loja = criarLoja(ESTADO_INICIAL);
  const vistos: unknown[] = [];
  loja.assinar((e: { tela: string; rascunho: string }) => vistos.push([e.tela, e.rascunho]));
  loja.mudar({ tela: "vagas" });
  loja.mudar({ rascunho: "oi" });
  assert.deepEqual(vistos, [["vagas", ""], ["vagas", "oi"]]);
  assert.equal(loja.ler().tela, "vagas");
});

test("loja: o que ler() devolve é congelado (não muda o guardado)", () => {
  const loja = criarLoja(ESTADO_INICIAL);
  const lido = loja.ler();
  assert.throws(() => {
    (lido as { tela: string }).tela = "resultado";
  });
  assert.throws(() => {
    (lido.vagas as unknown[]).push("x");
  });
  assert.equal(loja.ler().tela, "carregando");
  assert.equal(loja.ler().vagas.length, 0);
});

test("loja: cancelar a assinatura para de avisar", () => {
  const loja = criarLoja(ESTADO_INICIAL);
  let avisos = 0;
  const cancelar = loja.assinar(() => avisos++);
  loja.mudar({ tela: "vagas" });
  cancelar();
  loja.mudar({ tela: "entrevista" });
  assert.equal(avisos, 1);
});

test("loja: mexer no objeto passado para mudar depois não muda o guardado", () => {
  const loja = criarLoja(ESTADO_INICIAL);
  const vagas = [{ id: "a", titulo: "A", descricao: "" }];
  loja.mudar({ vagas });
  vagas.push({ id: "b", titulo: "B", descricao: "" });
  assert.equal(loja.ler().vagas.length, 1);
});
