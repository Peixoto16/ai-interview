// COMPONENTE · cabeçalho: o topo de toda tela (título, subtítulo e o botão de tema).

import { BotaoTema } from "./botao-tema.jsx";

/** @param {{ titulo: string, subtitulo: string, tema: "claro" | "escuro", aoTrocarTema: () => void }} props */
export function Cabecalho({ titulo, subtitulo, tema, aoTrocarTema }) {
  return (
    <header className="topo">
      <span className="topo__titulo">{titulo}</span>
      <span className="topo__direita">
        <small>{subtitulo}</small>
        <BotaoTema tema={tema} aoTrocar={aoTrocarTema} />
      </span>
    </header>
  );
}
