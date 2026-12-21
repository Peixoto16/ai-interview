# ADR 0010: Login para começar e teto de gasto por dia

- **Status:** rascunho (escrito com apoio do Claude Code; o dono revisa e aceita)
- **Data:** 21/12/2026
- **Etapa:** A do "Ao subir para a web" (proteger a carteira)
- **Relacionado:** VC-47 a VC-58, ADR 0003 (backend em Node), ADR 0008 (Postgres e logs)

## Contexto

Cada entrevista chama o Claude com a minha chave, e quem paga sou eu. No meu computador isso não é problema. Publicado, qualquer pessoa (ou um robô) que achasse o endereço poderia começar entrevistas sem parar.

## Decisão

1. **Login, não convite.** A primeira versão usava um código de convite. Troquei por conta com e-mail e senha: é o jeito que as pessoas já conhecem, a entrevista passa a ter dono (o link sozinho não mostra mais a nota) e a futura área de admin usa a mesma entrada. O que se perde: escolher quem entra. Qualquer pessoa pode criar conta, então o limite do dinheiro é o teto do dia.
2. **Senha com `scrypt`, do próprio Node, sem dependência nova.** É uma conta lenta de propósito: quem copiar o banco gasta muito para testar cada senha. A entrada é um número sorteado de 32 bytes num cookie que o JavaScript não lê, e o banco só guarda a impressão dele. Uma entrada no banco (e não um token assinado) permite sair de verdade e derrubar as entradas ao trocar a senha.
3. **3 entrevistas por conta por dia**, contadas em uma operação só do banco. Se a sessão não puder ser criada, a vez volta.
4. **Reservar antes de gastar.** Antes de cada chamada ao Claude, o servidor reserva o pior custo possível (como o hotel que bloqueia um valor no cartão) e depois acerta com o uso real que a API informou. Somar só depois deixaria várias chamadas juntas passarem do limite.
5. **Dois limites.** No **teto** (`TETO_DIARIO_USD`, padrão 1), ninguém começa entrevista nova, e quem está no meio termina. No **dobro do teto**, o servidor para de chamar o Claude: a entrevista segue com as perguntas de reserva e fica sem nota, para revisão humana.
6. **No máximo 5 chamadas ao Claude ao mesmo tempo.** As outras esperam a vez, dentro do prazo que já tinham.
7. **Login sempre exigido.** Não existe configuração para desligar, nem no meu computador: esquecer de configurar nunca abre a porta. Sem banco, as contas ficam na memória e somem ao desligar.
8. **A entrevista guarda a conta que a começou.** Nome e e-mail não vão para a IA nem para o log.

## Consequência

- O harness, o avaliador, o orientador e a nota não mudam. Sem dinheiro, a chamada falha e vale o plano B que já existia.
- Os preços ficam no código (`src/gasto/precos.ts`, conferidos em 18/12/2026). Modelo sem preço cadastrado: o servidor não liga. Se a Anthropic mudar o preço, preciso atualizar a tabela.
- **Limite aceito:** quando uma chamada passa do prazo, a biblioteca da Anthropic tenta de novo sozinha, e a primeira tentativa pode ser cobrada sem entrar na conta. Por isso o **limite mensal no painel da Anthropic** continua necessário: ele é a última trava.
- **Limite aceito:** o teto só vê o servidor. `npm run entrevista`, `calibrar` e `probe`, que eu rodo no terminal, ficam de fora.
- **Limite aceito:** uma pessoa pode criar várias contas e gastar o teto do dia sozinha. Confirmar o e-mail e limitar por endereço de internet ficam para a etapa C.
- **Limite aceito:** não há "esqueci a senha" automático. Eu crio uma senha nova com `npm run contas`.
- Uma entrevista custa, na estimativa, menos de 1 centavo de dólar (pior caso, cerca de 7). **O custo medido entra aqui** depois da primeira entrevista real.
