// VC-30 (Fase 8): o controlador orquestra (clique → api → estado) e NÃO decide a entrevista.
// A api e o navegador são falsos: o teste programa as respostas do servidor e confere o estado.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarControlador, MENSAGEM_JA_CHEGOU, MENSAGEM_DEMORANDO } from "../../../web/src/controlador/entrevista.controlador.js";
import { criarLoja, ESTADO_INICIAL } from "../../../web/src/estado/loja.js";

const ID = "3f1c2b9e-1d2a-4c3b-9e8f-0a1b2c3d4e5f";
const VAGAS = { vagas: [{ id: "backend", titulo: "Engenharia Backend", descricao: "APIs" }], exigeConvite: false };
const RESULTADO = {
  finalScore: 78,
  notas: { technical_depth: 4, problem_solving: 4, communication: 3, role_fit: 5 },
  revisaoHumana: false,
};

type R = { status: number; corpo: unknown };

// Api falsa: cada função devolve, em ordem, as respostas programadas; grava cada chamada.
function apiFalsa(prog: Partial<Record<"listarVagas" | "comecar" | "responder" | "ver", R[]>>) {
  const chamadas: string[] = [];
  const fila = (nome: keyof typeof prog) => async (...args: unknown[]) => {
    chamadas.push(`${nome}(${args.map((a) => JSON.stringify(a)).join(",")})`);
    const r = prog[nome]?.shift();
    if (!r) throw new Error(`resposta não programada para ${nome}`);
    return r;
  };
  return {
    chamadas,
    api: { listarVagas: fila("listarVagas"), comecar: fila("comecar"), responder: fila("responder"), ver: fila("ver") },
  };
}

function navegadorFalso() {
  const log: string[] = [];
  const agendados: { ms: number; fn: () => void }[] = [];
  return {
    log,
    agendados,
    navegador: {
      gravarHash: (h: string) => log.push(`hash:${h}`),
      limparHash: () => log.push("limpar"),
      salvarTema: (t: string) => log.push(`tema:${t}`),
      agendar: (ms: number, fn: () => void) => agendados.push({ ms, fn }),
    },
  };
}

function montar(prog: Parameters<typeof apiFalsa>[0]) {
  const a = apiFalsa(prog);
  const n = navegadorFalso();
  const loja = criarLoja(ESTADO_INICIAL);
  const ct = criarControlador({ api: a.api, loja, navegador: n.navegador });
  return { ct, loja, chamadas: a.chamadas, log: n.log, agendados: n.agendados };
}

// Deixa as promessas pendentes andarem (agendar → ver é assíncrono).
const andar = () => new Promise((r) => setImmediate(r));

test("VC-30: começar grava #sessao= e mostra a 1a pergunta que o servidor mandou", async () => {
  const m = montar({ listarVagas: [{ status: 200, corpo: VAGAS }], comecar: [{ status: 201, corpo: { sessionId: ID, pergunta: "Conte de um sistema." } }] });
  await m.ct.iniciar("", null, false);
  assert.equal(m.loja.ler().tela, "vagas");
  await m.ct.comecar("backend");
  const e = m.loja.ler();
  assert.equal(e.tela, "entrevista");
  assert.equal(e.pergunta, "Conte de um sistema.");
  assert.equal(e.sessionId, ID);
  assert.equal(e.vagaTitulo, "Engenharia Backend");
  assert.deepEqual(m.log, [`hash:#sessao=${ID}`]);
});

test("VC-30: enviar duas vezes seguidas chama a api uma vez só", async () => {
  const m = montar({ ver: [{ status: 200, corpo: { encerrada: false, pergunta: "Q1" } }], responder: [{ status: 200, corpo: { pergunta: "Q2" } }] });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  m.ct.editar("minha resposta");
  const p1 = m.ct.enviar();
  const p2 = m.ct.enviar(); // clique duplo
  await Promise.all([p1, p2]);
  assert.equal(m.chamadas.filter((c) => c.startsWith("responder")).length, 1);
  assert.equal(m.loja.ler().pergunta, "Q2");
  assert.equal(m.loja.ler().rascunho, "");
  assert.equal(m.loja.ler().enviando, false);
});

test("VC-30: resposta vazia ou com 4001 caracteres não chama a api", async () => {
  const m = montar({ ver: [{ status: 200, corpo: { encerrada: false, pergunta: "Q1" } }] });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  for (const ruim of ["", "   ", "x".repeat(4001)]) {
    m.ct.editar(ruim);
    await m.ct.enviar();
  }
  assert.equal(m.chamadas.filter((c) => c.startsWith("responder")).length, 0);
});

