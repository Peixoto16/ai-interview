// VC-40 (etapa B): `npm run entrevistas`, a lupa do dono. Lê as entrevistas guardadas no banco e
// mostra cada pergunta marcada (nova, aprofundamento verificado ou plano B), a resposta e a nota.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { descreverSessao, descreverLista } from "../src/cli/descrever-sessao.ts";
import { listarSessoes, lerSessao } from "../src/store/consulta.ts";
import { storePostgres } from "../src/store/postgres.ts";
import { contasPostgres } from "../src/store/contas.ts";
import { comecarSessao, darPasso, registroDa } from "../src/loop/passo.ts";
import type { SessaoEmAndamento } from "../src/loop/passo.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import type { LlmCall } from "../src/llm/types.ts";
import { vaga, resposta, claudeBom } from "./apoio.ts";
import { bancoDeTeste, fecharBancos } from "./apoio-banco.ts";

after(fecharBancos);

// Uma entrevista com aprofundamentos (Claude falso "bom") e uma chamada que falha no 3º turno (plano B).
async function entrevistaMista(turnos = 5): Promise<SessaoEmAndamento> {
  const bom = claudeBom();
  let n = 0;
  const call: LlmCall = async (req) => {
    n++;
    if (n === 3) throw new Error("rede caiu");
    return bom(req);
  };
  let s = comecarSessao(vaga, DEFAULT_CONFIG, "fake");
  for (let i = 0; i < turnos; i++) s = await darPasso(s, resposta(i), call);
  return s;
}

test("VC-40: descreverSessao marca cada pergunta como nova, aprofundamento verificado ou plano B, com a resposta", async () => {
  const s = await entrevistaMista();
  const texto = descreverSessao({ id: "abc", vagaId: "backend", sessao: s, registro: registroDa(s) }).join("\n");
  assert.match(texto, /^P1 \[nova\] /m);
  assert.match(texto, /\[plano B\]/);
  assert.ok(s.state.turns.some((t) => t.followUpVerified), "o Claude falso faz aprofundamentos");
  assert.match(texto, /\[aprofundamento verificado\]/);
  assert.ok(texto.includes(`R: ${resposta(0)}`));
  assert.match(texto, /\[aguardando resposta\]/); // a entrevista não acabou: a pergunta da vez aparece
  assert.match(texto, /Nota final: sem nota/);
  assert.match(texto, /Feedback: não chamado/);
});

test("VC-40: descreverSessao mostra a nota por área e se o feedback saiu", async () => {
  const s = await entrevistaMista(2);
  const r = registroDa(s);
  const comNota = {
    ...r,
    dimensionScores: [{ dimension: "technical_depth", score: 4 }, { dimension: "communication", score: 2 }],
    result: { ...r.result, finalScore: 61.5 },
    meta: { ...r.meta, feedback: { promptVersion: "orientador-v2", motivo: "feedback.communication.citacao: inventada" } },
  };
  const texto = descreverSessao({ id: "abc", vagaId: "backend", sessao: s, registro: comNota }).join("\n");
  assert.match(texto, /Nota final: 61\.5/);
  assert.match(texto, /technical_depth: 4\/5/);
  assert.match(texto, /communication: 2\/5/);
  assert.match(texto, /Feedback: recusado \(feedback\.communication\.citacao: inventada\)/);
});

test("VC-40: descreverLista mostra id, vaga, data, perguntas e nota (ou que está em andamento)", () => {
  const linhas = descreverLista([
    { id: "id-1", vagaId: "backend", atualizadaEm: Date.UTC(2026, 11, 15, 13, 5), encerrada: true, perguntas: 9, nota: 72.5, conta: "Ana\u001b[2J (ana@x.com)" },
    { id: "id-2", vagaId: "backend", atualizadaEm: Date.UTC(2026, 11, 14, 9, 0), encerrada: false, perguntas: 3, nota: null, conta: null },
  ]);
  assert.match(linhas[0], /id-1.*backend.*2026-12-15 13:05.*9 perguntas.*nota 72\.5.*Ana.*ana@x\.com/);
  assert.ok(!linhas[0].includes("\u001b"), "o nome também passa pela limpeza");
  assert.match(linhas[1], /sem conta/);
  assert.match(linhas[1], /id-2.*3 perguntas.*em andamento/);
  assert.deepEqual(descreverLista([]), ["Nenhuma entrevista guardada."]);
});

