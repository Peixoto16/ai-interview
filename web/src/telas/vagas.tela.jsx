// TELA · vagas: a lista para escolher a vaga. Só desenha; o clique vai para quem chamou.

import { Cabecalho } from "../componentes/cabecalho.jsx";
import { Aviso } from "../componentes/aviso.jsx";
import { ControleVoz } from "../componentes/controle-voz.jsx";

/** @typedef {import("../estado/loja.js").Estado} Estado */

/**
 * @param {{
 *   estado: Estado,
 *   aoComecar: (vagaId: string) => void,
 *   aoContinuar?: () => void,
 *   aoTrocarTema: () => void,
 *   aoSair?: () => void,
 *   acoesDaVoz?: { aoLigar(): void, aoDesligar(): void, aoFalar(): void, aoTerminar(): void },
 * }} props
 */
export function VagasTela({ estado, aoComecar, aoContinuar, aoTrocarTema, aoSair, acoesDaVoz }) {
  const vazia = estado.vagas.length === 0 && !estado.erro;
  return (
    <main className="pagina">
      <Cabecalho titulo="AI Interview" subtitulo={estado.voz.ligada ? "entrevista por voz" : "entrevista por texto"} tema={estado.tema} aoTrocarTema={aoTrocarTema} aoSair={aoSair} />
      {estado.erro && <Aviso texto={estado.erro} />}
      {estado.nomeDaConta && <p className="sub">{`Olá, ${estado.nomeDaConta}.`}</p>}
      {estado.sessionId && (
        <button type="button" className="botao" disabled={estado.enviando} onClick={aoContinuar}>
          Voltar para a minha entrevista
        </button>
      )}
      <h2>Escolha a vaga</h2>
      <p className="sub">Uma IA vai te fazer de 6 a 12 perguntas. No fim, você recebe uma nota.</p>
      <ControleVoz voz={estado.voz} naEntrevista={false} enviando={estado.enviando} {...acoesDaVoz} />
      {estado.vagas.map((vaga) => (
        <div className="vaga" key={vaga.id}>
          <div>
            <h3>{vaga.titulo}</h3>
            <p>{vaga.descricao}</p>
          </div>
          <button type="button" className="botao" disabled={estado.enviando} onClick={() => aoComecar(vaga.id)}>
            Começar
          </button>
        </div>
      ))}
      {vazia && <p className="sub">Nenhuma vaga disponível no momento.</p>}
    </main>
  );
}
