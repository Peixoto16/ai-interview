# Roteiro: construir o AI Interview aprendendo a escada de 2026

Ordem do livro: **de dentro (determinístico) para fora (modelo e tela)**.
Regra do aprendizado: você escreve os artefatos-chave; eu implemento o resto e reviso.
Ao fim de cada fase, responda em voz alta os "Pare e responda" do capítulo.

| Fase | Degrau (capítulo) | Você escreve | Eu construo | Pronto quando |
|---|---|---|---|---|
| 0 | Prompt + Context (Cap. 2, 3) | orçamento de contexto do entrevistador | CLAUDE.md, rules, hook, subagente, skill | você explica o que é pedido (CLAUDE.md) e o que é garantia (hook) |
| 1 | Spec-driven (Cap. 4) | revisa/ajusta `docs/spec.md` em EARS | `types.ts`, `validateConfig` + testes | VC-06 verde |
| 2 | Harness (Cap. 5) | contrato do harness (texto) | `verifyFollowUp`, `decideEnd`, `applyTurn`, plano B, `finalScore` | VC-01..05, 07, 09, 10 verdes |
| 3 | Harness + Segurança (Cap. 5, 8) | threat model (1 página) | `detectInjection`, `runSession`, `replay` | VC-08, 11 verdes |
| 4 | Eval-driven (Cap. 7) | a suíte de evals; 12+ itens do golden set com nota sua | evals code-based, teste "IA mentindo", `judge-agreement` | "IA mentindo" verde; quebrar o portão de propósito deixa testes vermelhos |
| 5 | Context + Loop (Cap. 3, 6) | loop spec da entrevista | policy (Claude) e judge (Claude) com saída validada | entrevista roda de ponta a ponta no terminal |
| 6 | Segurança de sistema (Cap. 8) | — | `tool-scope`: fábrica com closure, só leitura, args estritos | VC-12 verde |
| 7 | Loop + rotas (Cap. 6) | — | API fina (sessionId da rota), store atrás de interface | rota não decide nada |
| 8 | Tela | — | UI de texto (voz depois) | entrevista no navegador |
| 9 | Decisão (Cap. 10) | ADR + probe | script de probe do gateway | ADR com evidência |
| 10 | Fronteira (Cap. 11) | — | subagentes/graph se fizer sentido | opcional |

## Exercícios de fixação (do livro)
1. Desenhe a escada de memória. 2. Reescreva spec, contrato, loop spec e evals do zero.
3. Quebre o portão de propósito (`aiDone && gateMet` → `aiDone`) e veja os testes vermelhos.
4. Explique "por que a nota é calculada em código" a alguém não técnico.

