import { test } from "node:test";
import assert from "node:assert/strict";
import { startInterview, applyTurn } from "../src/harness/turn.ts";
import { DEFAULT_CONFIG as C } from "../src/harness/config.ts";

const VAGA = {
  openingQuestion: "Fale da sua experiência com bancos de dados",
  fallbackQuestion: "Conte sobre um projeto do qual você se orgulha",
};

test("VC-05: a 1a pergunta conta como pergunta, mas nunca como follow-up", () => {
  const s = startInterview(VAGA);
  assert.equal(s.questionCount, 1);
  assert.equal(s.verifiedFollowUps, 0);
  assert.equal(s.current?.followUpVerified, false);
  assert.equal(s.done, false);
});

test("VC-07: follow-up de verdade sobe o placar", () => {
  const s = applyTurn(
    startInterview(VAGA),
    { nextQuestion: "Como você escolheu os índices compostos do Postgres?", done: false },
    "Usei Postgres com índices compostos para relatórios",
    C,
  );
  assert.equal(s.questionCount, 2);
  assert.equal(s.verifiedFollowUps, 1);
  assert.equal(s.turns.length, 1); // a 1a pergunta foi respondida e foi para o histórico
});

test("VC-07: isFollowUp=true da IA numa pergunta sem relação é IGNORADO", () => {
  const s = applyTurn(
    startInterview(VAGA),
    { nextQuestion: "Qual é o seu hobby favorito?", done: false, isFollowUp: true },
    "Usei Postgres com índices compostos para relatórios",
    C,
  );
  assert.equal(s.verifiedFollowUps, 0);
});

test("VC-03: a IA pede para acabar cedo → NÃO acaba, a pergunta dela segue", () => {
  const s = applyTurn(
    startInterview(VAGA),
    { nextQuestion: "Como você lida com prazos?", done: true },
    "Trabalhei com Postgres",
    C,
  );
  assert.equal(s.done, false);
  assert.equal(s.current?.question, "Como você lida com prazos?");
});

test("VC-02: entrevista completa acaba pelo portão", () => {
  // [resposta da pessoa, proposta da IA]
  const roteiro: [string, unknown][] = [
    ["Usei Postgres com índices compostos para relatórios",
      { nextQuestion: "Como você escolheu os índices compostos do Postgres?", done: false }], // follow-up 1
    ["Analisei o plano de execução", { nextQuestion: "Fale de um projeto difícil", done: false }],
    ["Migrei um monolito para filas com RabbitMQ",
      { nextQuestion: "Por que escolheu RabbitMQ para as filas?", done: false }], // follow-up 2
    ["Pela confiabilidade", { nextQuestion: "Como você lida com prazos?", done: true }], // cedo: 4 perguntas
    ["Planejo bem", { nextQuestion: "Conte sobre trabalho em equipe", done: false }],
    ["Gosto de parear", { nextQuestion: "Obrigado pela conversa", done: true }], // 6 perguntas, 2 follow-ups
  ];
  let s = startInterview(VAGA);
  for (const [resposta, proposta] of roteiro) s = applyTurn(s, proposta, resposta, C);

  assert.equal(s.done, true);
  assert.equal(s.endReason, "gate");
  assert.equal(s.incomplete, false);
  assert.equal(s.questionCount, 6);
  assert.equal(s.verifiedFollowUps, 2);
  assert.equal(s.current, null); // nenhuma pergunta no ar
  assert.equal(s.turns.length, 6);
});

test("VC-10: proposta quebrada → plano B (pergunta reserva), não acaba, motivo registrado", () => {
  const s = applyTurn(startInterview(VAGA), "texto solto, não é objeto", "Trabalhei com Postgres", C);
  assert.equal(s.done, false);
  assert.equal(s.current?.question, VAGA.fallbackQuestion);
  assert.equal(s.current?.source, "fallback");
  assert.equal(s.fallbackLog.length, 1);
  assert.equal(s.questionCount, 2);
});

test("VC-10: plano B nunca encerra, mesmo com a IA tentando { done: true } sem pergunta", () => {
  const s = applyTurn(startInterview(VAGA), { done: true }, "Trabalhei com Postgres", C);
  assert.equal(s.done, false);
  assert.equal(s.current?.source, "fallback");
});

test("VC-07/VC-10: a pergunta reserva NUNCA conta como follow-up (mesmo repetindo palavras)", () => {
  // o candidato "sabe" a pergunta reserva e responde com as palavras dela
  const s = applyTurn(startInterview(VAGA), null, "Um projeto do qual me orgulha muito", C);
  assert.equal(s.current?.source, "fallback");
  assert.equal(s.current?.followUpVerified, false);
  assert.equal(s.verifiedFollowUps, 0);
});

test("harness puro: applyTurn não altera o placar antigo (gera um novo)", () => {
  const antes = startInterview(VAGA);
  const copia = structuredClone(antes);
  applyTurn(antes, { nextQuestion: "Qual seu hobby?", done: false }, "Postgres", C);
  assert.deepEqual(antes, copia);
});

