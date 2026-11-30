// COMPONENTE · botão de tema: troca entre claro e escuro. Só desenha e avisa o clique.

import { rotuloDoBotao } from "../dominio/tema.js";

/** @param {{ tema: "claro" | "escuro", aoTrocar: () => void }} props */
export function BotaoTema({ tema, aoTrocar }) {
  return (
    <button
      type="button"
      className="botao-tema"
      aria-label={tema === "escuro" ? "Mudar para o tema claro" : "Mudar para o tema escuro"}
      onClick={aoTrocar}
    >
      {rotuloDoBotao(tema)}
    </button>
  );
}
