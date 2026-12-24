# SPEC: Entrevista conduzida por IA (v1)

Fonte da verdade para o comportamento da entrevista. Critérios em EARS; cada um vira teste.

## Outcomes
- Uma pessoa é entrevistada por uma IA sobre uma vaga escolhida e recebe, ao final, uma nota (0 a 100) com pontos fortes e preocupações.

## Scope boundaries
- DENTRO: entrevista por turnos de texto, com voz opcional no navegador (VC-41 a VC-46), follow-ups, nota final com evidência, sessão salva como registro reproduzível.
- FORA (v1): vídeo, vários entrevistadores, banco de dados persistente só a partir da etapa B (VC-36).

## Constraints
- A chave da API nunca chega ao navegador.
- A resposta do candidato é NÃO CONFIÁVEL (superfície de prompt injection).
- Reprodutibilidade: a mesma sessão salva, com as saídas da IA gravadas, produz a mesma nota.

## Prior decisions
- A IA é a policy (só propõe). O código é o harness (decide e impõe).
- A nota final é calculada em código, nunca pela IA.
- Config padrão: minQuestions=6, minFollowUps=2, maxQuestions=12; pesos: technical_depth 0.40, problem_solving 0.25, communication 0.20, role_fit 0.15.

## Verification criteria (EARS)
- VC-01 O sistema NÃO DEVE aceitar pedido de encerramento da IA antes de registrar pelo menos 6 perguntas e 2 follow-ups VERIFICADOS.
- VC-02 QUANDO a IA propõe encerrar E os mínimos foram atingidos, o sistema DEVE encerrar e registrar o motivo "gate".
- VC-03 ENQUANTO os mínimos não foram atingidos, o sistema NÃO DEVE encerrar por pedido da IA.
- VC-04 SE a entrevista atingir o máximo de perguntas, ENTÃO o sistema DEVE encerrar, registrar o motivo "max" e marcar como incompleta se os mínimos não foram atingidos. Se no mesmo turno valer o VC-02 (IA quer encerrar E mínimos atingidos), o motivo é "gate".
- VC-05 O sistema DEVE tratar a primeira pergunta como não follow-up.
- VC-06 O sistema NÃO DEVE aceitar config com máximo < mínimo, nem minFollowUps > minQuestions - 1, nem pesos que não somam 1.
- VC-07 Um follow-up é VERIFICADO se a pergunta compartilha >= 2 palavras de conteúdo com a resposta anterior E elas somam >= 20% das palavras de conteúdo da pergunta. O campo `isFollowUp` da IA DEVE ser ignorado. A pergunta de reserva (VC-10) e a pergunta de troca de assunto (VC-59) NUNCA contam como follow-up.
- VC-08 SE a resposta do candidato contém padrão de injeção, ENTÃO o sistema DEVE levantar uma bandeira que a opinião da IA não derruba. O detector só lê falas do candidato. A bandeira não encerra a entrevista (alarme, não muro), e o follow-up de um turno com bandeira NÃO conta como verificado.
- VC-09 O sistema DEVE calcular a nota final por função determinística sobre notas por dimensão (inteiros de 1 a 5, sem repetir nem faltar) e NÃO DEVE aceitar nota final vinda da IA.
- VC-10 SE a proposta da IA vier inválida, ENTÃO o sistema DEVE usar a pergunta de reserva ligada à vaga, que nunca encerra, e registrar o motivo.
- VC-11 O replay de uma sessão salva DEVE recalcular contadores, motivo de fim, bandeiras e nota sem chamar a IA e obter os valores gravados. Qualquer diferença entre o gravado e o recalculado DEVE ser apontada campo a campo.
- VC-12 As ferramentas da IA DEVEM ser criadas pelo servidor já presas à vaga da sessão (closure), ser só de leitura e NÃO DEVEM ter parâmetro de ID. SE a IA pedir uma ferramenta que não existe, ou mandar argumento fora do schema (chave a mais, tipo errado, valor fora da lista), ENTÃO o sistema DEVE recusar e registrar o erro, nunca ignorar em silêncio. O que a ferramenta devolve NÃO DEVE permitir mudar os dados da sessão.
- VC-13 A IA avaliadora (judge) NÃO DEVE ser usada a menos que, no golden set (12+ entrevistas com nota humana), tenha kappa quadrático >= 0,6 no geral E em cada área, E viés médio de no máximo 0,5 ponto no geral E em cada área. Com menos de 12 entrevistas, o portão DEVE reprovar. Os limites são fixos (não ajustáveis por quem chama). O judge NÃO DEVE receber a nota humana, e a nota dele entra como dado não confiável: exatamente as 4 áreas, inteiros de 1 a 5, nada a mais; senão, erro apontando a entrevista e a área.

