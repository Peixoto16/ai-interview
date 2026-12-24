// APP: liga a loja (a comanda) às telas. Escolhe a tela pelo estado, repassa os cliques ao
// controlador e põe o tema no <html>. Não decide nada da entrevista e não mexe no endereço.

import { useEffect } from "react";
import { usarLoja } from "./estado/usar-loja.js";
import { ContaTela } from "./telas/conta.tela.jsx";
import { VagasTela } from "./telas/vagas.tela.jsx";
import { EntrevistaTela } from "./telas/entrevista.tela.jsx";
import { AvaliandoTela } from "./telas/avaliando.tela.jsx";
import { ResultadoTela } from "./telas/resultado.tela.jsx";
import { Aviso } from "./componentes/aviso.jsx";

/**
 * @param {{
 *   loja: { ler(): import("./estado/loja.js").Estado, assinar(fn: () => void): () => void },
 *   controlador: {
 *     comecar(id: string): unknown, continuar(): unknown, editar(texto: string): void, enviar(): unknown,
 *     novaEntrevista(): unknown, trocarTema(): void, tentarDeNovo(): unknown,
 *   },
 *   conta: {
 *     entrar(dados: { email: string, senha: string }): unknown, criarConta(dados: { nome: string, email: string, senha: string }): unknown,
 *     sair(): unknown, trocarModo(): void,
 *   },
 *   voz: {
 *     ligar(): void, desligar(): void, ouvirAgora(): void, terminei(): void,
 *     digitar(texto: string): void, segurar(): void, enviar(): void,
 *   },
 * }} props
 */
export function App({ loja, controlador, conta, voz }) {
  const estado = usarLoja(loja);

  useEffect(() => {
    document.documentElement.dataset.tema = estado.tema;
  }, [estado.tema]);

  const aoTrocarTema = () => controlador.trocarTema();
  const aoSair = () => {
    voz.desligar(); // a próxima pessoa neste computador escolhe de novo se quer o microfone
    void conta.sair();
  };
  const acoesDaVoz = {
    aoLigar: () => voz.ligar(),
    aoDesligar: () => voz.desligar(),
    aoFalar: () => voz.ouvirAgora(),
    aoTerminar: () => voz.terminei(),
  };

  if (estado.tela === "conta") {
    return (
      <ContaTela
        estado={estado}
        aoEntrar={(dados) => void conta.entrar(dados)}
        aoCriar={(dados) => void conta.criarConta(dados)}
        aoTrocarModo={() => conta.trocarModo()}
        aoTrocarTema={aoTrocarTema}
      />
    );
  }
  if (estado.tela === "vagas") {
    return (
      <VagasTela
        estado={estado}
        aoComecar={(id) => void controlador.comecar(id)}
        aoContinuar={() => void controlador.continuar()}
        aoTrocarTema={aoTrocarTema}
        aoSair={aoSair}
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
    return <ResultadoTela estado={estado} aoNova={() => void controlador.novaEntrevista()} aoTrocarTema={aoTrocarTema} aoSair={aoSair} />;
  }
  // Sem rede ao abrir: o aviso e o botão de tentar de novo, em vez de parecer que a pessoa saiu (5.2).
  if (estado.erro) {
    return (
      <main className="pagina">
        <Aviso texto={estado.erro} />
        <button type="button" className="botao" onClick={() => void controlador.tentarDeNovo()}>
          Tentar de novo
        </button>
      </main>
    );
  }
  return <p className="carregando">Carregando…</p>;
}
