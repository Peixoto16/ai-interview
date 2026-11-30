# AI Interview

Um entrevistador de IA: a IA conduz a entrevista de uma vaga e, no final, o sistema dá uma nota de 0 a 100 com pontos fortes e preocupações.

> **A IA propõe; o código decide.** Agente = Modelo + Harness.

O projeto é construído **fase a fase**, como exercício de aprendizado de engenharia de IA, seguindo o livro *Se você não é o modelo, você é o harness* (Lucas Albuquerque, DEVSMAFIA, 2026).

## A ideia central

Uma IA é criativa, mas não é confiável: ela pode querer encerrar a entrevista cedo, dizer que uma pergunta é de aprofundamento sem ser, ou devolver um texto quebrado. Por isso as decisões **não ficam com a IA**. Ficam em funções puras de código (o *harness*), testadas uma a uma.

> **Regra de Ouro:** requisito mora no código (determinístico), nunca no pedido à IA (prompt).

| A IA (policy) faz | O código (harness) faz |
| --- | --- |
| propõe a próxima pergunta | valida que a proposta tem a forma certa |
| diz "acho que podemos acabar" | só deixa acabar com 6 perguntas e 2 follow-ups **verificados** |
| diz "isso é um follow-up" | confere por conta própria, pelas palavras em comum |
| dá notas de 1 a 5 por dimensão | calcula a nota final de 0 a 100 |

## Estado atual

| Fase | O que é | Estado |
| --- | --- | --- |
| 0 | Harness do projeto (CLAUDE.md, regras, hook do `.env`, subagente, skills) | feito |
| 1 | Spec em EARS, tipos e `validateConfig` | feito |
| 2 | Portão de fim, verificação de follow-up, `applyTurn`, plano B, nota final | feito |
| 3 | Threat model, detector de injeção (alarme) e replay de sessões | feito |
| 4 | Evals: IAs simuladas, golden set e régua de concordância do judge | feito |
| 5 | Integração com Claude: entrevistador e avaliador (com calibração) no terminal | feito |
| 6 | Ferramentas da IA seguras: presas à vaga, só leitura, sem ID, argumentos estritos (ainda não ligadas ao Claude) | feito |
| 7 | Backend: servidor em Node com rotas em camadas (router, controller, service, models), sessões em memória, nota no fim | feito |
| 8 a 10 | Tela, ADR, fronteira | planejado |

O Claude conduz a entrevista e dá as notas por área, no terminal ou pelo servidor (`npm run servidor`); o harness continua decidindo tudo, e a nota só sai depois que o avaliador é aprovado na calibração. Ainda não tem tela (Fase 8). O roteiro completo está em [docs/ROADMAP.md](docs/ROADMAP.md).

## Como rodar