### Fase 5: o laço com o Claude (ver `docs/loop-spec.md`)
- VC-14 SE a chamada à IA entrevistadora falhar (erro, demora acima do limite, recusa, resposta fora do formato), ENTÃO o sistema DEVE usar a pergunta de reserva (VC-10), registrar o motivo e seguir a entrevista, sem mostrar erro ao candidato. QUANDO a chamada passar do limite de tempo, o sistema DEVE cancelá-la (não deixar o pedido rodando por trás).
- VC-15 A janela da IA entrevistadora DEVE conter só o papel, a vaga, a regra de encerramento e a conversa, e NÃO DEVE conter contadores, mínimos, máximo nem regras de nota. A fala do candidato DEVE ir delimitada como dado, e o candidato NÃO DEVE conseguir fechar o delimitador.
- VC-16 O sistema DEVE fazer no máximo uma chamada à IA entrevistadora por pergunta respondida, e o laço DEVE terminar em no máximo `maxQuestions` turnos.
- VC-17 A sessão salva DEVE conter a saída bruta de cada chamada (inclusive o texto recebido nas que falharam), o modelo que RESPONDEU (não só o pedido) e a versão do prompt, e o replay dela (VC-11) DEVE bater. A sessão DEVE ser gravada a cada turno, para uma entrevista interrompida não se perder.
- VC-19 A IA avaliadora DEVE ver só a vaga, o critério de cada área e a entrevista (fala do candidato no envelope, VC-15), e NÃO DEVE ver nota humana, pesos nem a conta da nota final. Ela devolve, para cada uma das 4 áreas, uma nota e um trecho copiado de uma RESPOSTA do candidato como prova. O sistema DEVE conferir a nota (VC-13: exatamente as 4 áreas, inteiros de 1 a 5, nada a mais) e que cada trecho existe nas respostas do candidato (comparando sem o escape do envelope), tem pelo menos 3 palavras (ou é uma resposta inteira mais curta) e não tem padrão de injeção (VC-08). SE algo falhar (formato, trecho inventado, erro, demora, recusa), ENTÃO a entrevista DEVE ficar sem nota, com o motivo e a saída bruta gravados, para revisão humana: nunca uma nota inventada.
- VC-20 O sistema NÃO DEVE dar nota com a IA avaliadora a menos que exista uma calibração gravada aprovada pelo portão (VC-13) para o MESMO modelo, a MESMA versão do pedido do avaliador e o MESMO gabarito (impressão digital do golden set). O modelo que RESPONDEU a avaliação DEVE ser um dos que responderam na calibração; senão, sem nota. Cada modelo e versão tem a sua calibração (uma não apaga a outra). Qualquer falha numa entrevista do gabarito durante a calibração DEVE reprovar.
- VC-18 A vaga lida de arquivo é dado de fora: DEVE ter exatamente `titulo`, `descricao`, `openingQuestion` e `fallbackQuestion`, todos texto não vazio, e `switchQuestions`, uma lista de 1 a 6 textos não vazios de até 300 caracteres (as perguntas de troca de assunto, VC-59); senão, erro claro apontando o campo.

