// TELA · resultado: a nota final, as notas por área, o aviso de revisão humana e o feedback do
// orientador (Fase 10). Tudo já vem pronto e conferido do servidor; aqui só se mostra (como texto).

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

/** @param {{ f: { nome: string, nota: number, bom: string, melhorar: string, citacao: string, dica: string } }} props */
function CartaoFeedback({ f }) {
  return (
    <div className="cartao-feedback">
      <h3 className="cartao-feedback__titulo">
        {f.nome}
        <small>{`${f.nota}/5`}</small>
      </h3>
      <div className="cartao-feedback__bloco">
        <b>O que funcionou</b>
        {f.bom}
      </div>
      <div className="cartao-feedback__bloco">
        <b>Onde dava para ser mais claro</b>
        {f.melhorar}
      </div>
      <blockquote className="cartao-feedback__citacao">{`“${f.citacao}”`}</blockquote>
      <p className="cartao-feedback__dica">
        <b>Dica</b>
        {f.dica}
      </p>
    </div>
  );
}

/** @param {{ estado: Estado, aoNova: () => void, aoTrocarTema: () => void, aoSair?: () => void }} props */
export function ResultadoTela({ estado, aoNova, aoTrocarTema, aoSair }) {
  const r = estado.resultado;
  return (
    <main className="pagina">
      <Cabecalho titulo={estado.vagaTitulo ?? "AI Interview"} subtitulo="resultado" tema={estado.tema} aoTrocarTema={aoTrocarTema} aoSair={aoSair} />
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
      {r && r.feedback && (
        <section className="feedback" aria-labelledby="titulo-feedback">
          <h2 id="titulo-feedback">Como você foi e como melhorar</h2>
          <p className="sub">Um retorno sobre cada área, com base no que você respondeu.</p>
          {r.feedback.map((f) => (
            <CartaoFeedback key={f.nome} f={f} />
          ))}
        </section>
      )}
      <button type="button" className="botao botao--secundario" onClick={aoNova}>
        Nova entrevista
      </button>
    </main>
  );
}
