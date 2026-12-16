# ADR 0008: Guardar as entrevistas no Postgres e registrar um log que não mostra o candidato

- **Status:** rascunho (escrito com apoio do Claude Code; o dono revisa e aceita)
- **Data:** 15/12/2026
- **Etapa:** B do "Ao subir para a web" (guardar e enxergar)
- **Relacionado:** VC-36 a VC-40, VC-24, VC-25, ADR 0003 (backend em Node, store atrás de interface)

## Contexto

As entrevistas feitas pela tela ficavam só na memória do servidor: ao desligar, tudo sumia, inclusive as perguntas que eu queria analisar para melhorar o entrevistador. E o servidor não tinha log: eu não conseguia ver quanto o Claude demorava, quando entrava o plano B ou por que uma entrevista ficou sem nota.

Antes de publicar o site (etapa C), isso precisa existir. E tem um risco junto: guardar e registrar coisas é o jeito mais fácil de vazar o que o candidato escreveu.

## Decisão

1. **Postgres**, rodando no Docker do meu computador para desenvolver (`docker compose up -d`, porta presa em `127.0.0.1:5433`). Na web, um Postgres da hospedagem (etapa C).
2. **A mesma tomada.** O `SessionStore` virou assíncrono (um banco responde "depois") e ganhou uma segunda implementação, `storePostgres`. A escolha é na partida: com `DATABASE_URL`, banco; sem, memória. Os **mesmos testes** rodam contra as duas; o harness, o loop e a tela não mudaram.
3. **A sessão vai como texto JSON exato**, não `jsonb`: o `jsonb` recusa o caractere `\u0000` (um candidato que o colasse derrubaria o salvamento) e reordena as chaves. A nota e o número de perguntas ficam em colunas próprias, para listar.
4. **Toda consulta com parâmetros** (`$1`, `$2`). Um teste de estrutura proíbe `${...}` dentro de SQL.
5. **Banco fora do ar:** durante um pedido, 503 com "serviço indisponível, tente de novo" e a trava solta; na partida, o servidor não liga e diz como subir o banco (sem mostrar a `DATABASE_URL`, que tem a senha).
6. **Retenção de 30 dias:** o que está sem uso há mais de 30 dias é apagado de vez, ao ligar e a cada hora.
7. **Log em linhas JSON no terminal**, com eventos `pedido`, `turno`, `fim` e `erro`. Só aceita texto curto (200), número, sim/não ou vazio. Nunca a resposta do candidato, a saída da IA, a chave, os motivos escritos pelo avaliador/orientador (eles citam a resposta) nem a mensagem de erro (só nome e código).
8. **`npm run entrevistas`**, a lupa do dono: lista as sessões e mostra uma por dentro (cada pergunta como nova, aprofundamento verificado ou plano B, com a resposta). Aqui as respostas aparecem de propósito: é ferramenta minha, local.

## Consequência

- As entrevistas sobrevivem a reiniciar, e o replay vale para as da tela.
- A biblioteca `pg` entrou (versão exata). Os testes de banco precisam de um Postgres. No PC, sem o Docker ligado, aparecem como **pulados**, nunca verdes. No CI (`CI=true`), o workflow liga um Postgres só para os testes e, se ele não responder, os testes **reprovam** (não pulam).
- **Limite aceito:** a trava contra clique duplo fica na memória do processo. Vale para **um servidor só**. Se um dia houver dois, a trava tem que ir para o banco.
- **Limite aceito:** a sessão inteira é regravada a cada resposta (alguns KB). Para o volume de agora (eu e conhecidos), não pesa.
- Toda consulta tem prazo de **10 s** (o cliente desiste e o banco cancela). Banco travado vira 503 e solta a trava, em vez de prender o pedido para sempre.
- Criar entrevista passa por uma **fila** dentro do processo (uma por vez), para o limite de 1000 valer mesmo numa rajada. Também só vale para um servidor só.
- Gravar a nota do fim tenta **3 vezes** (pausas de 0,2 s e 1 s), porque a avaliação já foi paga, mas só enquanto não passar de **5 s**: falha lenta é banco travado, e insistir estouraria o prazo da tela (120 s). Se o banco não voltar, o candidato recebe o fim normal, a sessão fica encerrada sem nota (revisão humana) e o log diz `gravado: false`.
- Uma sessão que estava "avaliando" quando o servidor desligou fica encerrada sem nota (revisão humana).
- Ainda faltam: aviso de privacidade na tela, apagar a pedido da pessoa, backup e métricas de custo. Ficam para antes de abrir para outras pessoas (etapas A e C).
