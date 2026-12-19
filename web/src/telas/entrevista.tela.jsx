// TELA · entrevista: a pergunta que o servidor mandou e o campo de resposta.
// Não conta perguntas nem decide o fim (VC-30). O React só troca o que mudou: digitar não perde o cursor.

import { useEffect, useRef } from "react";
import { Cabecalho } from "../componentes/cabecalho.jsx";
import { Aviso } from "../componentes/aviso.jsx";
import { ControleVoz } from "../componentes/controle-voz.jsx";
import { podeEnviar, contador, LIMITE_RESPOSTA } from "../dominio/resposta.js";

/** @typedef {import("../estado/loja.js").Estado} Estado */

const TECLAS_DE_ANDAR = /^(Arrow|Home|End|Page)/;
const ID_DA_PERGUNTA = "pergunta-atual";

/**
 * @param {{
 *   estado: Estado,
 *   aoEditar: (texto: string) => void,
 *   aoEnviar: () => void,
 *   aoTrocarTema: () => void,
 *   aoSegurar?: () => void,
 *   acoesDaVoz?: { aoLigar(): void, aoDesligar(): void, aoFalar(): void, aoTerminar(): void },
 * }} props
 */
export function EntrevistaTela({ estado, aoEditar, aoEnviar, aoTrocarTema, aoSegurar, acoesDaVoz }) {
  const campo = useRef(/** @type {HTMLTextAreaElement | null} */ (null));

  // Pergunta nova (ou fim do envio): o foco vai para o campo, com o cursor no fim do texto.
  useEffect(() => {
    if (estado.enviando || !campo.current) return;
    campo.current.focus();
    const fim = campo.current.value.length;
    campo.current.setSelectionRange(fim, fim);
  }, [estado.pergunta, estado.enviando]);

  // Enquanto ouve, a caixa acompanha o fim do texto: a pessoa confere o que acabou de falar.
  useEffect(() => {
    const ouvindo = estado.voz.fase === "ouvindo" || estado.voz.fase === "contando";
    if (ouvindo && campo.current) campo.current.scrollTop = campo.current.scrollHeight;
  }, [estado.rascunho, estado.voz.fase]);

  /** @param {import("react").KeyboardEvent} e */
  function teclas(e) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      aoEnviar();
    } else if (TECLAS_DE_ANDAR.test(e.key)) aoSegurar?.(); // está indo corrigir uma palavra
  }

  return (
    <main className="pagina">
      <Cabecalho titulo={estado.vagaTitulo ?? "AI Interview"} subtitulo="pergunta da entrevistadora" tema={estado.tema} aoTrocarTema={aoTrocarTema} />
      {estado.erro && <Aviso texto={estado.erro} />}
      <div className="pergunta" id={ID_DA_PERGUNTA}>
        <span className="pergunta__rotulo">Pergunta</span>
        {estado.pergunta ?? ""}
      </div>
      <ControleVoz voz={estado.voz} naEntrevista enviando={estado.enviando} {...acoesDaVoz} />
      <textarea
        ref={campo}
        className="campo"
        aria-label="Sua resposta"
        aria-describedby={ID_DA_PERGUNTA}
        placeholder="Escreva sua resposta…"
        maxLength={LIMITE_RESPOSTA}
        disabled={estado.enviando}
        value={estado.rascunho}
        onChange={(e) => aoEditar(e.target.value)}
        onKeyDown={teclas}
        onPointerDown={aoSegurar}
      />
      <div className="acoes">
        <small>{`${contador(estado.rascunho)} · Ctrl+Enter envia`}</small>
        <button type="button" className="botao" disabled={!podeEnviar(estado.rascunho, estado.enviando)} onClick={aoEnviar}>
          {estado.enviando ? "Enviando…" : "Enviar"}
        </button>
      </div>
    </main>
  );
}
