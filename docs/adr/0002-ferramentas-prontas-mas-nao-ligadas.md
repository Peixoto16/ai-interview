# ADR 0002: Ferramentas da IA prontas e testadas, mas ainda não ligadas ao Claude

- **Status:** proposto (RASCUNHO escrito pelo Claude para o dono revisar)
- **Data:** 2026-11-29
- **Fase:** 6 (Cap. 8, segurança de sistema)
- **Relacionado:** VC-12, VC-16, `.claude/rules/seguranca.md`, ADR 0001

## Contexto

A Fase 6 criou as ferramentas da IA em `src/tools/ferramentas.ts`. São funções que a IA pode **pedir** para rodar, e quem confere e roda é o código. Hoje são duas:
- `ler_vaga`: título e descrição da vaga;
- `ler_criterios`: o critério de uma área.

Elas têm 3 travas, todas em código:
1. **Sem campo de ID.** O servidor cria as ferramentas já presas à vaga da sessão (closure).
2. **Só leitura.** O que sai é uma cópia congelada.
3. **Argumento estrito.** O porteiro confere uma cópia limpa do pedido, recusa o que está fora do schema e anota a recusa sem abrir o pedido perigoso.

Faltava decidir se o entrevistador (o Claude) **passa a usar** essas ferramentas já nesta fase.

## Decisão

**Não ligar agora.** As ferramentas ficam prontas, testadas (VC-12) e sabotadas, mas o laço (`src/loop`) e o `claude.ts` não mudam. O entrevistador continua recebendo tudo de que precisa direto na janela (VC-15).

## Por quê

- **Não há ganho hoje.** A vaga e os critérios são curtos e já vão inteiros no pedido. Uma ferramenta só traria de volta o que a IA já tem.
- **Ligar mudaria o laço.** Com ferramentas, uma pergunta pode virar várias idas e voltas com o Claude. Isso mexe no VC-16 ("no máximo uma chamada por pergunta"), no custo e no prazo de cada turno, e exigiria um freio novo para o número de chamadas a ferramentas.
- **Segurança primeiro.** O lugar mais perigoso é onde a IA pode *agir*. Por isso a peça foi construída trancada e testada antes de existir um motivo para usá-la. Quando o motivo aparecer, a "tomada segura" já está pronta.

## Evidência

- 24 testes em `test/tools.test.ts`, com 187 no total.
- 8 sabotagens, todas pegas por algum teste vermelho:
  - aceitar chave a mais;
  - trocar `Object.hasOwn` por `in`;
  - devolver sem congelar;
  - não copiar na criação;
  - recusar sem anotar;
  - "ajeitar" a área;
  - `String(nome)` no caderno;
  - caderno sem limite.
- Revisão por um revisor novo e duas rodadas do robô de review no PR. Os achados (getter, Proxy, chave escondida, critério faltando, caderno rabiscável, caderno abrindo o pedido) viraram teste antes da correção.

## Alternativas consideradas

- **Ligar já no entrevistador:** descartada pelos motivos acima. Mais chamadas e mais custo, sem ganho medido.
- **Validação genérica a partir do schema** (sugestão opcional do review): descartada por enquanto. Com 2 ferramentas, ela seria mais código do que a checagem específica. Reavaliar com 5 ou mais ferramentas.
- **Não construir as ferramentas:** descartada. O VC-12 e a regra de segurança pedem a peça pronta antes de abrir o sistema para a internet (Fases 7 e 8).

## Consequências e limites

- A entrevista no terminal continua **igual**. A Fase 6 não aparece para quem usa, e só os testes mostram que ela funciona.
- O `sessionId` vir da rota (e não da IA) só fica completo na Fase 7, com o servidor.
- Quando ligar, vai ser preciso:
  - um freio para o número de chamadas a ferramentas por turno;
  - rever o VC-16;
  - gravar cada chamada de ferramenta na sessão, para o replay (VC-11/VC-17);
  - medir com um probe (regra `llm-integration.md`).

## Quando rever esta decisão

- Uma vaga com material grande demais para ir inteiro no pedido (ex.: documentação, código de exemplo).
- A Fase 7 (servidor), se a rota precisar entregar dados que não cabem na janela.
- Um probe mostrar que o entrevistador pergunta melhor consultando os critérios sob demanda.
