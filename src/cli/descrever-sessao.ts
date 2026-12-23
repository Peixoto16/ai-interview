// A LUPA DO DONO (etapa B, VC-40): transforma uma sessão guardada em linhas para ler no terminal.
// Função pura (sem banco, sem relógio). Aqui as respostas APARECEM: é ferramenta do dono, local, para
// analisar o entrevistador. A regra "o log nunca mostra a resposta" vale para o log do servidor.

import type { SessaoGuardada } from "../store/sessoes.ts";
import type { ResumoSessao } from "../store/consulta.ts";
import type { QuestionSource } from "../harness/types.ts";

// Texto do candidato e da IA é dado não confiável: tira os caracteres de controle (que podem apagar a
// tela, mudar o título ou esconder linhas no terminal) e os de inverter a direção do texto. Fica a
// quebra de linha e o tab. Só na hora de mostrar: o que está guardado não muda (o replay precisa dele).
const CONTROLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;
export const limpar = (t: string) => t.replace(CONTROLE, "");

function rotulo(t: { source: QuestionSource; followUpVerified: boolean }): string {
  if (t.source === "fallback") return "plano B";
  if (t.source === "switch") return "troca de assunto"; // VC-59: o código barrou o 3º aprofundamento seguido
  return t.followUpVerified ? "aprofundamento verificado" : "nova";
}

export function descreverSessao(g: SessaoGuardada): string[] {
  const { state } = g.sessao;
  const r = g.registro;
  const linhas = [`Sessão ${g.id} · vaga ${g.vagaId}`, ""];
  state.turns.forEach((t, i) => {
    linhas.push(`P${i + 1} [${rotulo(t)}] ${t.question}`);
    linhas.push(`   R: ${t.answer}`);
  });
  if (state.current && !state.done) {
    linhas.push(`P${state.turns.length + 1} [aguardando resposta] ${state.current.question}`);
  }
  linhas.push("");
  linhas.push(`Plano B: ${state.fallbackLog.length}x · aprofundamentos verificados: ${state.verifiedFollowUps} · trocas de assunto: ${state.switchesUsed ?? 0} · bandeiras: ${r.result.flags.length}`);
  linhas.push(`Nota final: ${r.result.finalScore ?? "sem nota"}`);
  if (r.result.finalScore === null && r.meta.avaliacao?.motivo) linhas.push(`   Por quê: ${r.meta.avaliacao.motivo}`);
  if (Array.isArray(r.dimensionScores)) {
    for (const d of r.dimensionScores as { dimension: string; score: number }[]) linhas.push(`   ${d.dimension}: ${d.score}/5`);
  }
  const fb = r.meta.feedback;
  linhas.push(`Feedback: ${fb?.texto ? "saiu" : fb ? `recusado (${fb.motivo ?? "sem motivo"})` : "não chamado"}`);
  return linhas.map(limpar);
}

const data = (ms: number) => new Date(ms).toISOString().slice(0, 16).replace("T", " ");

export function descreverLista(l: ResumoSessao[]): string[] {
  if (l.length === 0) return ["Nenhuma entrevista guardada."];
  return l.map(
    (s) =>
      `${s.id}  ${s.vagaId}  ${data(s.atualizadaEm)}  ${s.perguntas} perguntas  ` +
      (s.encerrada ? `nota ${s.nota ?? "—"}` : "em andamento") +
      (s.conta === null ? "  sem conta" : `  ${limpar(s.conta)}`),
  );
}
