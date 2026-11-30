// TELA · resultado: a nota final, as notas por área e o aviso de revisão humana.
// A nota já vem pronta do servidor (calculada em código lá); aqui só se mostra.

import { Cabecalho } from "../componentes/cabecalho.jsx";
import { Aviso } from "../componentes/aviso.jsx";

/** @typedef {import("../estado/loja.js").Estado} Estado */

/** @param {{ nota: number }} props  nota de 1 a 5 em quadradinhos */
function Pontos({ nota }) {
  return (
    <span className="pontos" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={i <= nota ? "pontos__item pontos__item--cheio" : "pontos__item"} />
      ))}
    </span>
  );
}

/** @param {{ estado: Estado, aoNova: () => void, aoTrocarTema: () => void }} props */
export function ResultadoTela({ estado, aoNova, aoTrocarTema }) {
  const r = estado.resultado;
  return (
    <main className="pagina">
      <Cabecalho titulo={estado.vagaTitulo ?? "AI Interview"} subtitulo="resultado" tema={estado.tema} aoTrocarTema={aoTrocarTema} />
      {estado.erro && <Aviso texto={estado.erro} />}
      <p className="sub">Nota final</p>
      <div className="nota">{r ? r.nota : "sem nota"}</div>
      {r && r.revisaoHumana && <Aviso texto="Esta entrevista vai ser revisada por uma pessoa antes da nota final." alerta={false} />}
      {r && r.areas ? (
        <ul className="areas">
          {r.areas.map((a) => (
            <li className="areas__item" key={a.nome}>
              <span>{a.nome}</span>
              <span className="areas__valor">
                <Pontos nota={a.nota} />
                <span className="areas__numero">{`${a.nota}/5`}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="sub">Notas por área: ainda não disponíveis.</p>
      )}
      <button type="button" className="botao botao--secundario" onClick={aoNova}>
        Nova entrevista
      </button>
    </main>
  );
}
