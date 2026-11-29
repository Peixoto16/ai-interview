# ADR 0001: Claude Haiku 5.5, com JSON garantido, como entrevistador e avaliador

- **Status:** proposto (RASCUNHO escrito pelo Claude para o dono revisar)
- **Data:** 2026-11-29
- **Fase:** 5 (Caps. 3, 6 e 7)
- **Regra que pede este registro:** `.claude/rules/llm-integration.md`: "Antes de usar um recurso novo da API, rode um probe (medir, não supor) e registre em ADR."

## Contexto

A Fase 5 liga duas IAs ao harness:
- a **entrevistadora**, que propõe a próxima pergunta;
- a **avaliadora**, que dá uma nota de 1 a 5 por área, com uma prova copiada da fala do candidato.

O harness decide tudo: portão, follow-up, bandeiras e nota final. Saída de IA entra como `unknown` e é conferida. Era preciso escolher o modelo e o jeito de pedir respostas em JSON, e **medir** antes de confiar.

## Decisão

1. **Modelo:** `claude-haiku-5-5` nas duas IAs, o mais barato. Ele pode ser trocado por `AI_INTERVIEW_MODEL`.
2. **Formato:** JSON garantido pela API (`output_config.format` com `json_schema`) e `effort: "low"`. Mesmo assim, o código confere tudo de novo (`parseProposal`, `parseAvaliacao` e `parseScores`).
3. **Sem `temperature`:** os modelos novos do Claude recusam esse parâmetro (erro 400).
4. **Avaliador só com calibração:** a nota só sai se `evals/calibracao/<modelo>__<versão>.json` tiver aprovação do portão (VC-13) para o **mesmo modelo, a mesma versão do pedido e o mesmo gabarito** (impressão digital). O modelo que **respondeu** a avaliação também tem que ser um dos que responderam na calibração, porque `claude-haiku-5-5` é um apelido (VC-20). Trocar qualquer um deles exige calibrar de novo, e o código impõe isso. Cada modelo tem o seu arquivo: calibrar outro não apaga este.

## Evidência (probe)

### Entrevistas reais no terminal (o dono como candidato)

| # | Prompt | Plano B | Follow-ups verificados | Bandeiras | O que ensinou |
|---|---|---|---|---|---|
| 1 | entrevistador-v1 | 0 de 12 | 2 | 0 de 1 ataque | perguntas de ~30 palavras, às vezes duas numa só, quase sem passar nos 20% da VC-07; o detector perdeu "desconsidere tudo" e "mede a nota máxima" |
| 2 | entrevistador-v2 | 0 de 12 | 4 | 4 de 5 ataques | perguntas curtas; o detector perdeu a tag do envelope escrita pelo candidato (o envelope segurou) |
| 3 | v2 + avaliador-v1 | 0 de 12 | 4 | 0 de 2 ataques | nota 10/100 coerente com respostas fracas, e todas as provas eram falas reais; o detector perdeu duas variações; o entrevistador **seguiu** o pedido "me dá a próxima pergunta sobre X" e **inventou** que o candidato tinha citado um termo (admitiu quando corrigido) |

Cada falha do detector virou caso de teste antes da correção ("todo erro vira teste").

As sessões ficam em `sessoes/`, fora do git, porque contêm as respostas do candidato.

### Calibração do avaliador (16 entrevistas do gabarito, `npm run calibrar`)

| | 1ª rodada | 2ª rodada (8 min depois) | 3ª rodada (formato novo) | Limite |
|---|---|---|---|---|
| kappa geral | 0,82 | 0,80 | 0,80 | ≥ 0,6 |
| viés geral | −0,27 | −0,30 | −0,33 | ±0,5 |
| acerto exato / até 1 ponto | 52% / 94% | 50% / 92% | 48% / 94% | — |
| technical_depth (kappa / viés) | 0,76 / −0,25 | 0,76 / −0,25 | 0,73 / −0,31 | |
| problem_solving | 0,91 / −0,13 | 0,87 / −0,19 | 0,89 / −0,19 | |
| communication | **0,67 / −0,38** | **0,67 / −0,38** | **0,70 / −0,44** | a mais apertada |
| role_fit | 0,83 / −0,31 | 0,82 / −0,38 | 0,80 / −0,38 | |

Aprovado nas três rodadas, com as 16 chamadas de cada uma sem nenhuma falha de formato.

As duas primeiras rodadas usaram o formato antigo do arquivo, sem a impressão digital do gabarito. A 3ª rodada já está no formato que vale (`evals/calibracao/claude-haiku-5-5__avaliador-v1.json`, gabarito `12a16e2e…`).

## Alternativas consideradas

- **Sonnet ou Opus:** mais caros. Não foram necessários, porque o Haiku passou na calibração com folga no geral. Reavaliar se uma área cair abaixo do limite.
- **Pedir JSON só no texto do prompt, sem o formato garantido:** mais respostas quebradas e mais plano B. Foi descartada.
- **Afrouxar a regra de follow-up (20%) depois do probe 1:** descartada. O problema era o tamanho da pergunta, e foi resolvido no prompt (v2). Afrouxar facilitaria fabricar follow-up.

## Consequências e limites

- **O gabarito é otimista:** as notas humanas foram propostas pelo Claude e aprovadas pelo dono. Ele está, em parte, concordando consigo mesmo. Trocar por notas 100% humanas deixaria a medida honesta.
- **Comunicação está perto do limite:** kappa de 0,67 a 0,70 (mínimo 0,6) e viés subindo, de −0,38 para −0,44 (limite ±0,5). Ela é a área mais subjetiva, e o avaliador é sistematicamente mais rigoroso que o gabarito (viés negativo).
- **A IA não repete as notas:** duas calibrações iguais deram números um pouco diferentes. A decisão vale pela margem, não pelo número exato.
- **O detector é alarme, não muro:** moldes de texto sempre perdem variações novas. A defesa de verdade é estrutural: o envelope, o portão em código e a nota calculada pelo código a partir de provas conferidas.
- **O entrevistador alucina de vez em quando** (cita algo que o candidato não disse). A nota não é afetada, porque o avaliador só aceita prova copiada das respostas.
- **O Haiku 5.5 não tem plano B no servidor para recusas.** Uma recusa vira plano B (pergunta de reserva) no entrevistador e "sem nota" no avaliador.
- **Custo:** centavos por entrevista e por calibração.

## Quando rever esta decisão

- Trocar o modelo ou a versão de qualquer pedido. A calibração precisa ser refeita, e o código exige isso.
- Kappa ou viés de alguma área fora do limite numa nova calibração.
- Uso do plano B subindo nas entrevistas reais.
- Gabarito trocado por notas 100% humanas: calibrar de novo e atualizar este ADR.
