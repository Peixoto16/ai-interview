// TELA · vagas: a lista para escolher a vaga. Só desenha; o clique vai para quem chamou.

import { Cabecalho } from "../componentes/cabecalho.jsx";
import { Aviso } from "../componentes/aviso.jsx";
import { ControleVoz } from "../componentes/controle-voz.jsx";
import { podeComecar, LIMITE_CONVITE } from "../dominio/convite.js";

/** @typedef {import("../estado/loja.js").Estado} Estado */

/**
 * @param {{
 *   estado: Estado,
 *   aoComecar: (vagaId: string) => void,
 *   aoEditarConvite?: (texto: string) => void,
 *   aoTrocarTema: () => void,
 *   acoesDaVoz?: { aoLigar(): void, aoDesligar(): void, aoFalar(): void, aoTerminar(): void },
 * }} props
 */
export function VagasTela({ estado, aoComecar, aoEditarConvite, aoTrocarTema, acoesDaVoz }) {
  const vazia = estado.vagas.length === 0 && !estado.erro;
  return (
    <main className="pagina">
      <Cabecalho titulo="AI Interview" subtitulo={estado.voz.ligada ? "entrevista por voz" : "entrevista por texto"} tema={estado.tema} aoTrocarTema={aoTrocarTema} />
      {estado.erro && <Aviso texto={estado.erro} />}
      <h2>Escolha a vaga</h2>
      <p className="sub">Uma IA vai te fazer de 6 a 12 perguntas. No fim, você recebe uma nota.</p>
      <ControleVoz voz={estado.voz} naEntrevista={false} enviando={estado.enviando} {...acoesDaVoz} />
      {estado.exigeConvite && estado.vagas.length > 0 && (
        <label className="convite">
          <span className="convite__rotulo">Código do convite</span>
          <input
            className="campo convite__campo"
            type="text"
            placeholder="XXXX-XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={LIMITE_CONVITE}
            disabled={estado.enviando}
            value={estado.convite}
            onChange={(e) => aoEditarConvite?.(e.target.value)}
          />
        </label>
      )}
      {estado.vagas.map((vaga) => (
        <div className="vaga" key={vaga.id}>
          <div>
            <h3>{vaga.titulo}</h3>
            <p>{vaga.descricao}</p>
          </div>
          <button type="button" className="botao" disabled={!podeComecar(estado)} onClick={() => aoComecar(vaga.id)}>
            Começar
          </button>
        </div>
      ))}
      {vazia && <p className="sub">Nenhuma vaga disponível no momento.</p>}
    </main>
  );
}
