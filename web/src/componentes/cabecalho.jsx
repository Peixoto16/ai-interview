// COMPONENTE · cabeçalho: o topo de toda tela (título, subtítulo e o botão de tema e, onde dá para sair da conta, o Sair).

import { BotaoTema } from "./botao-tema.jsx";

/** @param {{ titulo: string, subtitulo: string, tema: "claro" | "escuro", aoTrocarTema: () => void, aoSair?: () => void }} props */
export function Cabecalho({ titulo, subtitulo, tema, aoTrocarTema, aoSair }) {
  return (
    <header className="topo">
      <span className="topo__titulo">{titulo}</span>
      <span className="topo__direita">
        <small>{subtitulo}</small>
        <BotaoTema tema={tema} aoTrocar={aoTrocarTema} />
        {aoSair && (
          <button type="button" className="botao-tema" onClick={aoSair}>
            Sair
          </button>
        )}
      </span>
    </header>
  );
}