Requisitos: [Node.js](https://nodejs.org) 22 ou mais novo (testado na v26). Uma dependência: o SDK oficial da Anthropic.

```bash
npm install
npm test             # os testes usam um "Claude falso": sem rede e sem custo
npm run calibrar     # o Claude avaliador corrige o gabarito; só aprovado ele pode dar nota (custa centavos)
npm run entrevista   # entrevista de verdade no terminal (precisa de ANTHROPIC_API_KEY no .env)
npm run servidor     # o backend em http://127.0.0.1:3000 (só no seu computador)
```

No Windows (PowerShell), use `npm.cmd` no lugar de `npm`.

### Conversando com o servidor (PowerShell)

```powershell
$s = Invoke-RestMethod -Method Post http://127.0.0.1:3000/sessoes -Body '{"vagaId":"backend"}'
$s.pergunta                                   # a 1a pergunta
Invoke-RestMethod -Method Post "http://127.0.0.1:3000/sessoes/$($s.sessionId)/respostas" -Body '{"resposta":"Construí uma API de pagamentos..."}'
Invoke-RestMethod "http://127.0.0.1:3000/sessoes/$($s.sessionId)"   # a pergunta da vez, ou o resultado no fim
```

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /sessoes` | `{"vagaId": "backend"}` | `201 {sessionId, pergunta}` |
| `POST /sessoes/<id>/respostas` | `{"resposta": "..."}` (até 4000 caracteres) | `200 {pergunta}` ou `200 {fim: true}` |
| `GET /sessoes/<id>` | — | `{encerrada: false, pergunta}` ou `{encerrada: true, resultado: {finalScore, notas, revisaoHumana}}` |

Erros: `400` pedido torto, `404` sessão ou rota que não existe, `409` entrevista encerrada ou resposta anterior ainda em andamento, `413` corpo acima de 16 KB, `503` servidor cheio. O corpo do erro é sempre `{"erro": "frase curta"}`.

Para trocar o modelo, coloque `AI_INTERVIEW_MODEL=...` no `.env` (padrão: `claude-haiku-5-5`, o mais barato). As sessões ficam em `sessoes/`, fora do git.

Os testes rodam TypeScript direto no Node (`--experimental-strip-types`) com o `node:test`. Hoje são **235 testes**, incluindo o mais importante do projeto: *uma IA mentindo em todo turno não consegue encerrar a entrevista cedo*.

## Estrutura

```
ai-interview/
├── src/harness/        # decisões: funções puras, sem rede, sem relógio, sem LLM
│   ├── types.ts        # formato dos dados
│   ├── config.ts       # números padrão (6 / 2 / 12) e validateConfig
│   ├── gate.ts         # o portão: pode encerrar agora?
│   ├── followup.ts     # confere se uma pergunta aprofunda a resposta anterior
│   ├── proposal.ts     # valida a proposta da IA (entra como `unknown`)
│   ├── turn.ts         # applyTurn: um turno da entrevista (padrão reducer) e plano B
│   └── score.ts        # nota final calculada em código
├── src/evals/          # evals: regras que sempre valem e régua de concordância do judge
├── src/policy/         # a IA entrevistadora: o que ela vê (context.ts) e a chamada ao Claude (claude.ts)
├── src/judge/          # a IA avaliadora: o que ela vê, a conferência das notas e provas, e a calibração
├── src/llm/            # o contrato de uma chamada à IA, o envelope e o prazo (usados pelas duas IAs)
├── src/tools/          # as ferramentas da IA (só leitura, presas à vaga da sessão; VC-12)
├── src/loop/           # o laço: o passo (darPasso, igual no terminal e no servidor), a avaliação do fim
├── src/store/          # onde ficam as sessões em andamento (memória, atrás de uma interface)
├── src/api/            # o backend, em camadas:
│   ├── servidor.ts     #   a porta HTTP (node:http) e o limite de 16 KB
│   ├── router.ts       #   endereço → controller (a recepcionista)
│   ├── controllers/    #   confere o formato e traduz erro em código HTTP (o garçom)
│   ├── services/       #   trava, passo, salva, avalia; não conhece HTTP (o chefe de cozinha)
│   ├── models/         #   formatos de entrada e de saída, e os erros com nome
│   └── app.ts          #   monta as camadas: criarApi
├── src/cli/            # `npm run entrevista`, `npm run calibrar` e `npm run servidor`
├── vagas/              # as vagas (título, descrição, 1a pergunta, pergunta de reserva)
├── evals/              # golden set (o gabarito com nota humana) e o resultado da calibração
├── test/               # um teste por critério da spec (nome cita o VC)
├── docs/
│   ├── spec.md         # as regras da entrevista (VC-01 a VC-25)
│   ├── loop-spec.md    # como o laço com o Claude funciona (Fase 5)
│   ├── adr/            # registros de decisão (Claude Haiku, ferramentas não ligadas, backend em Node)
│   ├── contrato-harness.md
│   └── ROADMAP.md      # as fases do projeto
└── .claude/            # regras, hook e agentes para o Claude Code trabalhar no projeto
```

## As regras da entrevista

Escritas em [docs/spec.md](docs/spec.md) como frases testáveis (formato EARS). Em resumo:

- **6** perguntas no mínimo, **2** follow-ups verificados no mínimo, **12** perguntas no máximo.
- A primeira pergunta nunca é follow-up.
- Se a resposta da IA vier inválida, entra uma pergunta de reserva da vaga, que nunca encerra.
- A nota final é uma conta sobre notas de 1 a 5 por dimensão (profundidade técnica 40%, resolução de problemas 25%, comunicação 20%, adequação à vaga 15%). A IA nunca informa a nota final.

## Segurança

- A resposta do candidato é **dado não confiável**: nunca é seguida como instrução.
- A chave da API fica só em `.env` (use `.env.example` como modelo). O arquivo `.env` nunca vai para o git.
- Saída de IA entra como `unknown` e é validada antes de ser usada.

## Como contribuir

A branch `main` é protegida: toda mudança entra por Pull Request. Siga o fluxo da spec: regra na spec, teste que falha, código mínimo, `npm test` verde.
