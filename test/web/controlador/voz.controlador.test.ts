// VC-41 a VC-45: a conversa falada. Voz, relógio e envio são falsos: o teste dita o que o
// "navegador" ouviu e faz o tempo andar, e confere o que a tela mostraria.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarControladorDeVoz } from "../../../web/src/controlador/voz.controlador.js";
import { criarLoja, ESTADO_INICIAL } from "../../../web/src/estado/loja.js";
import { tempoMaximoDaFala } from "../../../web/src/dominio/voz.js";

type Ouvinte = { aoAbrir(): void; aoTexto(t: string): void; aoErro(c: string): void; aoFim(): void };

function montar({ podeFalar = true, podeOuvir = true, abreNaHora = true } = {}) {
  let tempo = 0;
  let timers: { em: number; fn: () => void }[] = [];
  const avancar = (ms: number) => {
    const fim = tempo + ms;
    for (;;) {
      const prox = timers.filter((t) => t.em <= fim).sort((a, b) => a.em - b.em)[0];
      if (!prox) break;
      timers = timers.filter((t) => t !== prox);
      tempo = Math.max(tempo, prox.em);
      prox.fn();
    }
    tempo = Math.max(tempo, fim);
  };
  const dormir = (ms: number) => { tempo += ms; }; // o relógio salta e nenhum cronômetro toca no meio
  const log: string[] = [];
  const falas: (() => void)[] = [];
  const escutas: Ouvinte[] = [];
  let aberto = false;
  const voz = {
    podeFalar, podeOuvir,
    falar(t: string, fim: () => void) { assert.equal(aberto, false, "falou com o microfone aberto"); log.push(`fala:${t}`); falas.push(fim); },
    calar() { log.push("calar"); },
    ouvir(o: Ouvinte) { aberto = true; log.push("ouvir"); escutas.push(o); if (abreNaHora) o.aoAbrir(); },
    parar() { log.push("parar"); },
    cancelar() { aberto = false; },
  };
  const loja = criarLoja({ ...ESTADO_INICIAL, tela: "entrevista", sessionId: "s", pergunta: "Q1" });
  const enviados: string[] = [];
  const entrevista = {
    editar: (texto: string) => loja.mudar({ rascunho: texto }),
    enviar: () => { enviados.push(loja.ler().rascunho); loja.mudar({ enviando: true }); },
  };
  const ct = criarControladorDeVoz({ loja, voz, entrevista, agendar: (ms: number, fn: () => void) => void timers.push({ em: tempo + ms, fn }), agora: () => tempo });
  ct.iniciar();
  return {
    ct, loja, log, falas, escutas, enviados, avancar, dormir,
    v: () => loja.ler().voz,
    ultima: () => escutas[escutas.length - 1],
    proxima: (pergunta: string) => loja.mudar({ pergunta, rascunho: "", enviando: false, erro: null }),
    ouvindo() { ct.ligar(); falas[falas.length - 1](); avancar(500); }, // passa a proteção do clique duplo
  };
}
const quantos = (log: string[], x: string) => log.filter((l) => l === x).length;

test("VC-41: desligada, pergunta nova não fala nem ouve; o suporte aparece na loja", () => {
  const m = montar({ podeOuvir: false });
  m.proxima("Q2");
  assert.deepEqual(m.log, []);
  assert.equal(m.v().podeFalar, true);
  assert.equal(m.v().podeOuvir, false);
});

test("VC-42: lê a pergunta e só abre o microfone quando a leitura termina", () => {
  const m = montar();
  m.ct.ligar();
  assert.equal(m.v().fase, "falando");
  assert.ok(m.log.includes("fala:Q1"));
  assert.equal(m.escutas.length, 0);
  m.falas[0]();
  assert.equal(m.v().fase, "ouvindo");
  m.falas[0](); // aviso repetido não abre outro
  m.avancar(60000);
  assert.equal(m.escutas.length, 1);
});

test("VC-42: sem o aviso de fim, o tempo máximo cala a leitura e abre o microfone", () => {
  const m = montar();
  m.ct.ligar();
  m.avancar(tempoMaximoDaFala("Q1") - 1);
  assert.equal(m.escutas.length, 0);
  m.avancar(1);
  assert.equal(m.escutas.length, 1);
  assert.ok(m.log.lastIndexOf("calar") > m.log.indexOf("fala:Q1"));
  m.falas[0](); // o aviso atrasado não abre outro
  assert.equal(m.escutas.length, 1);
});

test("VC-42: sem boca, abre o microfone direto; sem ouvido, lê e fica parada", () => {
  const a = montar({ podeFalar: false });
  a.ct.ligar();
  assert.equal(a.v().fase, "ouvindo");
  const b = montar({ podeOuvir: false });
  b.ouvindo();
  assert.equal(b.v().fase, "parada");
  assert.equal(b.escutas.length, 0);
});

