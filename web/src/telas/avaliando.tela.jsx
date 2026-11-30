// TELA · avaliando: a entrevista acabou e a nota está sendo calculada no servidor.

import { Cabecalho } from "../componentes/cabecalho.jsx";
import { Aviso } from "../componentes/aviso.jsx";

/** @typedef {import("../estado/loja.js").Estado} Estado */

/** @param {{ estado: Estado, aoTrocarTema: () => void }} props */
export function AvaliandoTela({ estado, aoTrocarTema }) {
  return (
    <main className="pagina">
      <Cabecalho titulo={estado.vagaTitulo ?? "AI Interview"} subtitulo="entrevista encerrada" tema={estado.tema} aoTrocarTema={aoTrocarTema} />
      {estado.erro && <Aviso texto={estado.erro} />}
      <div className="centro">
        <div className="roda" aria-hidden="true" />
        <h2 role="status">Calculando a sua nota…</h2>
        <p className="sub">Pode levar até um minuto. Se fechar a página, é só abrir o mesmo link depois.</p>
      </div>
    </main>
  );
}
