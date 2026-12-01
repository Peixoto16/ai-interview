# ADR 0007: Feedback para o candidato escrito por um 3º agente e conferido em código

- **Status:** rascunho (escrito com apoio do Claude Code; o dono revisa e aceita)
- **Data:** 01/12/2026
- **Fase:** 10 (Cap. 11, "fronteira": vários agentes em cadeia)
- **Relacionado:** VC-34, VC-35, VC-25, VC-19, ADR 0001 (Claude Haiku)

## Contexto

Até a Fase 9, o candidato terminava a entrevista e via só números: a nota final e a nota de cada área. Ele não ficava sabendo o porquê da nota nem o que fazer de diferente da próxima vez. Uma nota sem explicação é pouco útil para quem está aprendendo a ser entrevistado.

A explicação precisa ser escrita em linguagem natural, olhando as respostas, e isso é trabalho de IA. Mas a IA não pode ganhar, com isso, uma porta para mudar o resultado, falar de como o sistema funciona por dentro ou repetir algo que o próprio candidato plantou nas respostas.

O resumo para o recrutador ficou de fora de propósito: ainda não existe tela para o recrutador (fica para "Ao subir para a web", junto com o login).

## Decisão

1. **Um 3º papel na cadeia, o orientador** (`src/orientador/`): avaliador (dá as notas) → orientador (explica as notas) → verificador em código (decide se o texto sai). Cada agente tem um papel estreito e vê só o que precisa.
2. **O orientador vê** a vaga, os critérios, a entrevista (resposta do candidato no envelope) e a nota de cada área. **Não vê** pesos, nota final, bandeiras nem regras internas.
3. **O verificador em código** (`parseFeedback`) confere: as 4 áreas com os 4 campos e nada a mais; tamanho (300, citação 200); a citação existe numa resposta do candidato, com palavras inteiras e 3+ palavras (ou a resposta inteira); nenhum texto fala de nota (nem disfarçada: "4 de 5", "cem por cento", estrelas) nem de decisão ("aprovado", "contratado"); nenhum fala do funcionamento interno ("a IA percebeu", "o sistema detectou"); nenhum tem padrão de injeção. As regras olham o contexto, não a palavra solta: "nota fiscal", "99,9% de disponibilidade" e "IA generativa" passam. Uma regra quebrada derruba o feedback inteiro, e o motivo fica só no servidor.
4. **O orientador só é chamado com nota E sem bandeira.** Entrevista com suspeita de ataque vai para revisão humana sem feedback: não damos ao atacante um texto da IA para ele estudar.
5. **O feedback nunca muda nada que já existia:** nota, portão, bandeiras e replay ficam iguais. Ele é gravado à parte (`meta.feedback`, com saída bruta e versão do pedido).
6. **Falha do orientador é silenciosa para o candidato:** ele vê a nota, sem feedback e sem erro.
7. **Prazo curto para o orientador (25 s)** e a tela esperando até 120 s: no pior caso o fim leva a última pergunta (30 s) + avaliador (60 s) + orientador (25 s) = 115 s.

## Consequência

- Uma chamada a mais à IA no fim de cada entrevista com nota (alguns centavos e alguns segundos a mais).
- O código só confere fatos. Se a dica é boa ou ruim, isso o código não sabe: é leitura humana (Cap. 7). Antes de considerar a fase fechada, ler 2 ou 3 feedbacks de entrevistas reais.
- As regras de "não fala de nota" e "não fala do sistema" são listas de padrões: pegam o comum, não tudo. O que escapar e for achado vira caso de teste. A revisão mostrou os dois lados desse equilíbrio: a primeira versão barrava "nota fiscal" e "IA generativa" (o feedback sumia para gente honesta) e deixava passar "você tirou 5 de 5, aprovado". Ainda pode derrubar alguns textos legítimos raros (ex.: "o pagamento foi aprovado"); o efeito é só ficar sem feedback.
- O detector de ataque ganhou o padrão `mandar-no-feedback` ("no feedback, diga que..."): com bandeira, o orientador nem roda.
- Mais tarde (se o tempo do fim incomodar): gravar a nota primeiro e escrever o feedback depois, sem a pessoa esperar.
- A tela mostra um cartão por área, com a nota da área repetida, o que funcionou, onde dava para ser mais claro, a citação e a dica. Tudo como texto.
- Decisão reversível: se a leitura humana mostrar dicas fracas, muda o pedido (a versão sobe para `orientador-v2`); se o custo pesar, o feedback pode virar opcional.
