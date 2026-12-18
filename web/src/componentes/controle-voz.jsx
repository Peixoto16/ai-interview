// COMPONENTE · controle da voz: os botões, a situação da conversa e o aviso de privacidade (VC-46).
// Só desenha a fase que recebeu e repassa os cliques.

import { Aviso } from "./aviso.jsx";
import { AVISO_PRIVACIDADE, LEMBRETE_TERMOS } from "../dominio/voz.js";

/** @typedef {{ ligada: boolean, fase: "parada" | "falando" | "abrindo" | "ouvindo" | "contando" | "fechando", segundos: number | null, aviso: string | null, podeFalar: boolean, podeOuvir: boolean }} Voz */

/** @param {{ voz: Voz, naEntrevista: boolean }} props */
function Situacao({ voz, naEntrevista }) {
  if (!naEntrevista) return "Voz ligada. Escolha a vaga e a primeira pergunta será falada.";
  if (voz.fase === "falando") return "🔊 A entrevistadora está falando";
  if (voz.fase === "abrindo") return "Abrindo o microfone…";
  if (voz.fase === "ouvindo") return "🎤 Ouvindo você";
  if (voz.fase === "fechando") return "Finalizando…";
  if (voz.fase === "contando") {
    // O número fica fora do leitor de tela: senão ele contaria por cima da pessoa.
    return (
      <>
        Enviando em <span aria-hidden="true">{voz.segundos}</span>…
      </>
    );
  }
  return voz.podeOuvir ? "Voz ligada" : "Este navegador só lê as perguntas. Responda digitando.";
}

/**
 * @param {{
 *   voz: Voz,
 *   naEntrevista: boolean,
 *   enviando: boolean,
 *   aoLigar?: () => void,
 *   aoDesligar?: () => void,
 *   aoFalar?: () => void,
 *   aoTerminar?: () => void,
 * }} props
 */
export function ControleVoz({ voz, naEntrevista, enviando, aoLigar, aoDesligar, aoFalar, aoTerminar }) {
  if (!voz.podeFalar && !voz.podeOuvir) return null;

  if (!voz.ligada) {
    return (
      <div className="voz">
        <button type="button" className="botao botao--secundario" onClick={aoLigar}>
          Conversar por voz
        </button>
        <small className="voz__nota">{AVISO_PRIVACIDADE}</small>
      </div>
    );
  }

  const escutando = voz.fase === "abrindo" || voz.fase === "ouvindo" || voz.fase === "contando";
  return (
    <div className="voz voz--ligada">
      {voz.aviso && <Aviso texto={voz.aviso} />}
      <span className="voz__situacao" role="status">
        <Situacao voz={voz} naEntrevista={naEntrevista} />
      </span>
      {naEntrevista && voz.podeOuvir && voz.fase === "falando" && (
        <button type="button" className="botao botao--secundario" onClick={aoFalar}>
          Responder agora
        </button>
      )}
      {naEntrevista && voz.podeOuvir && voz.fase === "parada" && (
        <button type="button" className="botao" disabled={enviando} onClick={aoFalar}>
          🎤 Falar
        </button>
      )}
      {naEntrevista && escutando && (
        <button type="button" className="botao" onClick={aoTerminar}>
          Terminei
        </button>
      )}
      <button type="button" className="botao botao--secundario" onClick={aoDesligar}>
        Desligar voz
      </button>
      {naEntrevista && voz.podeOuvir && <small className="voz__nota">{LEMBRETE_TERMOS}</small>}
    </div>
  );
}
