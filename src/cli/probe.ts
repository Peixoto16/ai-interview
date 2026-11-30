// O PROBE DE VERDADE: `npm run probe` (precisa de ANTHROPIC_API_KEY no .env; CUSTA centavos).
// Faz as 7 perguntas ao Claude de verdade, grava a evidência em `evidencias/` e mostra a tabela.
// Sai com erro (código 1) se alguma pergunta não passou: dá para rodar antes de um deploy.
// A chave só é lida aqui, pelo SDK; ela nunca vai para o arquivo nem para a tela (VC-33).

import { mkdirSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { MODELO_PADRAO } from "../policy/claude.ts";
import { rodarProbe } from "../probe/rodar.ts";
import { exigirChave, gravarSemApagar, nomeDoArquivo, textoDaTabela, PASTA_DAS_EVIDENCIAS } from "../probe/arquivo.ts";
import type { ClienteCru } from "../probe/perguntas.ts";

try {
  exigirChave(process.env.ANTHROPIC_API_KEY);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

const modelo = process.env.AI_INTERVIEW_MODEL ?? MODELO_PADRAO;
// Sem novas tentativas: o probe quer ver a resposta de PRIMEIRA, como ela é. O prazo do SDK fica um
// pouco acima do prazo do probe (60 s), para a mensagem de "passou do prazo" ser sempre a do probe.
const cliente = new Anthropic({ timeout: 65_000, maxRetries: 0 }) as unknown as ClienteCru;

console.log(`Rodando o probe contra ${modelo} (umas 10 chamadas pequenas)...`);
const agora = new Date();
const relatorio = await rodarProbe({ cliente, modelo, agora: () => agora });

mkdirSync(PASTA_DAS_EVIDENCIAS, { recursive: true });
const arquivo = gravarSemApagar(nomeDoArquivo(agora), `${JSON.stringify(relatorio, null, 2)}\n`);

console.log(textoDaTabela(relatorio));
console.log(`\nEvidência gravada em ${arquivo}`);
process.exit(relatorio.passou ? 0 : 1);
