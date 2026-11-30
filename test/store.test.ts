// VC-22, VC-24, VC-25 (Fase 7): o "bloco de comandas". Guarda as entrevistas em andamento,
// sorteia o número da sessão e tem uma trava contra clique duplo.
import { test } from "node:test";
import assert from "node:assert/strict";
import { storeNaMemoria, LotadoError } from "../src/store/sessoes.ts";
import { comecarSessao, darPasso, registroDa } from "../src/loop/passo.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { vaga, resposta, claudeBom } from "./apoio.ts";

const nova = () => comecarSessao(vaga, DEFAULT_CONFIG, "fake");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test("VC-22: o id é gerado pelo store, é um UUID e não se repete", () => {
  const st = storeNaMemoria();
  const a = st.criar("backend", nova());
  const b = st.criar("backend", nova());
  assert.match(a, UUID);
  assert.notEqual(a, b);
});

test("VC-25: criar, ler e salvar", async () => {
  const st = storeNaMemoria();
  const id = st.criar("backend", nova());
  assert.equal(st.ler(id)?.vagaId, "backend");
  assert.equal(st.ler(id)?.sessao.turns.length, 0);
  const s = await darPasso(st.ler(id)!.sessao, resposta(0), claudeBom());
  st.salvar(id, s, registroDa(s));
  assert.equal(st.ler(id)?.sessao.turns.length, 1);
  assert.equal(st.ler(id)?.registro.turns.length, 1);
  assert.equal(st.ler("00000000-0000-0000-0000-000000000000"), undefined);
});

test("VC-25: store novo não conhece sessão de outro (servidor reiniciou)", () => {
  const id = storeNaMemoria().criar("backend", nova());
  assert.equal(storeNaMemoria().ler(id), undefined);
});

test("VC-24: a trava: ocupar duas vezes dá false; depois de liberar, volta", () => {
  const st = storeNaMemoria();
  const id = st.criar("backend", nova());
  assert.equal(st.ocupar(id), true);
  assert.equal(st.ocupar(id), false);
  st.liberar(id);
  assert.equal(st.ocupar(id), true);
  assert.equal(st.ocupar("nao-existe"), false);
});

test("VC-25: acima do limite lança LotadoError", () => {
  const st = storeNaMemoria({ limite: 2 });
  st.criar("backend", nova());
  st.criar("backend", nova());
  assert.throws(() => st.criar("backend", nova()), LotadoError);
});

test("VC-25: salvar sessão que não existe dá erro (não cria escondido)", () => {
  const s = nova();
  assert.throws(() => storeNaMemoria().salvar("nao-existe", s, registroDa(s)), /não existe/);
});

test("VC-25: o que ler() devolve não muda o guardado", () => {
  const st = storeNaMemoria();
  const id = st.criar("backend", nova());
  const lido = st.ler(id)!;
  assert.throws(() => {
    (lido as { vagaId: string }).vagaId = "outra";
  });
  assert.equal(st.ler(id)?.vagaId, "backend");
});

test("VC-22: ids mágicos (__proto__, constructor) não acham nada", () => {
  const st = storeNaMemoria();
  st.criar("backend", nova());
  for (const id of ["__proto__", "constructor", "toString"]) {
    assert.equal(st.ler(id), undefined);
    assert.equal(st.ocupar(id), false);
  }
});

test("VC-22: gerador de id que repete não sobrescreve outra sessão", () => {
  const st = storeNaMemoria({ gerarId: () => "repetido" });
  st.criar("backend", nova());
  assert.throws(() => st.criar("outra", nova()), /repetido/);
  assert.equal(st.ler("repetido")?.vagaId, "backend");
});

// ---- Achados do robô no PR da Fase 7 ----

// Relógio de mentira: o teste anda o tempo na mão, sem esperar 30 minutos de verdade.
function relogio() {
  let t = 1_000_000;
  return { agora: () => t, andar: (ms: number) => (t += ms) };
}
const MIN = 60_000;
const HORA = 60 * MIN;

async function encerrada() {
  // responde até o fim com o Claude falso (o harness encerra pelo portão ou pelo teto)
  let s = nova();
  for (let i = 0; i < 20 && !(s.state.done || !s.state.current); i++) s = await darPasso(s, resposta(i), claudeBom());
  return s;
}

test("VC-25: sessão EM ANDAMENTO parada há mais de 30 min sai da memória e libera vaga no limite", () => {
  const r = relogio();
  const st = storeNaMemoria({ limite: 1, agora: r.agora });
  const id = st.criar("backend", nova());
  r.andar(30 * MIN); // exatamente 30 min: ainda fica
  assert.throws(() => st.criar("backend", nova()), LotadoError);
  assert.ok(st.ler(id));
  r.andar(1);
  const novo = st.criar("backend", nova()); // a parada saiu, coube a nova
  assert.ok(novo);
  assert.equal(st.ler(id), undefined);
});

test("VC-25: salvar conta como uso (sessão ativa não vence)", async () => {
  const r = relogio();
  const st = storeNaMemoria({ agora: r.agora });
  const id = st.criar("backend", nova());
  r.andar(25 * MIN);
  const s = await darPasso(st.ler(id)!.sessao, resposta(0), claudeBom());
  st.salvar(id, s, registroDa(s));
  r.andar(25 * MIN); // 50 min desde a criação, 25 desde o último uso
  assert.ok(st.ler(id));
});

test("VC-25: sessão ENCERRADA fica 24 h (para ver a nota) e depois sai", async () => {
  const r = relogio();
  const st = storeNaMemoria({ agora: r.agora });
  const id = st.criar("backend", nova());
  const s = await encerrada();
  st.salvar(id, s, registroDa(s));
  r.andar(24 * HORA);
  assert.ok(st.ler(id), "encerrada ainda dentro das 24 h");
  r.andar(1);
  assert.equal(st.ler(id), undefined);
});

test("VC-25: sessão OCUPADA (avaliando) nunca vence", () => {
  const r = relogio();
  const st = storeNaMemoria({ limite: 1, agora: r.agora });
  const id = st.criar("backend", nova());
  st.ocupar(id);
  r.andar(48 * HORA);
  assert.ok(st.ler(id));
  assert.throws(() => st.criar("backend", nova()), LotadoError);
});

test("store: congela uma CÓPIA; a vaga e a config de quem chamou continuam editáveis", () => {
  const minhaVaga = structuredClone(vaga);
  const minhaConfig = structuredClone(DEFAULT_CONFIG);
  storeNaMemoria().criar("backend", comecarSessao(minhaVaga, minhaConfig, "fake"));
  assert.equal(Object.isFrozen(minhaVaga), false);
  assert.equal(Object.isFrozen(minhaConfig), false);
});
