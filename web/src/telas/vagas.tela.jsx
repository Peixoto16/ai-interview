// TELA · vagas: a lista para escolher a vaga. Só desenha; o clique vai para quem chamou.

import { Cabecalho } from "../componentes/cabecalho.jsx";
import { Aviso } from "../componentes/aviso.jsx";

/** @typedef {import("../estado/loja.js").Estado} Estado */

/** @param {{ estado: Estado, aoComecar: (vagaId: string) => void, aoTrocarTema: () => void }} props */
export function VagasTela({ estado, aoComecar, aoTrocarTema }) {
  const vazia = estado.vagas.length === 0 && !estado.erro;
  return (
    <main className="pagina">
      <Cabecalho titulo="AI Interview" subtitulo="entrevista por texto" tema={estado.tema} aoTrocarTema={aoTrocarTema} />
      {estado.erro && <Aviso texto={estado.erro} />}
      <h2>Escolha a vaga</h2>
      <p className="sub">Uma IA vai te fazer de 6 a 12 perguntas. No fim, você recebe uma nota.</p>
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