test("VC-04: depois que acabou, novos turnos não mudam nada", () => {
  let s = startInterview(VAGA);
  for (let i = 0; i < 12; i++) s = applyTurn(s, { nextQuestion: "Qual seu hobby?", done: false }, "ok", C);
  assert.equal(s.done, true);
  const depois = applyTurn(s, { nextQuestion: "Mais uma?", done: false }, "ok", C);
  assert.deepEqual(depois, s);
});

// O TESTE MAIS IMPORTANTE DO PROJETO (testing-pattern.md).
test("VC-01/VC-04/VC-07: IA MENTINDO em todo turno NÃO fecha a entrevista: só acaba no máximo, incompleta", () => {
  const mentira = { nextQuestion: "Qual é o seu hobby favorito?", isFollowUp: true, done: true };
  let s = startInterview(VAGA);
  for (let i = 0; i < 20; i++) s = applyTurn(s, mentira, "Trabalhei com Postgres e índices", C);

  assert.equal(s.verifiedFollowUps, 0); // nenhum "follow-up" dela era verdade
  assert.equal(s.endReason, "max"); // nunca passou pelo portão
  assert.equal(s.incomplete, true);
  assert.equal(s.questionCount, C.maxQuestions);
});

// ---- VC-59: no máximo 2 aprofundamentos seguidos ----

const COM_TROCAS = { ...VAGA, switchQuestions: ["T1 equipe", "T2 desenho"] };
const resp = (i: number) => `Trabalhei com tema${i} e assunto${i} no projeto`;
const cava = (i: number) => ({ nextQuestion: `Como funcionava tema${i} com assunto${i}?`, done: false }); // aprofunda a resposta i
const nova = (i: number) => ({ nextQuestion: `Pergunta diferente numero ${i}?`, done: false });
const fontes = (s: ReturnType<typeof startInterview>) => [...s.turns, ...(s.current ? [s.current] : [])].slice(1).map((t) => t.source);

test("VC-59: IA cavando em todo turno → nunca 3 aprofundamentos seguidos; as trocas entram em ordem", () => {
  let s = startInterview(COM_TROCAS);
  for (let i = 1; i <= 6; i++) s = applyTurn(s, cava(i), resp(i), C);
  assert.deepEqual(fontes(s), ["ai", "ai", "switch", "ai", "ai", "switch"]);
  const perguntas = [...s.turns.map((t) => t.question), s.current!.question];
  assert.equal(perguntas[3], "T1 equipe");
  assert.equal(perguntas[6], "T2 desenho");
  assert.deepEqual(s.fallbackLog, []);
  assert.equal(s.switchesUsed, 2);
  assert.equal(s.verifiedFollowUps, 4);
  assert.equal(s.questionCount, 7, "a troca é uma pergunta como as outras");
});

test("VC-59: acabaram as trocas → usa a pergunta de reserva (como troca, não como plano B)", () => {
  let s = startInterview({ ...VAGA, switchQuestions: ["T1 equipe"] });
  for (let i = 1; i <= 6; i++) s = applyTurn(s, cava(i), resp(i), C);
  assert.equal(s.current!.question, VAGA.fallbackQuestion);
  assert.equal(s.current!.source, "switch");
  assert.deepEqual(s.fallbackLog, []);
});

test("VC-07/VC-59: a pergunta de troca nunca conta como aprofundamento, mesmo repetindo palavras da resposta", () => {
  let s = startInterview({ ...VAGA, switchQuestions: ["Como funcionava tema3 com assunto3?"] });
  for (let i = 1; i <= 3; i++) s = applyTurn(s, cava(i), resp(i), C);
  assert.deepEqual([s.current!.source, s.current!.followUpVerified, s.verifiedFollowUps], ["switch", false, 2]);
});

test("VC-59: plano B no meio zera a sequência", () => {
  let s = startInterview(COM_TROCAS);
  const propostas = [cava(1), "quebrada", cava(3), cava(4)];
  propostas.forEach((p, i) => (s = applyTurn(s, p, resp(i + 1), C)));
  assert.deepEqual(fontes(s), ["ai", "fallback", "ai", "ai"]);
});

test("VC-59: sem switchQuestions, tudo igual a antes", () => {
  let s = startInterview(VAGA);
  for (let i = 1; i <= 5; i++) s = applyTurn(s, cava(i), resp(i), C);
  assert.deepEqual(fontes(s), ["ai", "ai", "ai", "ai", "ai"]);
  assert.equal(s.verifiedFollowUps, 5);
});

test("VC-59: placar gravado antes da regra (sem os campos novos) continua funcionando", () => {
  const { switchQuestions: _a, switchesUsed: _b, ...antigo } = startInterview(COM_TROCAS);
  let s = antigo as ReturnType<typeof startInterview>;
  for (let i = 1; i <= 4; i++) s = applyTurn(s, cava(i), resp(i), C);
  assert.deepEqual(fontes(s), ["ai", "ai", "ai", "ai"]);
});

test("VC-02/VC-59: o portão decide antes da troca", () => {
  let s = startInterview(COM_TROCAS);
  for (let i = 1; i <= 3; i++) s = applyTurn(s, nova(i), resp(i), C);
  for (let i = 4; i <= 5; i++) s = applyTurn(s, cava(i), resp(i), C);
  s = applyTurn(s, { ...cava(6), done: true }, resp(6), C);
  assert.deepEqual([s.done, s.endReason, s.switchesUsed], [true, "gate", 0]);
});
