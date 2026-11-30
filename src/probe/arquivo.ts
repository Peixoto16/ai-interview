// O PROBE no disco e na tela (Fase 9): onde a evidência é gravada, como a tabela aparece no
// terminal, e a checagem da chave antes de chamar qualquer coisa.

import { writeFileSync } from "node:fs";
import type { RelatorioProbe } from "./rodar.ts";

export const PASTA_DAS_EVIDENCIAS = "evidencias";

const dois = (n: number) => String(n).padStart(2, "0");

/** `evidencias/probe-AAAA-MM-DD-HHMMSS.json` (hora local). */
export function nomeDoArquivo(d: Date): string {
  const dia = `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  return `${PASTA_DAS_EVIDENCIAS}/probe-${dia}-${dois(d.getHours())}${dois(d.getMinutes())}${dois(d.getSeconds())}.json`;
}

/** Grava SEM apagar evidência antiga: se o nome já existe, usa -2, -3... Devolve onde gravou. */
export function gravarSemApagar(caminho: string, texto: string): string {
  const base = caminho.replace(/\.json$/, "");
  for (let i = 1; i < 1000; i++) {
    const alvo = i === 1 ? caminho : `${base}-${i}.json`;
    try {
      writeFileSync(alvo, texto, { flag: "wx" }); // "wx": falha se já existir (não sobrescreve)
      return alvo;
    } catch (e) {
      if ((e as { code?: string }).code !== "EEXIST") throw e;
    }
  }
  throw new Error(`não achei um nome livre para ${caminho}`);
}

/** O resumo para o terminal: uma linha por pergunta, com ✓ ou ✗. */
export function textoDaTabela(r: RelatorioProbe): string {
  const linhas = [`Probe de ${r.data} · modelo ${r.modelo} · SDK ${r.sdk}`, ""];
  for (const x of r.resultados) {
    linhas.push(`${x.passou ? "✓" : "✗"} ${x.id}  ${x.pergunta}`);
    linhas.push(`      status ${x.status} · ${x.detalhe}`);
  }
  const ok = r.resultados.filter((x) => x.passou).length;
  linhas.push("", `${ok} de ${r.resultados.length} passaram${r.passou ? "." : ": confira as linhas com ✗ antes de decidir."}`);
  return linhas.join("\n");
}

/** Sem chave, o probe não chama nada. */
export function exigirChave(chave: string | undefined): void {
  if (!chave) throw new Error("Falta a chave: coloque ANTHROPIC_API_KEY no arquivo .env da raiz do projeto.");
}
