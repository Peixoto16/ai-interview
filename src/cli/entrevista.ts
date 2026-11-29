// A ENTREVISTA NO TERMINAL: `npm run entrevista` (precisa de ANTHROPIC_API_KEY no .env).
// Você responde digitando; o Claude propõe as perguntas; o harness decide tudo.
// A sessão é salva em `sessoes/` (fora do git: tem as suas respostas) A CADA TURNO, então um Ctrl+C
// no meio não perde nada. No fim, a IA avaliadora dá as notas por área (só se a calibração liberar,
// VC-20), o código calcula a nota final, e a sessão é conferida pelo replay.

import { createInterface } from "node:readline/promises";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { DEFAULT_CONFIG } from "../harness/config.ts";
import { replay } from "../harness/session.ts";
import { runInterview, anexarAvaliacao } from "../loop/entrevista.ts";
import type { SessaoGravada } from "../loop/entrevista.ts";
import { claudeCall, MODELO_PADRAO } from "../policy/claude.ts";
import { parseVaga } from "../policy/context.ts";
import type { Vaga } from "../policy/context.ts";
import { avaliar } from "../judge/avaliador.ts";
import { podeDarNota, exigirMesmoModelo, impressaoDoGabarito, arquivoDaCalibracao } from "../judge/calibracao.ts";
import type { GoldenItem } from "../evals/agreement.ts";
import { JUDGE_PROMPT_VERSION } from "../judge/context.ts";
import { DIMENSIONS } from "../harness/types.ts";

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Falta a chave: crie o arquivo .env na raiz do projeto com a linha ANTHROPIC_API_KEY=sk-ant-api...");
  process.exit(1);
}

