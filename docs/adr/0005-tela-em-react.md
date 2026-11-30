# ADR 0005: Tela em React, construída com Vite

- **Status:** aceito pelo dono (2026-11-30, "vamo fazer a parte do react já"). O texto é um rascunho escrito pelo Claude para o dono revisar.
- **Data:** 2026-11-30
- **Fase:** 8b (a tela em React)
- **Substitui:** ADR 0004 (tela sem framework)
- **Relacionado:** VC-27, VC-29, VC-31, ADR 0003

## Contexto

A Fase 8 fez a tela em JavaScript puro, em camadas. Funcionava, mas cada mudança redesenhava a tela inteira (o foco do teclado se perdia), as telas não tinham teste automático, e o dono quis aprender React, que é o que o mercado pede.

## Decisão

1. **React** para desenhar a tela, com **Vite** para construir (transformar o JSX em JavaScript que o navegador entende, gerando `web/dist/`).
2. **Só a camada de desenho muda.** `dominio/`, `api/`, `estado/loja.js` e `controlador/` ficaram iguais, com os mesmos testes. As telas e os componentes viraram componentes React; o `util/dom.js` saiu (o React cria os elementos e põe texto como texto).
3. Uma "ponte" pequena, `estado/usar-loja.js` (`useSyncExternalStore`), faz o React redesenhar quando a loja muda. A loja não sabe que o React existe.
4. **JavaScript com JSX**, sem TypeScript no front por enquanto.
5. O servidor entrega o **build** (`web/dist/`), não o código-fonte. Sem build, ele avisa e não liga.
6. Telas testadas com **Vitest + jsdom + Testing Library** (um navegador de mentira no Node).
7. Versões **exatas** das dependências; só `react` e `react-dom` vão para o navegador.

## Por quê

- A troca foi barata porque a tela já estava em camadas (ADR 0004): uns 10 arquivos reescritos, o resto igual.
- O React troca só o que mudou: o foco não se perde e digitar não pula o cursor.
- As telas passaram a ter teste (texto hostil vira texto, Enviar desligado enquanto envia, Ctrl+Enter, foco).

## Alternativas consideradas

- **Continuar em JS puro:** funcionava, mas com o problema do foco e sem teste de tela.
- **Next.js:** descartado por agora. Traria um servidor próprio e substituiria a casca do backend da Fase 7. Fica para avaliar ao publicar (ROADMAP, "Ao subir para a web").

## Consequências e limites

- É preciso **construir** a tela (`npm run build`) antes de ligar o servidor; o `npm test` constrói sozinho.
- Mais dependências para vigiar (threat model A19): React e React DOM no navegador; Vite, Vitest, jsdom e Testing Library só no desenvolvimento.
- A segurança do "texto é texto" passa a ser do React (antes era do nosso `dom.js`). A proibição de `dangerouslySetInnerHTML` é conferida por teste, e a CSP continua sendo a segunda camada.

## Quando rever esta decisão

- Ao publicar: avaliar Next.js (e medir se a hospedagem aguenta chamadas de mais de um minuto).
- Se o front crescer: avaliar TypeScript nos `.jsx`.