test("VC-40 [postgres]: listarSessoes traz as mais recentes primeiro, e lerSessao lê até a vencida", async (t) => {
  const pool = await bancoDeTeste("entrevistas");
  if (!pool) return t.skip("sem banco: suba com `docker compose up -d`");
  let relogio = 1_000_000;
  const st = storePostgres(pool, { agora: () => relogio });
  const velha = await st.criar("backend", comecarSessao(vaga, DEFAULT_CONFIG, "fake"));
  relogio += 60_000;
  const s = await entrevistaMista(2);
  const conta = (await contasPostgres(pool).criar("Ana", "ana@x.com", "hash"))!;
  const nova = await st.criar("dados", s, conta.id);
  await st.salvar(nova, s, registroDa(s));
  relogio += 48 * 60 * 60_000; // as duas venceram para a tela (VC-25)
  assert.equal(await st.ler(velha), undefined);

  const lista = await listarSessoes(pool);
  assert.deepEqual(lista.map((l) => [l.id, l.vagaId, l.perguntas, l.encerrada, l.nota, l.conta]), [
    [nova, "dados", 2, false, null, "Ana (ana@x.com)"], // VC-55
    [velha, "backend", 0, false, null, null],
  ]);
  assert.deepEqual((await lerSessao(pool, velha))?.vagaId, "backend");
  assert.deepEqual((await lerSessao(pool, nova))?.sessao, s);
  assert.equal(await lerSessao(pool, "'; DROP TABLE sessoes; --"), undefined);
  assert.equal((await listarSessoes(pool, 1)).length, 1);
});

test("VC-40: sem DATABASE_URL o comando explica o que fazer e sai com erro", () => {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "src/cli/entrevistas.ts"], { env, encoding: "utf8" });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /DATABASE_URL/);
  assert.match(r.stderr, /docker compose up -d/);
});

test("VC-40: caracteres de controle (do candidato ou da IA) não chegam ao terminal do dono; a quebra de linha fica", async () => {
  const s = await entrevistaMista(2);
  const t0 = s.state.turns[0];
  const turnos = [{ ...t0, question: "Pergunta\u001b]0;titulo\u0007 boa", answer: "linha 1\nlinha 2\u001b[2J\u001b[1;1H escondido ‮etset\u0000\u009b" }, ...s.state.turns.slice(1)];
  const sessao = { ...s, state: { ...s.state, turns: turnos } };
  const texto = descreverSessao({ id: "abc", vagaId: "backend", sessao, registro: registroDa(s) }).join("\n");
  assert.doesNotMatch(texto, /[\u0000-\u0008\u000B-\u001F\u007F-\u009F‪-‮⁦-⁩]/);
  assert.ok(texto.includes("linha 1\n"), "a quebra de linha da resposta continua");
  assert.ok(texto.includes("escondido"), "o texto em volta continua");
});

test("VC-40/VC-59: a lupa marca a pergunta de troca como \"troca de assunto\"", async () => {
  const cava: LlmCall = async () => ({ saida: { nextQuestion: "Sobre filas e reprocessamento, como funcionava o limite de tentativas?", done: false }, modelo: "fake" });
  let s = comecarSessao({ ...vaga, switchQuestions: ["Fale do time."] }, DEFAULT_CONFIG, "fake");
  for (let i = 0; i < 4; i++) s = await darPasso(s, "Usei filas com reprocessamento e um limite de tentativas", cava);
  const texto = descreverSessao({ id: "abc", vagaId: "backend", sessao: s, registro: registroDa(s) }).join("\n");
  assert.match(texto, /^P4 \[troca de assunto\] Fale do time\.$/m);
  assert.match(texto, /trocas de assunto: 1/);
});
