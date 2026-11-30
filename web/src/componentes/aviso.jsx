// COMPONENTE · aviso: a faixa amarela (erro ou revisão humana). O texto é sempre texto.

/** @param {{ texto: string, alerta?: boolean }} props  alerta = leitor de tela anuncia na hora (erros) */
export function Aviso({ texto, alerta = true }) {
  return (
    <div className="aviso" role={alerta ? "alert" : undefined}>
      {texto}
    </div>
  );
}