test("VC-42: 'Responder agora' interrompe a leitura e abre o microfone", () => {
  const m = montar();
  m.ct.ligar();
  m.ct.ouvirAgora();
  assert.equal(m.v().fase, "ouvindo");
  m.falas[0]();
  assert.equal(m.escutas.length, 1);
});

test("VC-43: o ditado entra no rascunho depois do texto que já estava", () => {
  const m = montar();
  m.loja.mudar({ rascunho: "Na empresa" });
  m.ouvindo();
  m.ultima().aoTexto("usei");
  m.ultima().aoTexto("usei Kafka");
  assert.equal(m.loja.ler().rascunho, "Na empresa usei Kafka");
});

test("VC-43: texto atrasado, depois do envio, não cai na pergunta seguinte", () => {
  const m = montar();
  m.ouvindo();
  const velha = m.ultima();
  velha.aoTexto("resposta 1");
  m.ct.terminei(); velha.aoFim();
  m.proxima("Q2");
  velha.aoTexto("resposta 1 atrasada"); velha.aoErro("network"); velha.aoFim();
  assert.equal(m.loja.ler().rascunho, "");
  assert.equal(m.v().fase, "falando");
  assert.deepEqual(m.enviados, ["resposta 1"]);
});

test("VC-44: 3 s contam 3; falar volta a ouvir; 6 s enviam uma vez só", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("usei");
  m.avancar(3000);
  assert.deepEqual([m.v().fase, m.v().segundos], ["contando", 3]);
  m.avancar(1000);
  assert.equal(m.v().segundos, 2);
  m.ultima().aoTexto("usei Kafka");
  assert.deepEqual([m.v().fase, m.v().segundos], ["ouvindo", null]);
  m.avancar(2750);
  assert.equal(m.v().fase, "ouvindo");
  m.avancar(3250);
  assert.equal(m.v().fase, "fechando");
  m.ultima().aoFim();
  m.avancar(60000);
  assert.deepEqual(m.enviados, ["usei Kafka"]);
});

test("VC-44: Terminei durante a contagem envia uma vez, com as últimas palavras", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("usei");
  m.avancar(4000);
  m.ct.terminei(); m.ct.terminei();
  assert.deepEqual(m.enviados, []);
  m.ultima().aoTexto("usei cache");
  m.ultima().aoFim();
  m.avancar(60000);
  assert.deepEqual(m.enviados, ["usei cache"]);
  assert.equal(quantos(m.log, "parar"), 1);
});

test("VC-44: se o navegador não avisar que fechou, envia depois de 1 s; erro ao fechar não impede", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("usei cache");
  m.ct.terminei();
  m.ultima().aoErro("network");
  m.avancar(999);
  assert.deepEqual(m.enviados, []);
  m.avancar(1);
  assert.deepEqual(m.enviados, ["usei cache"]);
});

test("VC-44: 4001 caracteres ou nenhuma fala nunca saem sozinhos; Terminei explica", () => {
  const m = montar();
  m.loja.mudar({ rascunho: "já digitado" });
  m.ouvindo();
  m.avancar(20000); // não falou nada: o texto que já estava não sai sozinho
  assert.equal(m.v().fase, "ouvindo");
  m.ultima().aoTexto("x".repeat(4001));
  m.avancar(20000);
  assert.deepEqual(m.enviados, []);
  m.ct.terminei(); m.ultima().aoFim();
  assert.deepEqual(m.enviados, []);
  assert.match(m.v().aviso!, /limite/);
  const n = montar();
  n.ouvindo(); n.ct.terminei(); n.ultima().aoFim();
  assert.match(n.v().aviso!, /Não ouvi/);
  assert.equal(n.v().fase, "parada");
});

test("VC-44: digitar fecha o microfone, guarda o texto e não envia sozinho", () => {
  const m = montar();
  m.ouvindo();
  const o = m.ultima();
  o.aoTexto("usei cash");
  m.avancar(3500);
  m.ct.digitar("usei cache");
  o.aoTexto("usei cash e mais"); o.aoFim();
  m.avancar(60000);
  assert.equal(m.loja.ler().rascunho, "usei cache");
  assert.deepEqual([m.v().fase, m.v().segundos], ["parada", null]);
  assert.deepEqual(m.enviados, []);
  assert.equal(m.escutas.length, 1);
});

test("VC-45: microfone negado mostra o aviso, para e mantém o texto", () => {
  const m = montar();
  m.loja.mudar({ rascunho: "meu texto" });
  m.ouvindo();
  m.ultima().aoErro("not-allowed"); m.ultima().aoFim();
  m.avancar(60000);
  assert.equal(m.v().fase, "parada");
  assert.match(m.v().aviso!, /bloqueado/);
  assert.equal(m.loja.ler().rascunho, "meu texto");
  assert.equal(m.escutas.length, 1);
});

