// A CALIBRAÇÃO NO TERMINAL: `npm run calibrar` (precisa de ANTHROPIC_API_KEY no .env).
// O Claude avaliador corrige as entrevistas do gabarito (evals/golden-set.json), uma chamada por
// entrevista, e a régua da Fase 4 diz se ele concorda com o humano (VC-13).
// O resultado vai para evals/calibracao/<modelo>__<versão>.json (um por modelo e versão: calibrar outro
// modelo não apaga este). Sem calibração aprovada, a entrevista não dá nota (VC-20).

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { DIMENSIONS } from "../harness/types.ts";
import { calibrar, impressaoDoGabarito, arquivoDaCalibracao } from "../judge/calibracao.ts";
import { JUDGE_PROMPT_VERSION } from "../judge/context.ts";
import { claudeCall, MODELO_PADRAO } from "../policy/claude.ts";
import type { GoldenItem } from "../evals/agreement.ts";

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("Falta a chave: crie o arquivo .env na raiz do projeto com a linha ANTHROPIC_API_KEY=sk-ant-api...");
  process.exit(1);
}

const golden = JSON.parse(readFileSync("evals/golden-set.json", "utf8")) as { itens: GoldenItem[] };
const modelo = process.env.AI_INTERVIEW_MODEL ?? MODELO_PADRAO;
const ARQUIVO = arquivoDaCalibracao(modelo, JUDGE_PROMPT_VERSION);

console.log(`\nCalibrando o avaliador ${JUDGE_PROMPT_VERSION} com ${modelo} em ${golden.itens.length} entrevistas do gabarito...`);
console.log("(uma chamada por entrevista: custa alguns centavos)\n");

const r = await calibrar(golden.itens, claudeCall({ modelo }));

const fmt = (x: number) => (Number.isNaN(x) ? "indefinido" : x.toFixed(2));
if (r.relatorio) {
  const rel = r.relatorio;
  console.log(`Geral: kappa ${fmt(rel.kappa)} (mínimo 0.60)   viés ${fmt(rel.meanBias)} (limite ±0.50)   acerto exato ${Math.round(rel.exact * 100)}%`);
  for (const d of DIMENSIONS) {
    const m = rel.perDimension[d];
    console.log(`  ${d.padEnd(16)} kappa ${fmt(m.kappa)}   viés ${fmt(m.meanBias)}`);
  }
}
console.log(r.ok ? "\n✅ APROVADO: a entrevista passa a dar nota com este modelo e esta versão." : "\n❌ REPROVADO:");
for (const motivo of r.reasons) console.log(`  - ${motivo}`);

mkdirSync("evals/calibracao", { recursive: true });
writeFileSync(
  ARQUIVO,
  JSON.stringify(
    {
      ok: r.ok,
      model: modelo,
      promptVersion: JUDGE_PROMPT_VERSION,
      gabarito: impressaoDoGabarito(golden.itens),
      data: new Date().toISOString(),
      modelosQueResponderam: r.modelos,
      reasons: r.reasons,
      relatorio: r.relatorio,
    },
    null,
    2,
  ),
);
console.log(`\nResultado salvo em ${ARQUIVO}.`);
process.exit(r.ok ? 0 : 1);