## Estado atual
- [x] Fase 0: harness do projeto criado
- [x] Fase 1: `types.ts`, `validateConfig`, VC-06 verde (4 testes)
- [x] Fase 2: portão, verifyFollowUp, applyTurn, plano B, finalScore; 41 testes verdes; revisado por verificador
- [x] Fase 3: threat model, `detectInjection` (alarme), `runSession` + `replay` (câmera); VC-08 e VC-11 verdes; 73 testes; revisado por verificador
- [x] Fase 4: 6 IAs simuladas + invariantes (`structureProblems`), golden set (16 itens, 4 com áreas contrastantes; notas propostas pelo Claude e aprovadas pelo dono), régua de concordância (`agreementReport` + `releaseGate`, kappa e viés no geral e por área); VC-13; quebrar o portão deixa 8 testes vermelhos; revisado por verificador; brechas da revisão fechadas (mínimo de 12 entrevistas, limites fixos, judge sem o gabarito, nota do judge validada, gabarito sem ids repetidos, sem a mesma entrevista com outro id, não vazio e com cada entrevista conferida); 105 testes
- [x] Fase 5: entrevistador com Claude (PR #7); probe com 3 entrevistas reais (0 plano B; cada falha do detector virou teste; prompt v2); avaliador com prova conferida (VC-19) e calibração obrigatória para o mesmo modelo e versão (VC-20); calibração aprovada 3 vezes (kappa 0,82, 0,80 e 0,80; viés −0,27, −0,30 e −0,33); 1ª entrevista com nota de ponta a ponta no terminal; ADR 0001 em rascunho para o dono revisar
- [x] Fase 6: `src/tools/ferramentas.ts`: fábrica com closure presa à vaga (`ler_vaga`, `ler_criterios`), só leitura (cópia congelada), sem campo de ID, argumentos estritos com `Object.hasOwn` e toda recusa anotada; VC-12 detalhado; 8 sabotagens, todas vermelhas; ainda não ligado ao Claude (decisão do dono); revisão final pegou pedidos "de truque" (getter, Proxy, chave escondida), corrigidos com cópia limpa do pedido; critérios conferidos na criação e caderno a caneta e que descreve o pedido sem abrir (review do PR); 187 testes
- [x] Fase 7: backend em Node (ADR 0003) com `node:http`, sem dependência nova; o laço virou um passo por resposta (`darPasso`), o mesmo do terminal (mesma sessão gravada, VC-21); store em memória atrás de interface, com id sorteado e trava contra clique duplo (VC-22, VC-24); API em camadas (router, controller, service, models) com testes de estrutura; entrada hostil recusada e saída só com o que o candidato pode ver (VC-23, VC-25); 10 sabotagens, todas vermelhas; revisor novo (achado: GET mostrava "sem nota" durante a avaliação → agora "avaliando"); depois da revisão do PR: sessões vencem (30 min parada, 24 h encerrada), avaliação que falha não vira erro para o candidato, nota incompleta não aparece; 241 testes
- [x] Fase 8: tela no navegador sem framework (ADR 0004), servida pelo mesmo servidor (`src/api/estaticos/`, VC-27) com CSP; `GET /vagas` (VC-26); frontend em camadas (`web/js/`: dominio, api, estado, controlador, telas, componentes, util) com as regras de camada viradas teste (VC-31); texto sempre como texto (VC-29); a tela não decide nada e, depois de uma falha no envio, confere com o servidor antes de deixar reenviar (VC-30); tema claro/escuro; 18 sabotagens, todas vermelhas; revisor novo (achados: reenvio às cegas e 404 ao enviar, corrigidos; acessibilidade da pergunta); 320 testes
- [x] Fase 8b: a tela migrada para **React + Vite** (ADR 0005), sem mudar o comportamento: `dominio/`, `api/`, `estado/` e `controlador/` iguais; telas e componentes em JSX; `usarLoja` (ponte loja → React); o servidor entrega o build (`web/dist/`) com a mesma CSP e avisa se faltar o build; telas ganharam testes (Vitest + jsdom); o foco do teclado não se perde mais; 12 sabotagens, todas vermelhas; revisor novo (testes de foco e "passar sem testes" corrigidos); 345 testes
- [x] Fase 9: probe (`npm run probe`, 7 perguntas sobre a API, VC-32/33); 18 sabotagens, todas vermelhas; revisor novo (P5, P4, arquivo e P7 corrigidos); **probe real em 30/11: 7 de 7** (Haiku confirmado, JSON 6/6, effort aceito, temperature recusado com 400, chamadas de 1,1 a 2,9 s); ADR 0006 com a evidência; revisão do PR: exceção do probe na regra, `temperature` corrigido na regra, `FalhaDaIA.tipo` com nome fixo; 372 testes
- [x] Fase 10: feedback para o candidato (Cap. 11, cadeia de agentes): o **orientador** (3º agente) explica a nota por área (o que funcionou, onde dava para ser mais claro, a frase da pessoa e uma dica); o verificador em código decide se sai (VC-34) e só roda com nota e sem bandeira (VC-35); a tela mostra um cartão por área; 10 sabotagens, todas vermelhas; revisor novo (nota disfarçada e "aprovado" passavam, "nota fiscal" e "IA generativa" derrubavam o feedback, fim passava do prazo da tela: corrigidos, mais 7 sabotagens vermelhas); ADR 0007 em rascunho; falta a leitura humana de 2 ou 3 feedbacks reais; 412 testes

## Ao subir para a web (já decidido que vem depois)

Em etapas: **B** guardar e enxergar → **A** proteger a carteira → **C** publicar → **D** recrutador. A **voz** foi adiantada (abaixo).

- [x] **Etapa B (guardar e enxergar):** sessões no **Postgres** (Docker no PC, `DATABASE_URL`; sem ela, memória), mesmo contrato da memória com os mesmos testes (VC-36); apaga o que passou de 30 dias (VC-37); banco fora do ar vira 503 (VC-38); log JSON por pedido, turno, fim e erro, sem nada do candidato (VC-39); `npm run entrevistas` para o dono ler as entrevistas (VC-40); 11 sabotagens, todas vermelhas; revisor novo (achados: a tela podia ver "sem nota" logo depois da nota sair, banco travado prendia o pedido para sempre, rajada de entrevistas passava do limite de 1000: corrigidos, mais 3 sabotagens vermelhas); revisão do PR: queda do banco aparece no log, o log só conta o que foi salvo, a lupa limpa caracteres de controle (A26), mais 5 sabotagens vermelhas; o CI ganhou um Postgres e, lá, banco que não responde reprova (nunca pula), e conexão do banco que cai vai para o log, mais 2 sabotagens vermelhas; a nota do fim tenta gravar 3 vezes (a avaliação já foi paga) e pedido cortado aparece no log, mais 4 sabotagens vermelhas; gravar que não grava nenhuma linha vira erro, como na memória; id só em minúsculas no store (uma trava por sessão) e insistir na nota só até 5 s; ADR 0008 em rascunho; 465 testes
- Tela: já está em React (Fase 8b). Avaliar o **Next.js** ao publicar (ADR novo): ele substituiria a casca do backend (`servidor.ts`, `router.ts`, `estaticos/`); harness, loop, store, policy e judge não mudam. Antes, medir se a hospedagem aguenta uma chamada de mais de um minuto.
- Observabilidade, depois da etapa B: o log JSON num serviço da hospedagem, métricas (tempo, taxa de plano B, **custo por entrevista**) e alertas.
- Privacidade antes de outras pessoas usarem: aviso na tela ("guardado por 30 dias"), apagar uma entrevista a pedido, backup do banco.
- HTTPS, hospedagem, rate limit por pessoa e semáforo de chamadas ao Claude.
- Tela do recrutador, com o **resumo da entrevista para o recrutador** (ficou fora da Fase 10 porque ainda não há onde mostrar).
- [x] **Etapa A (login e teto de gasto)** (VC-47 a VC-58, ADR 0010): conta com e-mail e senha (no lugar do convite), entrevista com dono, 3 por conta por dia, teto do dia com reserva antes de cada chamada, fila de 5; `npm run contas` e `npm run gastos`; prova no Edge com chave falsa; 37 sabotagens (2 passaram em branco, na montagem do servidor: ganharam teste); revisor novo (achados: servidor cheio contava como senha errada e servia para destravar e-mail travado, troca de senha não derrubava quem estava entrando, queda de rede depois do login tirava a pessoa da entrevista, texto antigo aparecia na pergunta nova: corrigidos); 649 testes. Falta: uma entrevista real para anotar o custo no ADR 0010.
- Menores da revisão da etapa A, para antes de publicar: contato real no aviso do cadastro; rede ruim ao recarregar parece logout; clique em "Sair" logo depois de "Nova entrevista"; botão de criar conta religado cedo demais; foco no e-mail quando o login vence; apagar a conta no instante em que ela começa uma entrevista deixa essa entrevista até 30 dias; se o banco cair ao começar, a vez do dia pode não voltar.
- **Etapa C (publicar)** precisa de: `Secure` no cookie, limite por endereço de internet no cadastro e na entrada, confirmação de e-mail.
- [x] **Voz no navegador** (VC-41 a VC-46, ADR 0009): opcional, pelo navegador; falta testar no Edge e no celular.
- Acerto dos nomes de pastas (português e inglês misturados).