test("VC-45: escuta que encerra sozinha reabre e continua de onde estava", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("usei Kafka");
  m.ultima().aoErro("no-speech"); m.ultima().aoFim();
  m.avancar(1000);
  assert.equal(m.escutas.length, 2);
  m.ultima().aoTexto("e cache");
  assert.equal(m.loja.ler().rascunho, "usei Kafka e cache");
  assert.equal(m.v().aviso, null);
});

test("VC-45: rede que cai reabre o microfone e não envia sozinha até ouvir fala nova", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("diminuir a latência");
  m.ultima().aoErro("network"); m.ultima().aoFim();
  m.avancar(20000);
  assert.equal(m.escutas.length, 2);
  assert.deepEqual(m.enviados, []);
  assert.equal(m.v().fase, "ouvindo");
  assert.match(m.v().aviso!, /conexão falhou por um instante/); // explica por que não envia sozinha
  m.ultima().aoTexto("com cache");
  assert.equal(m.v().aviso, null);
  m.avancar(7000);
  assert.deepEqual(m.enviados, ["diminuir a latência com cache"]);
});

test("VC-45: 5 reaberturas sem ouvir nada; na 6a vez para e avisa; texto novo zera a conta", () => {
  for (const [codigo, aviso] of [["no-speech", /parou de ouvir/], ["network", /internet/]] as const) {
    const m = montar();
    m.ouvindo();
    const cair = () => { m.ultima().aoErro(codigo); m.ultima().aoFim(); m.avancar(1000); };
    for (let i = 0; i < 4; i++) cair();
    m.ultima().aoTexto("oi");
    for (let i = 0; i < 5; i++) cair();
    assert.equal(m.escutas.length, 10);
    assert.notEqual(m.v().fase, "parada");
    cair();
    assert.equal(m.escutas.length, 10);
    assert.equal(m.v().fase, "parada");
    assert.match(m.v().aviso!, aviso);
    assert.equal(m.loja.ler().rascunho, "oi");
  }
});

test("VC-44/45: Terminei no intervalo entre fechar e reabrir envia, sem abrir o microfone de novo", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("pronto");
  m.ultima().aoFim();
  m.ct.terminei();
  m.avancar(5000);
  assert.deepEqual(m.enviados, ["pronto"]);
  assert.equal(m.escutas.length, 1);
});

test("VC-30: envio que falha mantém o texto, não relê, não reabre e não reenvia", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("resposta");
  m.ct.terminei(); m.ultima().aoFim();
  m.loja.mudar({ enviando: false, erro: "sem rede" });
  m.avancar(60000);
  assert.equal(m.loja.ler().rascunho, "resposta");
  assert.equal(m.v().fase, "parada");
  assert.equal(quantos(m.log, "fala:Q1"), 1);
  assert.deepEqual(m.enviados, ["resposta"]);
  m.ct.ouvirAgora();
  assert.equal(m.v().fase, "ouvindo");
});

test("VC-42: a pergunta de reserva repetida, com o mesmo texto, é lida de novo", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("resposta");
  m.ct.terminei(); m.ultima().aoFim();
  m.proxima("Q1");
  assert.equal(quantos(m.log, "fala:Q1"), 2);
});

test("VC-41: desligar, ou sair da entrevista, cala e fecha o microfone", () => {
  for (const sair of [(m: ReturnType<typeof montar>) => m.ct.desligar(), (m: ReturnType<typeof montar>) => m.loja.mudar({ tela: "avaliando" })]) {
    const m = montar();
    m.ouvindo();
    const o = m.ultima();
    o.aoTexto("algo");
    sair(m);
    o.aoTexto("algo mais"); o.aoFim();
    m.avancar(60000);
    assert.equal(m.v().fase, "parada");
    assert.equal(m.loja.ler().rascunho, "algo");
    assert.deepEqual(m.enviados, []);
    assert.equal(m.escutas.length, 1);
  }
});

test("enviar: escutando é igual a Terminei; parada envia direto; fechando não envia duas vezes", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("usei");
  m.ct.enviar();
  assert.equal(m.v().fase, "fechando");
  m.ct.enviar();
  assert.deepEqual(m.enviados, []);
  m.ultima().aoFim();
  assert.deepEqual(m.enviados, ["usei"]);
  const n = montar();
  n.loja.mudar({ rascunho: "digitado" });
  n.ct.enviar();
  assert.deepEqual(n.enviados, ["digitado"]);
});

test("ouvirAgora: com a voz desligada, ou enviando, não abre o microfone", () => {
  const m = montar();
  m.ct.ouvirAgora();
  m.ct.ligar();
  m.loja.mudar({ enviando: true });
  m.ct.ouvirAgora();
  assert.equal(m.escutas.length, 0);
});

