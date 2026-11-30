# ADR 0003: Backend em Node, com o servidor que já vem no Node (`node:http`)

- **Status:** aceito pelo dono ("nodezin mesmo"). O texto é um rascunho escrito pelo Claude para o dono revisar.
- **Data:** 2026-11-29
- **Fase:** 7 (Cap. 6, loop + rotas)
- **Relacionado:** VC-21..VC-25, ADR 0001, ADR 0002

## Contexto

A Fase 7 coloca a entrevista atrás de um servidor, para a tela da Fase 8 conversar com ela pela internet. Era preciso escolher a linguagem do backend: Node (a mesma do projeto) ou Python.

## Decisão

**Node (TypeScript)**, usando o servidor que já vem no Node (`node:http`) e o sorteio de ids do próprio Node (`node:crypto`). **Sem dependências novas.**

## Por quê

- **Reaproveita tudo:** harness, entrevistador, avaliador, calibração e os 187 testes já estão em TypeScript. A rota é fina: ela só importa e chama o que existe.
- **Sem instalar nada:** o Node já sabe ser servidor.
- **Uma linguagem só:** a tela (Fase 8) roda no navegador em JavaScript. Front e back na mesma linguagem ajudam o aprendizado.

## Alternativas consideradas

- **Python (FastAPI ou Flask):** descartada. Seria preciso reescrever o harness, o judge e os testes, ou manter duas linguagens conversando entre si.
- **Um framework de servidor em Node (Express, Fastify):** descartado por enquanto. Com 3 rotas, o `node:http` basta, e cada dependência a mais é mais coisa para manter e vigiar.

## Consequências e limites

- **As sessões ficam em memória (VC-25):** se o servidor desligar, as entrevistas em andamento se perdem. O store fica atrás de uma interface, para trocar depois.
- **As sessões vencem (VC-25):** em andamento parada há mais de 30 min sai; encerrada fica 24 h (tempo de ver a nota) e sai; ocupada (avaliando) nunca sai. Sem isso, o limite de 1000 lotaria para sempre. Os números são de bom senso, não medidos: revisar com uso real.
- **Sem teto de chamadas simultâneas ao Claude (adiado de propósito):** na v1 o servidor só escuta no próprio computador, então ninguém de fora dispara muitas chamadas juntas. Antes de publicar entra um semáforo (no máximo N chamadas ao mesmo tempo) junto com o limite por pessoa; N e o que fazer com quem passa (esperar ou 503) se decidem medindo a hospedagem e o plano da API.
- **Banco de dados fica para depois, e será o Postgres** (decisão do dono, 2026-11-30). Entra quando o site for para a internet. O store já está atrás de uma interface (criar, ler, salvar, ocupar, liberar), então o Postgres entra como uma implementação nova dessa interface, sem mexer nas rotas. O SQLite foi considerado (já vem no Node, um arquivo só), mas o Postgres já serve para mais de um servidor e é o que se usa na hospedagem. Até lá, as sessões feitas pela tela ficam só na memória (somem quando o servidor desliga); o terminal continua salvando em `sessoes/`.
- **O servidor escuta só em `127.0.0.1`** (o próprio computador) até a decisão de publicar.

## Quando rever esta decisão

- Precisar de uma biblioteca de dados ou de IA que só exista em Python.
- As rotas crescerem a ponto de um framework economizar mais do que custa.
- Colocar na internet: ligar o Postgres, escolher a hospedagem e decidir entre React e Next.js para a tela (o Next substituiria esta casca de servidor; ver ROADMAP, "Ao subir para a web").