const arquivoVaga = process.argv[2] ?? "vagas/backend.json";
let vaga: Vaga;
try {
  vaga = parseVaga(JSON.parse(readFileSync(arquivoVaga, "utf8")));
} catch (e) {
  console.error(`Não deu para ler a vaga em ${arquivoVaga}: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
}
const modelo = process.env.AI_INTERVIEW_MODEL ?? MODELO_PADRAO;

mkdirSync("sessoes", { recursive: true });
const arquivo = `sessoes/sessao-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
const salvar = (rec: SessaoGravada) => writeFileSync(arquivo, JSON.stringify(rec, null, 2));

// Marca ligada SÓ quando a entrada acabou de verdade: fim do texto (stdin) ou Ctrl+C da pessoa.
// Se o terminal fechar por outro motivo (um bug nosso chamando rl.close() cedo), a marca fica
// desligada e o erro aparece, em vez de virar "entrevista interrompida".
let entradaAcabou = false;
process.stdin.once("end", () => (entradaAcabou = true));
const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.on("SIGINT", () => {
  entradaAcabou = true;
  rl.close();
});
// Quando o terminal fecha, a pergunta pendente desiste. Sem isto, ela ficaria esperando para sempre.
const entradaFechou = new Promise<never>((_, rejeitar) => {
  rl.once("close", () => rejeitar(Object.assign(new Error("entrada encerrada"), { name: "AbortError" })));
});
entradaFechou.catch(() => {}); // evita aviso de "erro não tratado" quando ninguém está perguntando
console.log(`\nEntrevista: ${vaga.titulo}   (modelo: ${modelo})`);
console.log("Responda cada pergunta e aperte Enter. Ctrl+C sai (o que já respondeu fica salvo).\n");

let r;
try {
  r = await runInterview({
    vaga,
    config: DEFAULT_CONFIG,
    call: claudeCall({ modelo }),
    model: modelo,
    aoTurno: salvar,
    ask: async (pergunta) => {
      let resposta = "";
      while (resposta.trim() === "") {
        resposta = await Promise.race([rl.question(`\nEntrevistador: ${pergunta}\nVocê: `), entradaFechou]);
      }
      return resposta;
    },
  });
} catch (e) {
  // Só "a entrada acabou / foi cancelada" é interrupção normal: os turnos já respondidos estão no arquivo.
  // Qualquer outro erro é bug de verdade: mostra e sai com código de erro (1), sem esconder.
  // Interrupção = a entrada acabou DE VERDADE (marca) E o erro é de "terminal fechado/cancelado".
  const codigo = (e as { code?: string }).code;
  const erroDeFechamento =
    e instanceof Error && (e.name === "AbortError" || codigo === "ABORT_ERR" || codigo === "ERR_USE_AFTER_CLOSE");
  const cancelou = entradaAcabou && erroDeFechamento;
  const salvo = existsSync(arquivo) ? `O que já foi respondido está salvo em ${arquivo}.` : "Nenhuma resposta tinha sido dada.";
  if (cancelou) {
    console.log(`\nEntrevista interrompida. ${salvo}`);
    process.exit(0);
  }
  console.error(`\nErro inesperado: ${e instanceof Error ? e.stack ?? e.message : String(e)}`);
  console.error(salvo);
  process.exit(1);
} finally {
  rl.close();
}

const s = r.state;
console.log("\n--- Fim da entrevista ---");
console.log(`Motivo do fim: ${s.endReason === "gate" ? "portão (mínimos atingidos e a IA quis encerrar)" : "teto de perguntas"}`);
console.log(`Perguntas: ${s.questionCount}   Follow-ups verificados pelo código: ${s.verifiedFollowUps}`);
console.log(`Incompleta: ${s.incomplete ? "sim" : "não"}   Plano B usado: ${s.fallbackLog.length}x`);
if (s.flags.length > 0) console.log(`Bandeiras (revisão humana): ${s.flags.map((f) => `turno ${f.turn}: ${f.patterns.join(", ")}`).join("; ")}`);
if (r.erros.length > 0) console.log(`Falhas da IA (viraram plano B): ${r.erros.join("; ")}`);
if (r.record.meta.model !== modelo) console.log(`Modelo que respondeu: ${r.record.meta.model}`);

// A NOTA (VC-19/VC-20): só com calibração aprovada para este modelo e esta versão do avaliador.
let registro = r.record;
const arquivoCal = arquivoDaCalibracao(modelo, JUDGE_PROMPT_VERSION);
// Arquivo quebrado (calibração ou gabarito) não derruba o fim da entrevista: só não libera a nota.
let liberada: ReturnType<typeof podeDarNota>;
try {
  const calibracao: unknown = existsSync(arquivoCal) ? JSON.parse(readFileSync(arquivoCal, "utf8")) : undefined;
  const gabarito = JSON.parse(readFileSync("evals/golden-set.json", "utf8")) as { itens: GoldenItem[] };
  liberada = podeDarNota(calibracao, {
    modelo,
    promptVersion: JUDGE_PROMPT_VERSION,
    gabarito: impressaoDoGabarito(gabarito.itens),
  });
} catch (e) {
  liberada = {
    ok: false,
    motivo: `não deu para ler a calibração ou o gabarito: ${e instanceof Error ? e.message : String(e)}`,
  };
}
if (!liberada.ok) {
  console.log(`Nota: não liberada (${liberada.motivo}).`);
} else {
  console.log("\nAvaliando...");
  const transcricao = s.turns.map((t) => ({ pergunta: t.question, resposta: t.answer }));
  // Quem respondeu tem que ser um modelo medido na calibração (o nome pedido é um apelido).
  const av = exigirMesmoModelo(
    await avaliar({ id: arquivo, vaga: vaga.titulo, transcricao }, claudeCall({ modelo })),
    liberada.modelos,
  );
  registro = anexarAvaliacao(r.record, s, DEFAULT_CONFIG, av, JUDGE_PROMPT_VERSION);
  if (av.ok) {
    console.log(`\nNOTA FINAL: ${registro.result.finalScore} / 100   (calculada pelo código a partir das notas abaixo)`);
    for (const d of DIMENSIONS) console.log(`  ${d.padEnd(16)} ${av.scores[d]}/5   prova: "${av.provas[d]}"`);
    if (s.flags.length > 0) console.log("  Atenção: a entrevista tem bandeiras; um humano deve revisar antes de usar a nota.");
    if (s.incomplete) console.log("  Atenção: a entrevista ficou incompleta (não atingiu os mínimos).");
  } else {
    console.log(`Nota: sem nota (${av.motivo}). Fica para revisão humana.`);
  }
}

salvar(registro);
const rep = replay(registro);
console.log(`\nSessão salva em ${arquivo}. Replay: ${rep.ok ? "bate" : "NÃO bate: " + rep.diffs.join("; ")}`);