### Fase 7: o servidor (backend)
- VC-21 A rota NÃO DEVE decidir nada da entrevista (contar, encerrar, follow-up, nota): ela só confere o formato do pedido, chama o passo do laço (o mesmo do terminal) e devolve. O passo DEVE gerar a mesma sessão gravada que o laço do terminal para as mesmas respostas e as mesmas saídas da IA.
- VC-22 O `sessionId` DEVE ser gerado pelo servidor (aleatório) e vir só do caminho da rota. A vaga da sessão DEVE vir do registro da sessão no servidor. Corpo com chave fora do formato (ex.: `sessionId`, `vagaId` na resposta) DEVE ser recusado com 400.
- VC-23 SE o pedido for inválido (JSON quebrado, corpo acima de 16 KB, resposta vazia ou acima de 4000 caracteres, vaga desconhecida), ENTÃO 400 (ou 413 para corpo grande); sessão inexistente: 404; resposta para sessão encerrada: 409. A resposta de erro DEVE ser só uma frase curta, sem detalhe interno.
- VC-24 ENQUANTO uma resposta de uma sessão está sendo processada, outra resposta para a mesma sessão DEVE receber 409 e NÃO DEVE mudar nada. A trava DEVE ser solta mesmo se o processamento falhar.
- VC-25 Nenhuma resposta do servidor DEVE conter a chave da API, a saída bruta da IA, contadores ou o detalhe das bandeiras. No fim, o candidato vê só a nota final, a nota por área, se a entrevista vai para revisão humana e o feedback verificado (VC-35). As sessões ficam num store atrás de uma interface (criar, ler, salvar), em memória na v1, com no máximo 1000 sessões (acima disso, 503). Sessões vencem para o store não lotar para sempre: em andamento sem uso há mais de 30 min sai; encerrada fica 24 h (para o candidato ver a nota) e sai; ocupada (avaliando) nunca sai. Se faltar a nota de alguma das 4 áreas, o candidato vê `notas: null` e a entrevista vai para revisão humana. SE a avaliação do fim falhar, ENTÃO o candidato DEVE receber o fim normal (`{fim: true}`), e a sessão DEVE ficar gravada sem nota, com o motivo (só no servidor), e ir para revisão humana.

### Fase 8: a tela (frontend)
- VC-26 `GET /vagas` DEVE devolver só `id`, `titulo` e `descricao` de cada vaga, em ordem de `id`, e NÃO DEVE devolver as perguntas da vaga. Outro método: 405.
- VC-27 O servidor DEVE entregar a tela só a partir dos arquivos de `web/dist/` (o build da tela) lidos na partida (o `index.html` em `/` e os `.js` e `.css`, sem arquivos ocultos), só com `GET`, com os cabeçalhos de segurança (CSP sem nada inline, nosniff, no-referrer, no-store). O caminho do pedido NUNCA vira caminho de disco. Qualquer outro caminho fora da API: 404.
- VC-28 A tela NÃO DEVE conter a chave, NÃO DEVE falar com outro endereço além do próprio servidor (só caminhos relativos) e NÃO DEVE importar nada de `src/`.
- VC-29 Texto vindo do servidor (pergunta, erro, título) DEVE ser mostrado como texto, nunca interpretado como HTML (`dangerouslySetInnerHTML`, `innerHTML` e afins são proibidos).
- VC-30 A tela NÃO DEVE decidir nada da entrevista: mostra a pergunta do servidor e só mostra o fim quando o servidor diz `fim`. ENQUANTO envia, NÃO DEVE enviar de novo. Resposta vazia ou acima de 4000 caracteres não é enviada. SE o envio falhar, ENTÃO o texto digitado DEVE continuar na caixa.
- VC-31 O frontend (React, `web/src/`) DEVE respeitar as camadas: `dominio/` não importa nada; só `api/cliente.js` usa `fetch`; `telas/` e `componentes/` importam só `react`, `dominio/` e `componentes/`; só `App.jsx` e `main.jsx` importam `api/`, `controlador/` e `estado/`; endereço, histórico, tema salvo e tema do sistema só em `main.jsx`; sem estilo inline. Conferido por teste.

