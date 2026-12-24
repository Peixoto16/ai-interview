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
| 8 | Tela no navegador: frontend em camadas (domínio, api, estado, controlador, telas), servido pelo mesmo servidor | feito |
| 9 | Probe da API (medir, não supor) e ADR com evidência | feito |
| 10 | Feedback para o candidato: um 3º agente (orientador) explica a nota por área, e o código confere antes de mostrar | feito |

O Claude conduz a entrevista e dá as notas por área, no terminal ou no navegador (`npm run servidor` e abrir `http://127.0.0.1:3000/`); o harness continua decidindo tudo, e a nota só sai depois que o avaliador é aprovado na calibração. A tela só mostra o que o servidor manda: não conta perguntas nem decide o fim. O roteiro completo está em [docs/ROADMAP.md](docs/ROADMAP.md).

## Como rodar

Requisitos: [Node.js](https://nodejs.org) 22 ou mais novo (testado na v26). Dependências: o SDK oficial da Anthropic (servidor) e o React (tela); para construir e testar a tela, o Vite e o Vitest.

```bash
npm install
npm test             # constrói a tela e roda todos os testes (Claude falso: sem rede e sem custo)
npm run build        # constrói a tela (React) em web/dist/: rode antes do servidor
npm run calibrar     # o Claude avaliador corrige o gabarito; só aprovado ele pode dar nota (custa centavos)
npm run entrevista   # entrevista de verdade no terminal (precisa de ANTHROPIC_API_KEY no .env)
npm run servidor     # servidor + tela: abra http://127.0.0.1:3000/ no navegador (só no seu computador)
npm run web:dev      # a tela com recarga automática enquanto você edita (com o servidor ligado em outro terminal)
npm run probe        # testa as suposições sobre a API do Claude e grava a evidência em evidencias/ (custa centavos)
npm run banco:subir  # liga o Postgres no Docker (só no seu computador, porta 5433)
npm run entrevistas  # lista as entrevistas guardadas no banco; com `-- <id>`, mostra uma por dentro
npm run contas       # lista as contas; `-- nova-senha <e-mail>` cria uma senha, `-- apagar <e-mail>` apaga
npm run gastos       # quanto o servidor gastou com o Claude nos últimos dias
```

### Guardar as entrevistas (Postgres no Docker)

Sem banco, o servidor guarda as entrevistas na memória e elas somem ao desligar. Para guardar:

1. Tenha o [Docker](https://www.docker.com) instalado e rode `npm.cmd run banco:subir`.
2. Copie a linha `DATABASE_URL=...` do `.env.example` para o seu `.env`.
3. Ligue o servidor. A última linha da partida diz onde as entrevistas estão guardadas.

As entrevistas ficam no banco por 30 dias sem uso e depois são apagadas. O servidor escreve um log, uma linha JSON por pedido, turno e fim, que **nunca** mostra o que o candidato escreveu. Para ler uma entrevista inteira, use `npm.cmd run entrevistas`.

No Windows (PowerShell), use `npm.cmd` no lugar de `npm`.

### Contas e teto de gasto

Só faz entrevista quem cria uma conta na tela (nome, e-mail e senha) e entra. Cada entrevista é da conta que a começou, e cada conta começa no máximo 3 por dia.

```powershell
npm.cmd run contas                             # quem tem conta e quantas entrevistas guardadas
npm.cmd run contas -- nova-senha ana@x.com     # a pessoa esqueceu: sorteia uma senha nova (aparece uma vez só)
npm.cmd run contas -- apagar ana@x.com         # apaga a conta E as entrevistas dela (não tem volta)
npm.cmd run gastos                             # o gasto de hoje contra o teto, e dos últimos dias
```

- **Teto:** `TETO_DIARIO_USD` no `.env` (padrão: 1 dólar). No teto, ninguém começa entrevista nova e quem está no meio termina. No dobro, o servidor para de chamar o Claude: as perguntas viram a de reserva e a entrevista fica sem nota.
- **Sem banco:** as contas também ficam na memória e somem quando o servidor desliga.
- **Coloque também um limite mensal no painel da Anthropic.** Ele é a última trava: uma chamada que passa do prazo é repetida sozinha, e a primeira tentativa pode ser cobrada sem o nosso teto ver. `npm run entrevista`, `calibrar` e `probe` também não passam pelo teto.

### Publicar (Render + Neon, plano grátis)

O site vai para a internet com uma chave só: `PUBLICADO=sim`. Ela abre a porta para fora, põe `Secure` no cookie (só viaja em HTTPS) e passa a ler o endereço da pessoa do cabeçalho `CF-Connecting-IP`. Sem ela, o servidor só atende o próprio computador. Cadastro e entrada têm limite por endereço (5 contas por hora, 20 entradas a cada 15 min). Publicado, o servidor não liga sem `DATABASE_URL` (na memória, o teto do dia zeraria cada vez que o site dorme). Detalhes e o que se perde no plano grátis: [ADR 0011](docs/adr/0011-hospedagem-render-neon.md).

1. **Neon** (o banco): crie a conta e um projeto na região AWS US East (N. Virginia). Copie a *connection string* (ela termina com `sslmode=require`). Não cole em lugar nenhum além do Render.
2. **Render** (o site): entre com o GitHub, *New* → *Blueprint* → este repositório, branch `main`. O Render lê o `render.yaml` e pede os dois segredos: `ANTHROPIC_API_KEY` e `DATABASE_URL` (a do Neon).
3. **Anthropic:** ponha um limite mensal no painel. É a última trava.
4. **Conferir:** abra o endereço `.onrender.com`. No log do Render deve aparecer `Servidor no ar: escutando em 0.0.0.0` e nenhuma linha com `semEndereco` (o aviso só aparece no cadastro e na entrada).
5. **Conferir que ninguém escapa do limite inventando o endereço:** do seu PC, 6 cadastros vazios, cada um com um `CF-Connecting-IP` inventado. Os 5 primeiros dão 400 (corpo vazio, nenhuma conta é criada) e o 6º tem que dar **429**. Se der 400, a Cloudflare não está reescrevendo o cabeçalho: não divulgue o site e reveja o ADR 0011.

```powershell
$site = "https://SEU-SITE.onrender.com"
1..6 | ForEach-Object { try { (Invoke-WebRequest -Method Post -Uri "$site/contas" -Headers @{ "CF-Connecting-IP" = "203.0.113.$_" } -Body "{}" -UseBasicParsing).StatusCode } catch { $_.Exception.Response.StatusCode.value__ } }
```

Para usar `contas`, `gastos` e `entrevistas` com o banco publicado, ponha a URL do Neon só no terminal (ela vale mais que a do `.env`). Digite-a escondida: escrita direto no comando, ela ficaria salva em texto puro no histórico do PowerShell. Feche o terminal no fim.

```powershell
$s = Read-Host "URL do Neon" -AsSecureString
$env:DATABASE_URL = [System.Net.NetworkCredential]::new("", $s).Password
npm.cmd run gastos
```

O site grátis dorme depois de 15 minutos sem acesso: o primeiro acesso demora perto de 1 minuto.

### Testar a tela sem gastar nada (PowerShell)

Com uma chave falsa e a IA apontada para um endereço que não existe, toda pergunta vira a pergunta de reserva (plano B). Dá para fazer a entrevista inteira no navegador sem custo:

```powershell
npm.cmd run build
$env:ANTHROPIC_API_KEY="falsa"; $env:ANTHROPIC_BASE_URL="http://127.0.0.1:9"; npm.cmd run servidor
```

Essas chamadas falham sem custo, mas o servidor não tem como saber disso: ele anota o valor reservado no gasto do dia. Feche o terminal depois, para as variáveis falsas não valerem na próxima vez.

### Conversando com o servidor (PowerShell)

```powershell
# `-SessionVariable eu` guarda o cookie de quem entrou; `-WebSession $eu` mostra o cookie nos outros pedidos
Invoke-RestMethod -Method Post http://127.0.0.1:3000/contas -Body '{"nome":"Ana","email":"ana@x.com","senha":"uma-senha-boa"}' -SessionVariable eu
$s = Invoke-RestMethod -Method Post http://127.0.0.1:3000/sessoes -Body '{"vagaId":"backend"}' -WebSession $eu
$s.pergunta                                   # a 1a pergunta
Invoke-RestMethod -Method Post "http://127.0.0.1:3000/sessoes/$($s.sessionId)/respostas" -Body '{"resposta":"Construí uma API de pagamentos..."}' -WebSession $eu
Invoke-RestMethod "http://127.0.0.1:3000/sessoes/$($s.sessionId)" -WebSession $eu   # a pergunta da vez, ou o resultado no fim
```

| Rota | Corpo | Resposta |
|---|---|---|
| `POST /contas` | `{"nome", "email", "senha"}` | `201 {nome}` e o cookie de entrada |
| `POST /entrar` | `{"email", "senha"}` | `200 {nome}` e o cookie de entrada |
| `POST /sair` | — | `200 {}` |
| `GET /conta` | — | `200 {nome}` ou `401` |
| `GET /vagas` | — | `200 {vagas: [{id, titulo, descricao}]}` |
| `POST /sessoes` | `{"vagaId": "backend"}` | `201 {sessionId, pergunta}` |
| `POST /sessoes/<id>/respostas` | `{"resposta": "..."}` (até 4000 caracteres) | `200 {pergunta}` ou `200 {fim: true}` |
| `GET /sessoes/<id>` | — | `{encerrada: false, pergunta}` ou `{encerrada: true, resultado: {finalScore, notas, revisaoHumana}}` |

Erros: `400` pedido torto, `401` precisa entrar (ou e-mail e senha errados), `403` pedido vindo de outro site, `404` rota que não existe, ou sessão que não existe ou é de outra conta, `409` entrevista encerrada, resposta anterior ainda em andamento ou e-mail que já tem conta, `413` corpo acima de 16 KB, `429` teto do dia, limite da conta ou muitas senhas erradas, `503` servidor cheio. O corpo do erro é sempre `{"erro": "frase curta"}`.

Para trocar o modelo, coloque `AI_INTERVIEW_MODEL=...` no `.env` (padrão: `claude-haiku-5-5`, o mais barato). As sessões ficam em `sessoes/`, fora do git.

Os testes rodam TypeScript direto no Node (`--experimental-strip-types`) com o `node:test`. Hoje são **700 testes** (656 no `node --test` e 44 de tela no Vitest), incluindo o mais importante do projeto: *uma IA mentindo em todo turno não consegue encerrar a entrevista cedo*.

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
├── src/conta/          # login: senha em hash, entrada (token) e freio de tentativas (etapa A)
├── src/gasto/          # preços do Claude e o orçamento do dia: reserva antes, acerto depois (etapa A)
├── src/store/          # onde ficam sessões, contas e gastos (memória ou Postgres, atrás de uma interface)
├── src/api/            # o backend, em camadas:
│   ├── servidor.ts     #   a porta HTTP (node:http), o limite de 16 KB e o limite por endereço (etapa C)
│   ├── limite-por-endereco.ts # o contador por endereço: 5 contas/hora, 20 entradas/15 min (VC-61)
│   ├── estaticos/      #   entrega o build da tela, web/dist/ (lido na partida; o caminho pedido nunca vira caminho de disco)
│   ├── router.ts       #   endereço → controller (a recepcionista)
│   ├── controllers/    #   confere o formato e traduz erro em código HTTP (o garçom)
│   ├── services/       #   trava, passo, salva, avalia; não conhece HTTP (o chefe de cozinha)
│   ├── models/         #   formatos de entrada e de saída, e os erros com nome
│   └── app.ts          #   monta as camadas: criarApi
├── src/orientador/     # o 3º agente: explica a nota ao candidato; o verificador em código decide se o texto sai (Fase 10)
├── src/probe/          # o probe: 7 perguntas sobre a API do Claude (medir, não supor; Fase 9)
├── src/cli/            # `npm run entrevista`, `entrevistas`, `contas`, `gastos`, `calibrar`, `servidor` e `probe`
├── web/                # a TELA em React (roda no navegador, nunca vê a chave), em camadas:
│   ├── index.html      #   a casca (entrada do Vite)
│   ├── vite.config.js  #   build em web/dist/ e o atalho de desenvolvimento
│   ├── estilos/        #   tokens (cores e tema claro/escuro), base, componentes, telas
│   ├── src/
│   │   ├── main.jsx    #   liga tudo; único que mexe no navegador (endereço, tema salvo)
│   │   ├── App.jsx     #   escolhe a tela pelo estado e repassa os cliques ao controlador
│   │   ├── dominio/    #   regras puras da tela (testadas no Node)
│   │   ├── api/        #   o único que fala com o servidor (caminho relativo, prazo de 90 s)
│   │   ├── estado/     #   a "comanda" (loja.js) e a ponte com o React (usar-loja.js)
│   │   ├── controlador/#   orquestra: clique → api → estado (não decide a entrevista)
│   │   ├── telas/      #   vagas, entrevista, avaliando, resultado (.tela.jsx: só desenham)
│   │   └── componentes/#   cabeçalho, botão de tema, aviso
│   └── dist/           #   o build (gerado; fora do git)
├── evidencias/         # o resultado de cada probe (a prova que o ADR 0006 cita)
├── vagas/              # as vagas (título, descrição, 1a pergunta, pergunta de reserva)
├── evals/              # golden set (o gabarito com nota humana) e o resultado da calibração
├── test/               # um teste por critério da spec (nome cita o VC); test/web/ = a tela (*.test.jsx rodam no Vitest)
├── docs/
│   ├── spec.md         # as regras da entrevista (VC-01 a VC-62)
│   ├── loop-spec.md    # como o laço com o Claude funciona (Fase 5)
│   ├── adr/            # registros de decisão (Claude Haiku, ferramentas, backend em Node, tela, React, probe, ..., hospedagem)
│   ├── contrato-harness.md
│   └── ROADMAP.md      # as fases do projeto
├── render.yaml         # como o Render monta e liga o site (sem segredo: a chave e o banco vão no painel)
├── .node-version       # o Node da hospedagem (24, o mesmo do CI)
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
- O feedback para o candidato (Fase 10) só é escrito quando há nota e nenhuma bandeira, e só aparece se passar no verificador em código (sem números de nota, sem falar do sistema, citação conferida).
- A tela nunca recebe a chave e só fala com o próprio servidor. Texto vindo do servidor é mostrado como texto (o React faz isso; `dangerouslySetInnerHTML` é proibido por teste), e a página tem CSP: o navegador só roda script deste servidor.

## Como contribuir

A branch `main` é protegida: toda mudança entra por Pull Request. Siga o fluxo da spec: regra na spec, teste que falha, código mínimo, `npm test` verde.
