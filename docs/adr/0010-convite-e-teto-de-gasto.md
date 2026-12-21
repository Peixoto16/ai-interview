# ADR 0010: Convite para começar e teto de gasto por dia

- **Status:** rascunho (escrito com apoio do Claude Code; o dono revisa e aceita)
- **Data:** 19/12/2026
- **Etapa:** A do "Ao subir para a web" (proteger a carteira)
- **Relacionado:** VC-47 a VC-55, ADR 0003 (backend em Node), ADR 0008 (Postgres e logs)

## Contexto

Cada entrevista chama o Claude com a minha chave, e quem paga sou eu. No meu computador isso não é problema. Publicado, qualquer pessoa (ou um robô) que achasse o endereço poderia começar entrevistas sem parar.

## Decisão

1. **Convite, não login.** Eu crio um código que vale N entrevistas e mando para a pessoa. Para a primeira versão, isso responde à pergunta que importa ("esta pessoa pode gastar a minha chave?") sem guardar e-mail nem senha de candidato. Login vem na etapa D.
2. **O código não é guardado, só a impressão dele (SHA-256).** Quem copiar o banco não consegue usar os convites. O código tem 60 bits sorteados: adivinhar é inviável, por isso não precisa de limite por endereço de internet.
3. **O convite é descontado em uma operação só do banco.** Com 1 uso restante e duas pessoas ao mesmo tempo, só uma começa. Se a sessão não puder ser criada, o uso volta.
4. **Reservar antes de gastar.** Antes de cada chamada ao Claude, o servidor reserva o pior custo possível (como o hotel que bloqueia um valor no cartão) e depois acerta com o uso real que a API informou. Somar só depois deixaria várias chamadas juntas passarem do limite.
5. **Dois limites.** No **teto** (`TETO_DIARIO_USD`, padrão 1), ninguém começa entrevista nova, e quem está no meio termina. No **dobro do teto**, o servidor para de chamar o Claude: a entrevista segue com as perguntas de reserva e fica sem nota, para revisão humana.
6. **No máximo 5 chamadas ao Claude ao mesmo tempo.** As outras esperam a vez, dentro do prazo que já tinham.
7. **Fechado por padrão.** Sem banco, o servidor não liga, a não ser que eu escreva `SEM_CONVITE=sim` (uso no meu computador). Esquecer de configurar nunca abre a porta.
8. **A entrevista guarda qual convite a começou**, para eu saber quem fez. O nome não vai para a IA, para a tela do candidato nem para o log.

## Consequência

- O harness, o avaliador, o orientador e a nota não mudam. Sem dinheiro, a chamada falha e vale o plano B que já existia.
- Os preços ficam no código (`src/gasto/precos.ts`, conferidos em 18/12/2026). Modelo sem preço cadastrado: o servidor não liga. Se a Anthropic mudar o preço, preciso atualizar a tabela.
- **Limite aceito:** quando uma chamada passa do prazo, a biblioteca da Anthropic tenta de novo sozinha, e a primeira tentativa pode ser cobrada sem entrar na conta. Por isso o **limite mensal no painel da Anthropic** continua necessário: ele é a última trava.
- **Limite aceito:** o teto só vê o servidor. `npm run entrevista`, `calibrar` e `probe`, que eu rodo no terminal, ficam de fora.
- **Limite aceito:** quem recebe um convite pode repassá-lo. O estrago máximo é o número de entrevistas dele.
- Uma entrevista custa, na estimativa, menos de 1 centavo de dólar (pior caso, cerca de 7). **O custo medido entra aqui** depois da primeira entrevista real.