### Fase 9: medir, não supor (probe)
- VC-32 O probe DEVE fazer uma chamada real para cada suposição do sistema sobre a API do modelo (P1 o modelo pedido responde; P2 e P3 a saída estruturada do entrevistador e do avaliador passa na conferência do harness, 3 vezes cada; P4 `effort` aceito; P5 `temperature` recusado; P6 corte por tamanho vira falha tratada; P7 tempo das chamadas), registrar para cada uma se passou, o status, um detalhe curto e o tempo. Uma falha numa pergunta NÃO DEVE impedir as outras, e cada chamada tem prazo. SE alguma pergunta não passar, ENTÃO o probe DEVE sair com erro.
- VC-33 O relatório do probe NÃO DEVE conter a chave da API nem a resposta inteira do modelo (detalhe de no máximo 200 caracteres), e o probe só usa dados de mentira (nenhuma sessão real de candidato).

### Fase 10: feedback para o candidato (o orientador)
- VC-34 O orientador DEVE receber só a vaga, os critérios, a transcrição (resposta do candidato no envelope, VC-15) e as notas por área, e NÃO DEVE receber pesos, nota final, bandeiras nem regras internas. A saída dele entra como dado não confiável e DEVE passar pelo verificador em código: exatamente as 4 áreas com `bom`, `melhorar`, `citacao` e `dica` (texto não vazio, nada a mais); `bom`, `melhorar` e `dica` com até 300 caracteres e `citacao` com até 200; a citação existe numa RESPOSTA do candidato e tem pelo menos 3 palavras (ou é a resposta inteira); nenhum campo fala de número de nota nem do funcionamento interno; nenhum campo tem padrão de injeção. SE qualquer regra falhar, ENTÃO o feedback inteiro DEVE ser descartado e o motivo gravado só no servidor.
- VC-35 O orientador SÓ DEVE ser chamado quando a entrevista tem nota E não tem nenhuma bandeira de injeção. O candidato DEVE ver o feedback verificado (por área: o que funcionou, onde dava para ser mais claro, a citação e a dica) junto com a nota; sem feedback verificado, vê só a nota, sem erro. O feedback NÃO DEVE mudar a nota, o portão, as bandeiras nem o replay.

### Ao subir para a web, etapa B: guardar e enxergar
- VC-36 QUANDO o servidor tiver `DATABASE_URL`, o sistema DEVE guardar as sessões no Postgres a cada resposta; sem `DATABASE_URL`, na memória, com um aviso na partida. Os dois stores DEVEM se comportar igual (os mesmos testes: id sorteado, trava VC-24, limite e vencimento VC-25), e a sessão lida DEVE ser igual à salva (o replay VC-11 continua batendo). Uma sessão no Postgres DEVE continuar depois que o servidor reinicia. Toda consulta DEVE usar parâmetros, nunca texto do pedido dentro do SQL.
- VC-37 O sistema DEVE apagar do banco, de vez, toda sessão sem uso há mais de 30 dias, ao ligar e a cada hora.
- VC-38 SE o banco não responder durante um pedido, ENTÃO o sistema DEVE responder 503 com "serviço indisponível, tente de novo", sem detalhe interno, soltar a trava da sessão e continuar de pé. SE o banco não aceitar a nota do fim, ENTÃO o sistema DEVE tentar de novo (até 3 tentativas, e só enquanto não passar de 5 s) e, se não conseguir, o candidato DEVE receber o fim normal e a sessão DEVE ficar encerrada sem nota, para revisão humana. SE o banco não responder na partida, ENTÃO o servidor NÃO DEVE ligar e DEVE dizer como subir o banco.
- VC-39 O servidor DEVE registrar uma linha JSON por pedido da API (método, caminho sem `?`, status, tempo e, se a pessoa cortou a conexão, `abortado`), por turno (sessão, número, se foi plano B e o tipo do motivo, se o follow-up foi verificado, tempo), no fim (motivo do fim, incompleta, perguntas, nota ou o tipo do motivo de "sem nota", número de bandeiras, se o feedback saiu, se a nota foi gravada, tempo) e por erro (onde, nome e código). O log NÃO DEVE conter a resposta do candidato, a saída bruta da IA, a chave, os motivos escritos pelo avaliador ou pelo orientador, nem a mensagem do erro. Cada valor DEVE ser texto de até 200 caracteres, número, sim/não ou vazio.
- VC-40 `npm run entrevistas` DEVE listar as sessões do banco (mais recentes primeiro: id, vaga, data, perguntas, nota) e, com um id, mostrar cada pergunta (nova, aprofundamento verificado ou plano B) com a resposta, a nota por área e se o feedback saiu. Ele só lê e roda só no computador do dono.