test("VC-44: clicar na caixa para corrigir segura o envio e mantém o texto", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("usei cash");
  m.avancar(3500);
  m.ct.segurar();
  m.avancar(60000);
  assert.equal(m.v().fase, "parada");
  assert.equal(m.loja.ler().rascunho, "usei cash");
  assert.deepEqual(m.enviados, []);
});

test("VC-44: clicar na caixa durante a leitura, ou com a resposta já a caminho, não atrapalha", () => {
  const m = montar();
  m.ct.ligar();
  m.ct.segurar();
  assert.equal(m.v().fase, "falando");
  m.falas[0](); m.avancar(500);
  m.ultima().aoTexto("pronto");
  m.ct.terminei(); m.ct.segurar(); m.ultima().aoFim();
  assert.deepEqual(m.enviados, ["pronto"]);
});

test("VC-44: clique duplo em Falar não vira Terminei", () => {
  const m = montar();
  m.ouvindo();
  m.ct.digitar("usei cache e");
  m.ct.ouvirAgora();
  m.avancar(499);
  m.ct.terminei();
  assert.equal(m.v().fase, "ouvindo");
  m.avancar(1);
  m.ct.terminei();
  assert.equal(m.v().fase, "fechando");
});

test("VC-43: esconder a página para a voz e mantém o texto; pergunta nova não abre o microfone escondido", () => {
  const m = montar();
  m.ouvindo();
  const o = m.ultima();
  o.aoTexto("minha resposta");
  m.ct.visibilidade(true);
  o.aoTexto("minha resposta e a conversa da sala");
  m.avancar(60000);
  assert.equal(m.v().fase, "parada");
  assert.match(m.v().aviso!, /escondida/);
  assert.equal(m.loja.ler().rascunho, "minha resposta");
  m.proxima("Q2");
  assert.equal(m.log.includes("fala:Q2"), false);
  assert.equal(m.v().fase, "parada");
  m.ct.visibilidade(false);
  m.ct.ouvirAgora();
  assert.equal(m.v().fase, "ouvindo");
  assert.deepEqual(m.enviados, []);
});

test("VC-43: esconder a página depois do Terminei não perde a resposta", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("pronto");
  m.ct.terminei();
  m.ct.visibilidade(true);
  m.ultima().aoFim();
  assert.deepEqual(m.enviados, ["pronto"]);
});

test("VC-44: se o computador dormir, recomeça a contagem em vez de enviar direto", () => {
  for (const antes of [1000, 4000]) { // dormiu ouvindo, ou já contando
    const m = montar();
    m.ouvindo();
    m.ultima().aoTexto("comecei a");
    m.avancar(antes);
    m.dormir(3600000);
    m.avancar(250);
    assert.deepEqual([m.v().fase, m.v().segundos], ["contando", 3]);
    assert.deepEqual(m.enviados, []);
  }
});

test("VC-42: só diz que está ouvindo quando o microfone abriu de verdade", () => {
  const m = montar({ abreNaHora: false });
  m.ouvindo();
  m.avancar(5000);
  assert.equal(m.v().fase, "abrindo");
  m.ultima().aoAbrir();
  assert.equal(m.v().fase, "ouvindo");
  m.ct.desligar();
  m.ultima().aoAbrir(); // atrasado
  assert.equal(m.v().fase, "parada");
});

test("VC-44: passar de 4000 avisa na hora; digitar limpa o aviso quando já cabe", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("x".repeat(4001));
  assert.match(m.v().aviso!, /limite/);
  m.ct.terminei(); m.ultima().aoFim();
  m.ct.digitar("x".repeat(4001));
  assert.match(m.v().aviso!, /limite/);
  m.ct.digitar("x".repeat(4000));
  assert.equal(m.v().aviso, null);
});

test("VC-44: o resultado final igual ao provisório não zera o silêncio", () => {
  const m = montar();
  m.ouvindo();
  m.ultima().aoTexto("usei cache");
  m.avancar(2000);
  m.ultima().aoTexto("usei cache");
  m.avancar(1000);
  assert.equal(m.v().segundos, 3);
});

test("VC-41: desligar, ou enviar, durante a leitura cala a voz", () => {
  for (const acao of [(m: ReturnType<typeof montar>) => m.ct.desligar(), (m: ReturnType<typeof montar>) => { m.loja.mudar({ rascunho: "oi" }); m.ct.enviar(); }]) {
    const m = montar();
    m.ct.ligar();
    const antes = quantos(m.log, "calar");
    acao(m);
    assert.ok(quantos(m.log, "calar") > antes);
    assert.equal(m.v().fase, "parada");
    m.falas[0]();
    assert.equal(m.escutas.length, 0);
  }
});
