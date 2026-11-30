# ADR 0004: Tela sem framework, servida pelo mesmo servidor, em camadas

- **Status:** **substituído pelo [ADR 0005](0005-tela-em-react.md)** (a tela foi para React na Fase 8b). As camadas definidas aqui continuam valendo; mudou só quem desenha.
- **Data:** 2026-11-30
- **Fase:** 8 (a tela)
- **Relacionado:** VC-26..VC-31, ADR 0003

## Contexto

A Fase 8 coloca a entrevista no navegador. Era preciso decidir: usar um framework de tela (React, Vue) ou não; de onde a tela é servida; e como organizar o código do navegador.

## Decisão

1. **Sem framework e sem build.** HTML, CSS e JavaScript puro em módulos, com tipos em comentários (JSDoc). O navegador lê os arquivos direto.
2. **Servida pelo mesmo servidor da Fase 7** (`src/api/estaticos/`). Mesma origem: sem CORS, e a CSP pode ser a mais fechada (`default-src 'self'`).
3. **Frontend em camadas**, como o backend:
   - `dominio/`: regras puras (testadas no Node);
   - `api/`: o único que fala com o servidor;
   - `estado/`: a loja do estado da tela;
   - `controlador/`: orquestra (não decide a entrevista);
   - `telas/` e `componentes/`: só desenham;
   - `util/dom.js`: o único jeito de criar elementos.
   As regras de dependência entre camadas viraram teste (`test/web/estrutura.test.ts`, VC-31).

## Por quê

- Com 4 telas, um framework custaria mais (dependências, build, coisa para vigiar) do que economizaria.
- Dá para ler cada linha. O projeto é para aprender.
- Um porteiro só para a rede (`api/cliente.js`) e um só para o HTML (`util/dom.js`) tornam a segurança fácil de conferir.
- Mesmo padrão de camadas no back e no front: um desenho só para aprender.

## Alternativas consideradas

- **React/Vue com build (Vite):** descartado por enquanto. Muita peça nova para 4 telas.
- **4 arquivos soltos (`app.js` com tudo):** descartado. Funcionaria, mas misturaria regra, rede e desenho, e seria difícil de testar e de crescer.

## Consequências e limites

- O desenho das telas não tem teste automático (o Node não tem navegador). Fica coberto pelas regras de camada, pela varredura contra `innerHTML` e pela conferência manual.
- Cada mudança redesenha a tela inteira (menos ao digitar). Simples, mas pode tirar o foco do teclado em alguns casos.
- Sem login: quem tem o link da sessão vê a entrevista.

## Quando rever esta decisão

- A tela crescer (muitas telas, formulários complexos): avaliar um framework leve.
- Entrar a voz (v2): uma peça nova conversa com o controlador.
- Entrar login: a sessão deixa de depender só do link.