test("VC-30: a tela só vai para o fim quando o servidor diz fim", async () => {
  const m = montar({
    ver: [
      { status: 200, corpo: { encerrada: false, pergunta: "Q1" } },
      { status: 200, corpo: { encerrada: true, resultado: RESULTADO } },
    ],
    responder: [
      { status: 200, corpo: { pergunta: "Q2" } },
      { status: 200, corpo: { fim: true } },
    ],
  });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  m.ct.editar("r1");
  await m.ct.enviar();
  assert.equal(m.loja.ler().tela, "entrevista");
  m.ct.editar("r2");
  await m.ct.enviar();
  const e = m.loja.ler();
  assert.equal(e.tela, "resultado");
  assert.deepEqual(e.resultado, {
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

test("VC-30: envio que falha (e a resposta NÃO chegou) mantém o rascunho, mostra a mensagem e solta o enviando", async () => {
  const casos: [R, string][] = [
    [{ status: 0, corpo: null }, "Sem conexão com o servidor. Tente de novo."],
    [{ status: 409, corpo: { erro: "a entrevista já terminou" } }, "a entrevista já terminou"],
    [{ status: 500, corpo: { erro: "x" } }, "Algo deu errado no servidor. Tente de novo."],
    [{ status: 200, corpo: { estranho: 1 } }, "O servidor respondeu algo inesperado. Tente de novo."],
  ];
  for (const [resposta, mensagem] of casos) {
    // O 2o `ver` é a tela conferindo com o servidor depois da falha: a pergunta ainda é a Q1.
    const q1: R = { status: 200, corpo: { encerrada: false, pergunta: "Q1" } };
    const m = montar({ ver: [q1, q1], responder: [resposta] });
    await m.ct.iniciar(`#sessao=${ID}`, null, false);
    m.ct.editar("texto que não pode sumir");
    await m.ct.enviar();
    const e = m.loja.ler();
    assert.equal(e.rascunho, "texto que não pode sumir", mensagem);
    assert.equal(e.erro, mensagem);
    assert.equal(e.enviando, false);
    assert.equal(e.tela, "entrevista");
    assert.equal(e.pergunta, "Q1");
  }
});

test("VC-30: o aviso de erro some na próxima ação que dá certo", async () => {
  const m = montar({
    ver: [{ status: 200, corpo: { encerrada: false, pergunta: "Q1" } }, { status: 200, corpo: { encerrada: false, pergunta: "Q1" } }],
    responder: [{ status: 0, corpo: null }, { status: 200, corpo: { pergunta: "Q2" } }],
  });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  m.ct.editar("r1");
  await m.ct.enviar();
  assert.notEqual(m.loja.ler().erro, null);
  await m.ct.enviar(); // tenta de novo
  assert.equal(m.loja.ler().erro, null);
  assert.equal(m.loja.ler().pergunta, "Q2");
});

test("VC-30: recarregar com #sessao= válido continua a entrevista (sem listar vagas)", async () => {
  const m = montar({ ver: [{ status: 200, corpo: { encerrada: false, pergunta: "Q3" } }] });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  assert.equal(m.loja.ler().tela, "entrevista");
  assert.equal(m.loja.ler().pergunta, "Q3");
  assert.deepEqual(m.chamadas, [`ver("${ID}")`]);
});

test("VC-30: #sessao= torto vai para a lista sem chamar ver", async () => {
  const m = montar({ listarVagas: [{ status: 200, corpo: VAGAS }] });
  await m.ct.iniciar("#sessao=../../etc", null, false);
  assert.equal(m.loja.ler().tela, "vagas");
  assert.deepEqual(m.chamadas, ["listarVagas()"]);
});

test("VC-30: sessão vencida (404) limpa o # e volta para a lista com aviso", async () => {
  const m = montar({ ver: [{ status: 404, corpo: { erro: "sessão não encontrada" } }], listarVagas: [{ status: 200, corpo: VAGAS }] });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  const e = m.loja.ler();
  assert.equal(e.tela, "vagas");
  assert.equal(e.sessionId, null);
  assert.equal(e.erro, "Esta entrevista não existe mais (ela vence depois de 30 min parada).");
  assert.ok(m.log.includes("limpar"));
  assert.equal(e.vagas.length, 1);
});

test("VC-30: avaliando consulta de novo a cada 2 s e para depois de 60", async () => {
  const avaliando: R = { status: 200, corpo: { encerrada: true, avaliando: true } };
  const m = montar({ ver: Array.from({ length: 61 }, () => avaliando) });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  assert.equal(m.loja.ler().tela, "avaliando");
  for (let i = 0; i < 60; i++) {
    assert.equal(m.agendados.length, i + 1, `consulta ${i}`);
    assert.equal(m.agendados[i].ms, 2000);
    m.agendados[i].fn();
    await andar();
  }
  assert.equal(m.agendados.length, 60, "parou de agendar");
  assert.equal(m.loja.ler().erro, MENSAGEM_DEMORANDO);
});

test("VC-30: consulta agendada não roda se a pessoa já saiu da sessão", async () => {
  const m = montar({ ver: [{ status: 200, corpo: { encerrada: true, avaliando: true } }], listarVagas: [{ status: 200, corpo: VAGAS }] });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  await m.ct.novaEntrevista();
  m.agendados[0].fn();
  await andar();
  assert.equal(m.chamadas.filter((c) => c.startsWith("ver")).length, 1);
  assert.equal(m.loja.ler().tela, "vagas");
});

test("tema: iniciar respeita o salvo; trocarTema salva e alterna", async () => {
  const m = montar({ listarVagas: [{ status: 200, corpo: VAGAS }] });
  await m.ct.iniciar("", "escuro", false);
  assert.equal(m.loja.ler().tema, "escuro");
  m.ct.trocarTema();
  assert.equal(m.loja.ler().tema, "claro");
  assert.deepEqual(m.log, ["tema:claro"]);
});

test("tema: sem escolha salva, segue o sistema", async () => {
  const m = montar({ listarVagas: [{ status: 200, corpo: VAGAS }] });
  await m.ct.iniciar("", null, true);
  assert.equal(m.loja.ler().tema, "escuro");
});

test("novaEntrevista limpa o #, o estado da sessão e lista as vagas", async () => {
  const m = montar({ ver: [{ status: 200, corpo: { encerrada: true, resultado: RESULTADO } }], listarVagas: [{ status: 200, corpo: VAGAS }] });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  assert.equal(m.loja.ler().tela, "resultado");
  await m.ct.novaEntrevista();
  const e = m.loja.ler();
  assert.equal(e.tela, "vagas");
  assert.equal(e.sessionId, null);
  assert.equal(e.resultado, null);
  assert.equal(e.pergunta, null);
  assert.ok(m.log.includes("limpar"));
});

test("VC-30: lista de vagas que falha mostra o aviso na própria lista", async () => {
  const m = montar({ listarVagas: [{ status: 0, corpo: null }] });
  await m.ct.iniciar("", null, false);
  assert.equal(m.loja.ler().tela, "vagas");
  assert.equal(m.loja.ler().erro, "Sem conexão com o servidor. Tente de novo.");
});

test("VC-30: começar que falha (503) fica na lista com o aviso", async () => {
  const m = montar({ listarVagas: [{ status: 200, corpo: VAGAS }], comecar: [{ status: 503, corpo: { erro: "cheio" } }] });
  await m.ct.iniciar("", null, false);
  await m.ct.comecar("backend");
  const e = m.loja.ler();
  assert.equal(e.tela, "vagas");
  assert.equal(e.erro, "O servidor está cheio agora. Tente em alguns minutos.");
  assert.equal(e.sessionId, null);
  assert.deepEqual(m.log, []);
});

// ---- Achados da revisão final: depois de uma falha, a tela confere com o servidor ----

test("VC-30: falha no envio, mas a resposta chegou: mostra a próxima pergunta e não reenvia o texto", async () => {
  const m = montar({
    ver: [
      { status: 200, corpo: { encerrada: false, pergunta: "Q3" } },
      { status: 200, corpo: { encerrada: false, pergunta: "Q4" } },
    ],
    responder: [{ status: 0, corpo: null }],
  });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  m.ct.editar("resposta da Q3");
  await m.ct.enviar();
  const e = m.loja.ler();
  assert.equal(e.pergunta, "Q4");
  assert.equal(e.rascunho, "", "o texto já foi gravado como resposta da Q3: não pode ir de novo para a Q4");
  assert.equal(e.erro, MENSAGEM_JA_CHEGOU);
  assert.equal(e.enviando, false);
  await m.ct.enviar(); // rascunho vazio: não chama a api
  assert.equal(m.chamadas.filter((c) => c.startsWith("responder")).length, 1);
});

test("VC-30: última resposta demorou (status 0) e a entrevista acabou: vai para o resultado", async () => {
  const m = montar({
    ver: [
      { status: 200, corpo: { encerrada: false, pergunta: "Q12" } },
      { status: 200, corpo: { encerrada: true, resultado: RESULTADO } },
    ],
    responder: [{ status: 0, corpo: null }],
  });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  m.ct.editar("última");
  await m.ct.enviar();
  const e = m.loja.ler();
  assert.equal(e.tela, "resultado");
  assert.equal(e.erro, null);
  assert.equal(e.rascunho, "");
});

test("VC-30: 409 porque a entrevista já acabou: vai para 'avaliando' e consulta a nota", async () => {
  const m = montar({
    ver: [
      { status: 200, corpo: { encerrada: false, pergunta: "Q12" } },
      { status: 200, corpo: { encerrada: true, avaliando: true } },
    ],
    responder: [{ status: 409, corpo: { erro: "a entrevista já terminou" } }],
  });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  m.ct.editar("última");
  await m.ct.enviar();
  assert.equal(m.loja.ler().tela, "avaliando");
  assert.equal(m.agendados.length, 1);
});

test("VC-30: sessão vencida ao enviar (404) limpa o # e volta para a lista com aviso", async () => {
  const m = montar({
    ver: [{ status: 200, corpo: { encerrada: false, pergunta: "Q1" } }, { status: 404, corpo: { erro: "sessão não encontrada" } }],
    responder: [{ status: 404, corpo: { erro: "sessão não encontrada" } }],
    listarVagas: [{ status: 200, corpo: VAGAS }],
  });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  m.ct.editar("escrevi por 40 minutos");
  await m.ct.enviar();
  const e = m.loja.ler();
  assert.equal(e.tela, "vagas");
  assert.equal(e.sessionId, null);
  assert.equal(e.erro, "Esta entrevista não existe mais (ela vence depois de 30 min parada).");
  assert.ok(m.log.includes("limpar"));
});

test("VC-30: falha no envio e a conferência também falha: mantém o texto e o aviso", async () => {
  const m = montar({ ver: [{ status: 200, corpo: { encerrada: false, pergunta: "Q1" } }, { status: 0, corpo: null }], responder: [{ status: 0, corpo: null }] });
  await m.ct.iniciar(`#sessao=${ID}`, null, false);
  m.ct.editar("não pode sumir");
  await m.ct.enviar();
  const e = m.loja.ler();
  assert.equal(e.rascunho, "não pode sumir");
  assert.equal(e.pergunta, "Q1");
  assert.equal(e.erro, "Sem conexão com o servidor. Tente de novo.");
  assert.equal(e.enviando, false);
});

// ---- etapa A (VC-53): o convite na tela ----

const COM_CONVITE = { status: 200, corpo: { ...VAGAS, exigeConvite: true } };
const COMECOU = { status: 201, corpo: { sessionId: ID, pergunta: "Q1" } };

test("VC-53: o convite digitado vai para a api; sem ele, a tela nem chama", async () => {
  const m = montar({ listarVagas: [COM_CONVITE], comecar: [COMECOU] });
  await m.ct.iniciar("", null, false);
  assert.equal(m.loja.ler().exigeConvite, true);
  await m.ct.comecar("backend");
  assert.deepEqual(m.chamadas, ["listarVagas()"]);
  m.ct.editarConvite("7k2p x9qm 40rd");
  await m.ct.comecar("backend");
  assert.equal(m.chamadas.at(-1), 'comecar("backend","7k2p x9qm 40rd")');
  assert.equal(m.loja.ler().tela, "entrevista");
});

test("VC-53: depois de começar, o endereço só tem #sessao=, e o convite não foi para o navegador", async () => {
  const m = montar({ listarVagas: [COM_CONVITE], comecar: [COMECOU] });
  await m.ct.iniciar("", null, false);
  m.ct.editarConvite("7K2P-X9QM-40RD");
  await m.ct.comecar("backend");
  assert.deepEqual(m.log, [`hash:#sessao=${ID}`]);
});

test("VC-53: sem o servidor exigir, o pedido vai sem convite, mesmo que haja texto guardado", async () => {
  const m = montar({ listarVagas: [{ status: 200, corpo: VAGAS }], comecar: [COMECOU] });
  await m.ct.iniciar("", null, false);
  m.ct.editarConvite("sobrou");
  await m.ct.comecar("backend");
  assert.doesNotMatch(m.chamadas.at(-1)!, /sobrou/);
});

test("VC-53: recusa (403, 429) mostra a frase do servidor, e o que foi digitado fica para corrigir", async () => {
  for (const [status, frase] of [[403, "convite inválido"], [403, "este convite já foi usado em todas as entrevistas dele"], [429, "as entrevistas de hoje acabaram, volte amanhã"]] as const) {
    const m = montar({ listarVagas: [COM_CONVITE], comecar: [{ status, corpo: { erro: frase } }] });
    await m.ct.iniciar("", null, false);
    m.ct.editarConvite("7K2P");
    await m.ct.comecar("backend");
    const e = m.loja.ler();
    assert.deepEqual([e.tela, e.erro, e.convite, e.enviando], ["vagas", frase, "7K2P", false]);
  }
});