### Voz na tela (opcional, ADR 0009)
- VC-41 A voz DEVE começar desligada e só ligar por um clique da pessoa. Com a voz desligada, negada ou sem suporte, a entrevista por texto DEVE funcionar igual.
- VC-42 QUANDO chegar uma pergunta com a voz ligada, a tela DEVE lê-la em voz alta e, ao terminar, abrir o microfone. ENQUANTO lê, o microfone NÃO DEVE estar aberto. SE o navegador não avisar o fim da leitura, ENTÃO um tempo máximo DEVE abrir o microfone. A voz escolhida DEVE ser em pt-BR, nesta ordem: uma "Natural", a Daniel, a do Google, qualquer outra.
- VC-43 O texto falado DEVE entrar só no campo de resposta, visível e editável, e ser enviado pelo mesmo caminho do texto digitado (VC-08, VC-15, VC-23 e VC-30 valem igual). Texto que chegar depois do envio DEVE ser descartado. QUANDO a página ficar escondida (outra aba), a tela DEVE parar a voz, manter o texto e avisar.
- VC-44 QUANDO a pessoa ficar 3 s sem falar, com texto que pode ser enviado, a tela DEVE contar 3, 2, 1 e enviar. Falar cancela a contagem; digitar, clicar na caixa ou andar nela com as setas cancela e fecha o microfone, mantendo o texto. O botão "Terminei" envia na hora, menos no primeiro meio segundo (clique duplo). A resposta NÃO DEVE sair sozinha sem a contagem ter aparecido, nem se o computador dormir no meio. Texto vazio ou acima de 4000 caracteres NÃO DEVE ser enviado sozinho. A tela DEVE lembrar de conferir os termos técnicos, que a escuta costuma errar.
- VC-45 SE o microfone falhar (negado ou ausente), ENTÃO a tela DEVE mostrar um aviso curto, manter o texto e deixar digitar. SE a escuta encerrar sozinha ou a rede cair, ENTÃO a tela DEVE manter o que foi dito e voltar a ouvir, no máximo 5 vezes seguidas sem texto novo; depois disso, avisar. Depois de uma queda de rede, a resposta só PODE ser enviada sozinha se chegar fala nova (a pessoa pode ter falado sem ser ouvida), e a tela DEVE explicar isso.
- VC-46 A tela DEVE avisar, antes de ligar a voz, que o navegador pode mandar o áudio para a empresa dele. O áudio NÃO DEVE ser gravado nem mandado para o nosso servidor. Só `web/src/voz/` usa a Web Speech API, e só `main.jsx` importa `voz/`.

