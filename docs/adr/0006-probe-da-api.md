# ADR 0006: Manter o Claude Haiku com saída estruturada e sem temperature, agora com prova

- **Status:** aceito (escrito com apoio do Claude Code)
- **Data:** 30/11/2026
- **Fase:** 9 (Cap. 10, "medir, não supor")
- **Evidência:** [`evidencias/probe-2026-11-30-153429.json`](../../evidencias/probe-2026-11-30-153429.json)
- **Relacionado:** VC-32, VC-33, ADR 0001 (Claude Haiku), `src/policy/claude.ts`

## Contexto

Até aqui o `claude.ts` funcionava em cima de coisas que eu nunca tinha conferido de verdade. Eu assumia que o Haiku respondia com o nome certo, que a saída estruturada vinha no formato que o harness espera, que o `effort: "low"` era aceito, que uma resposta cortada virava falha tratada e, a mais curiosa, um comentário no código dizia que os modelos novos recusam `temperature` com erro 400. Ninguém lembrava de onde tinha vindo essa informação.

Nada disso estava errado no dia a dia, mas também não estava provado. Os testes usam um Claude falso, então eles mostram que o meu código faz o certo, não que a API se comporta como o meu código imagina. Uma atualização do SDK ou uma troca de modelo podia mudar qualquer uma dessas coisas sem eu perceber.

Também faltava um número para uma decisão que vem pela frente: quanto tempo uma chamada leva. Isso pesa na hora de escolher onde hospedar o sistema e se vale ir para o Next.js.

## Decisão

Criei o `npm run probe`, que faz uma chamada pequena e real para cada suposição (P1 a P7) e grava o que a API respondeu. Com o resultado em mãos, decido:

1. **Fica o `claude-haiku-5-5`** como modelo do entrevistador e do avaliador. Quem respondeu foi ele mesmo.
2. **Fica a saída estruturada (`json_schema`)** como está. Nas 6 chamadas de teste (3 do entrevistador e 3 do avaliador), todas passaram na conferência do harness, inclusive as provas do avaliador. O harness continua conferindo tudo de novo, como manda a Regra de Ouro, e o plano B continua existindo. Só não espero que ele entre com frequência.
3. **Fica o `effort: "low"`.** A API aceitou numa chamada feita só com ele.
4. **Continua sem `temperature`.** O comentário estava certo: a API recusou com 400 dizendo "temperature: Extra inputs are not permitted". Deixa de ser lembrança e passa a ser fato registrado.
5. **O tratamento de resposta cortada continua como está.** Com `max_tokens: 5` a resposta veio cortada e o sistema avisou "resposta cortada", como esperado.
6. **Tempo de chamada não é, por enquanto, um impedimento para hospedagem serverless.** As chamadas levaram entre 1,1 s e 2,9 s (média de 1,7 s), e o avaliador foi o mais lento.

## Evidência

Resultado do probe de 30/11/2026, contra o `claude-haiku-5-5`, SDK 1.14.0: **7 de 7 passaram.**

| # | Pergunta | Resultado |
|---|---|---|
| P1 | O modelo pedido responde? | ✓ respondeu `claude-haiku-5-5` |
| P2 | O entrevistador devolve o JSON certo? | ✓ 3/3 no formato |
| P3 | O avaliador devolve o JSON certo, com provas? | ✓ 3/3 no formato |
| P4 | O `effort: "low"` é aceito? | ✓ aceito |
| P5 | O `temperature` é recusado? | ✓ 400, "temperature: Extra inputs are not permitted" |
| P6 | A resposta cortada vira falha tratada? | ✓ "resposta cortada" |
| P7 | Quanto tempo leva uma chamada? | mín 1147 ms · máx 2894 ms · média 1653 ms (6 chamadas) |

O arquivo completo está em `evidencias/probe-2026-11-30-153429.json` e não contém a chave.

Tem uma ressalva que eu não quero esquecer: o probe usa textos curtos e inventados. Numa entrevista real, a transcrição vai crescendo a cada pergunta, então as chamadas do fim devem demorar mais do que essas. O número do P7 serve para dizer que não há um problema óbvio, mas não substitui uma medida com uma entrevista inteira antes de escolher a hospedagem.

## Consequência

- Não muda nada no código. O que muda é que as decisões do `claude.ts` passaram a ter prova.
- O probe vira um passo de rotina. Vou rodar de novo antes de cada deploy, sempre que trocar de modelo e sempre que atualizar o SDK da Anthropic. Se alguma pergunta falhar, o comando sai com erro, e isso é o aviso para olhar antes de seguir.
- Cada rodada gera um arquivo novo em `evidencias/` sem apagar os anteriores, então dá para comparar como a API se comportou ao longo do tempo.
- Antes de decidir a hospedagem (ver o ROADMAP, "Ao subir para a web"), medir o tempo de uma entrevista completa, e não só de chamadas isoladas.
- O probe é a única exceção à regra "só policy e judge chamam o LLM" (`.claude/rules/llm-integration.md`): ele chama o Claude só para medir a API, com dados de mentira, nunca durante uma entrevista.
- A regra que recomendava `temperature: 0` foi corrigida, porque o probe provou que o modelo recusa esse parâmetro.
- A decisão é reversível: se um probe futuro mostrar outra coisa (por exemplo, a API passar a aceitar `temperature`), este ADR é substituído por um novo, com a nova evidência.
