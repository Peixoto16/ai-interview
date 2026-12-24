// Etapa A (VC-53): o controlador da conta: entrar, criar, sair. A senha passa por ele e não fica em lugar nenhum.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarControladorDaConta } from "../../../web/src/controlador/conta.controlador.js";
import { criarLoja, ESTADO_INICIAL } from "../../../web/src/estado/loja.js";

type R = { status: number; corpo: unknown };
const SENHA = "segredo-da-ana";

function montar(respostas: R[], estado = {}) {
  const chamadas: unknown[][] = [];
  const log: string[] = [];
  const loja = criarLoja({ ...ESTADO_INICIAL, tela: "conta", ...estado });
  const vistos: string[] = [];
  loja.assinar((e: unknown) => vistos.push(JSON.stringify(e)));
  const responder = (nome: string) => async (dados?: unknown) => {
    chamadas.push([nome, dados]);
    return respostas.shift()!;
  };
  const ct = criarControladorDaConta({
    api: { entrar: responder("entrar"), criar: responder("criar"), sair: responder("sair") },
    loja,
    navegador: { limparHash: () => log.push("limpar") },
    continuar: async () => void log.push("continuar"),
  });
  return { ct, loja, chamadas, log, vistos };
}

test("VC-53: entrar guarda o nome e segue; a senha nunca passa pela loja", async () => {
  const m = montar([{ status: 200, corpo: { nome: "Ana" } }], { erro: "antigo" });
  await m.ct.entrar({ email: "ana@x.com", senha: SENHA });
  assert.deepEqual(m.chamadas, [["entrar", { email: "ana@x.com", senha: SENHA }]]);
  assert.deepEqual([m.loja.ler().nomeDaConta, m.loja.ler().erro, m.loja.ler().enviando], ["Ana", null, false]);
  assert.deepEqual(m.log, ["continuar"]);
  assert.ok(!m.vistos.join().includes(SENHA));
});

test("VC-53: criar conta já entra; recusa mostra a frase do servidor e fica na tela", async () => {
  const m = montar([{ status: 409, corpo: { erro: "já existe uma conta com este e-mail" } }, { status: 201, corpo: { nome: "Ana" } }]);
  const dados = { nome: "Ana", email: "ana@x.com", senha: SENHA };
  await m.ct.criarConta(dados);
  assert.deepEqual([m.loja.ler().tela, m.loja.ler().erro, m.loja.ler().enviando, m.log.length], ["conta", "já existe uma conta com este e-mail", false, 0]);
  await m.ct.criarConta(dados);
  assert.deepEqual(m.log, ["continuar"]);
});

test("VC-53: senha errada, servidor fora e resposta estranha: aviso, e continua fora", async () => {
  for (const r of [{ status: 401, corpo: { erro: "e-mail ou senha incorretos" } }, { status: 0, corpo: null }, { status: 200, corpo: {} }]) {
    const m = montar([r]);
    await m.ct.entrar({ email: "ana@x.com", senha: SENHA });
    assert.ok(m.loja.ler().erro);
    assert.deepEqual([m.loja.ler().nomeDaConta, m.loja.ler().enviando, m.log.length], [null, false, 0]);
  }
});

test("VC-53: clique duplo em Entrar manda um pedido só", async () => {
  const m = montar([{ status: 200, corpo: { nome: "Ana" } }]);
  const d = { email: "ana@x.com", senha: SENHA };
  await Promise.all([m.ct.entrar(d), m.ct.entrar(d)]);
  assert.equal(m.chamadas.length, 1);
});

test("VC-53: sair limpa tudo o que era da pessoa, inclusive o endereço", async () => {
  const m = montar([{ status: 200, corpo: {} }], {
    tela: "resultado", nomeDaConta: "Ana", sessionId: "x", rascunho: "texto", pergunta: "Q", vagaTitulo: "V",
    resultado: { nota: "78", areas: null, revisaoHumana: false },
  });
  await m.ct.sair();
  const { voz: _v, tema: _t, ...e } = m.loja.ler();
  const { voz: _v2, tema: _t2, ...inicial } = ESTADO_INICIAL;
  assert.deepEqual(e, { ...inicial, tela: "conta" });
  assert.deepEqual(m.log, ["limpar"]);
});

test("VC-53: se sair falhar, avisa e não finge que saiu", async () => {
  const m = montar([{ status: 0, corpo: null }], { tela: "vagas", nomeDaConta: "Ana" });
  await m.ct.sair();
  assert.deepEqual([m.loja.ler().tela, m.loja.ler().nomeDaConta, m.loja.ler().enviando], ["vagas", "Ana", false]);
  assert.ok(m.loja.ler().erro);
});

test("VC-53: trocar entre Entrar e Criar conta apaga o aviso antigo", () => {
  const m = montar([], { erro: "x" });
  m.ct.trocarModo();
  assert.deepEqual([m.loja.ler().modoDaConta, m.loja.ler().erro], ["criar", null]);
  m.ct.trocarModo();
  assert.equal(m.loja.ler().modoDaConta, "entrar");
});

test("VC-53 (5.4): depois do 201, o botão segue desligado até a tela trocar (um 2º clique não manda outro cadastro)", async () => {
  const loja = criarLoja({ ...ESTADO_INICIAL, tela: "conta" });
  let pedidos = 0;
  let enviandoDurante: boolean | undefined;
  const dados = { nome: "Ana", email: "ana@x.com", senha: SENHA };
  const ct = criarControladorDaConta({
    api: { entrar: async () => ({ status: 500, corpo: null }), criar: async () => (pedidos++, { status: 201, corpo: { nome: "Ana" } }), sair: async () => ({ status: 200, corpo: {} }) },
    loja,
    navegador: { limparHash: () => {} },
    continuar: async () => {
      if (enviandoDurante !== undefined) return;
      enviandoDurante = loja.ler().enviando;
      await ct.criarConta(dados); // o 2º clique (um só), enquanto a tela ainda troca
    },
  });
  await ct.criarConta(dados);
  assert.deepEqual([enviandoDurante, pedidos, loja.ler().enviando], [true, 1, false]);
});
