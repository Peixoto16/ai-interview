// APP: liga a loja (a comanda) às telas. Escolhe a tela pelo estado, repassa os cliques ao
// controlador e põe o tema no <html>. Não decide nada da entrevista e não mexe no endereço.

import { useEffect } from "react";
import { usarLoja } from "./estado/usar-loja.js";
import { VagasTela } from "./telas/vagas.tela.jsx";
import { EntrevistaTela } from "./telas/entrevista.tela.jsx";
import { AvaliandoTela } from "./telas/avaliando.tela.jsx";
import { ResultadoTela } from "./telas/resultado.tela.jsx";

/**
 * @param {{
 *   loja: { ler(): import("./estado/loja.js").Estado, assinar(fn: () => void): () => void },
 *   controlador: {
 *     comecar(id: string): unknown, editarConvite(texto: string): void, editar(texto: string): void, enviar(): unknown,
 *     novaEntrevista(): unknown, trocarTema(): void,
 *   },
 *   voz: {
 *     ligar(): void, desligar(): void, ouvirAgora(): void, terminei(): void,
 *     digitar(texto: string): void, segurar(): void, enviar(): void,
 *   },
 * }} props
 */
export function App({ loja, controlador, voz }) {
  const estado = usarLoja(loja);

  useEffect(() => {
    document.documentElement.dataset.tema = estado.tema;
  }, [estado.tema]);

  const aoTrocarTema = () => controlador.trocarTema();
  const acoesDaVoz = {
    aoLigar: () => voz.ligar(),
    aoDesligar: () => voz.desligar(),
    aoFalar: () => voz.ouvirAgora(),
    aoTerminar: () => voz.terminei(),
  };

  if (estado.tela === "vagas") {
    return (
      <VagasTela
        estado={estado}
        aoComecar={(id) => void controlador.comecar(id)}
        aoEditarConvite={(texto) => controlador.editarConvite(texto)}
        aoTrocarTema={aoTrocarTema}
        acoesDaVoz={acoesDaVoz}
      />
    );
  }
  if (estado.tela === "entrevista") {
    return (
      <EntrevistaTela
        estado={estado}
        aoEditar={(texto) => voz.digitar(texto)}
        aoEnviar={() => voz.enviar()}
        aoTrocarTema={aoTrocarTema}
        aoSegurar={() => voz.segurar()}
        acoesDaVoz={acoesDaVoz}
      />
    );
  }
  if (estado.tela === "avaliando") return <AvaliandoTela estado={estado} aoTrocarTema={aoTrocarTema} />;
  if (estado.tela === "resultado") {
    return <ResultadoTela estado={estado} aoNova={() => void controlador.novaEntrevista()} aoTrocarTema={aoTrocarTema} />;
  }
  return <p className="carregando">Carregando…</p>;
}