### Ao subir para a web, etapa A: proteger a carteira (ADR 0010)
- VC-47 O sistema SÓ DEVE começar, responder ou mostrar uma entrevista para quem entrou na conta. Quem confere é o servidor, nunca a tela. Sem entrada válida, a resposta é 401.
- VC-48 QUANDO a pessoa criar a conta (nome, e-mail e senha de 8 a 128 caracteres), o sistema DEVE guardar a senha só como hash `scrypt` com sal próprio. Um e-mail DEVE ter no máximo uma conta, sem diferenciar maiúsculas. O e-mail não é confirmado nesta versão.
- VC-49 `npm run contas` DEVE listar as contas, criar senha nova (mostrada uma vez, e encerra as entradas da conta) e apagar uma conta com as entrevistas dela.
- VC-50 QUANDO o gasto do dia (America/Sao_Paulo) chegar ao teto (`TETO_DIARIO_USD`, padrão 1), o sistema DEVE recusar entrevistas novas, sem gastar a vez da conta, e deixar terminar as que estão em andamento.
- VC-51 Antes de cada chamada ao Claude, o servidor DEVE reservar o pior custo possível dela; SE o gasto do dia mais a reserva passar de 2 vezes o teto, ENTÃO a chamada NÃO DEVE ser feita e vale o plano B (na avaliação: sem nota, revisão humana). Depois da resposta, a reserva DEVE virar o custo real do `usage`. SE não der para saber o custo (prazo, conexão cortada), ENTÃO a reserva DEVE ficar como gasto. SE o modelo não tiver preço cadastrado ou o teto for inválido, ENTÃO o servidor NÃO DEVE ligar.
- VC-52 No máximo 5 chamadas ao Claude ao mesmo tempo; as outras DEVEM esperar a vez dentro do prazo que já têm. Quem desiste na fila NÃO DEVE chamar nem gastar.
- VC-53 A tela DEVE pedir login antes da lista de vagas, com opção de criar conta e aviso do que é guardado. SE a entrada vencer no meio, ENTÃO a tela DEVE pedir login e voltar à mesma entrevista com o texto digitado. A senha NÃO DEVE ir para o endereço, para o estado da tela nem ser salva por ela.
- VC-54 O servidor DEVE registrar o gasto de cada chamada (tokens, micro-dólares e total do dia), e `npm run gastos` DEVE mostrar os últimos 7 dias com uso: total, entrevistas começadas e a média por entrevista.
- VC-55 A entrevista DEVE pertencer à conta que a começou; para outra conta, ela DEVE responder como inexistente (404). `npm run entrevistas` DEVE mostrar nome e e-mail. Eles NÃO DEVEM chegar à IA nem ao log.
- VC-56 A entrada DEVE ficar em um cookie `HttpOnly` e `SameSite=Strict`, valer 7 dias e ser guardada no banco só como impressão SHA-256. Sair DEVE encerrá-la no servidor.
- VC-57 SE houver 10 senhas erradas para um e-mail em 15 minutos, ENTÃO o sistema DEVE recusar novas tentativas até o prazo passar. E-mail inexistente e senha errada DEVEM dar a mesma mensagem.
- VC-58 Cada conta PODE começar no máximo 3 entrevistas por dia (America/Sao_Paulo), contadas em uma operação só. SE a sessão não puder ser criada, ENTÃO a vez DEVE voltar.

### Ao subir para a web, etapa C: publicar
- VC-60 Sem `PUBLICADO=sim`, o servidor DEVE escutar só em 127.0.0.1. Com `PUBLICADO=sim`, DEVE escutar em 0.0.0.0, marcar o cookie como `Secure` e ler o endereço da pessoa só do cabeçalho `CF-Connecting-IP`. Outro valor em `PUBLICADO`: o servidor NÃO DEVE ligar.
- VC-61 Cada endereço PODE criar no máximo 5 contas por hora e tentar entrar no máximo 20 vezes em 15 minutos; acima disso, 429 "muitas tentativas, espere alguns minutos", sem ler o corpo e sem chamar a API. O endereço NÃO DEVE aparecer no log nem ser guardado.
- VC-62 SE o banco não responder na partida, ENTÃO a mensagem DEVE trazer o código do erro e NÃO DEVE mostrar o endereço do banco.

### Qualidade da entrevista
- VC-59 O sistema NÃO DEVE aceitar o 3º aprofundamento verificado seguido. QUANDO a pergunta da IA for verificada como aprofundamento (VC-07) e as 2 últimas perguntas respondidas também tiverem sido, ENTÃO o sistema DEVE usar a próxima pergunta de troca de assunto da vaga ainda não usada (todas usadas: a pergunta de reserva) e registrar a troca. A pergunta de troca NÃO conta como aprofundamento, NÃO é plano B e NÃO encerra. Sessão gravada sem perguntas de troca segue a regra antiga, para o replay (VC-11) continuar batendo.

## Task breakdown
Fase 1 tipos + spec do harness → 2 follow-up/portão/nota/plano B → 3 detector + replay → 4 evals + golden set
→ 5 policy e judge (LLM) → 6 segurança/ferramentas → 7 rotas + loop → 8 tela → 9 ADR/probe.
