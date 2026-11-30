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
- [x] Fase 7: backend em Node (ADR 0003) com `node:http`, sem dependência nova; o laço virou um passo por resposta (`darPasso`), o mesmo do terminal (mesma sessão gravada, VC-21); store em memória atrás de interface, com id sorteado e trava contra clique duplo (VC-22, VC-24); API em camadas (router, controller, service, models) com testes de estrutura; entrada hostil recusada e saída só com o que o candidato pode ver (VC-23, VC-25); 10 sabotagens, todas vermelhas; revisor novo (achado: GET mostrava "sem nota" durante a avaliação → agora "avaliando"); 235 testes
