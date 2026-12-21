// MAIN: o ponto de entrada. Único lugar que mexe no navegador (endereço, histórico, tema salvo,
// tema do sistema, microfone e alto-falante). Liga: cliente → api → loja → controladores → <App/>.

import { createRoot } from "react-dom/client";
import "../estilos/tokens.css";
import "../estilos/base.css";
import "../estilos/componentes.css";
import "../estilos/telas.css";
import { criarCliente } from "./api/cliente.js";
import { criarApiDaEntrevista } from "./api/entrevista.api.js";
import { criarApiDaConta } from "./api/conta.api.js";
import { criarLoja, ESTADO_INICIAL } from "./estado/loja.js";
import { criarControlador } from "./controlador/entrevista.controlador.js";
import { criarControladorDaConta } from "./controlador/conta.controlador.js";
import { criarControladorDeVoz } from "./controlador/voz.controlador.js";
import { criarVoz } from "./voz/navegador.voz.js";
import { App } from "./App.jsx";

const CHAVE_DO_TEMA = "tema";

/** O navegador de verdade, do jeito que o controlador espera. */
const navegador = {
  /** @param {string} h */
  gravarHash: (h) => history.replaceState(null, "", h),
  limparHash: () => history.replaceState(null, "", location.pathname + location.search),
  /** @param {"claro" | "escuro"} t */
  salvarTema: (t) => {
    try {
      localStorage.setItem(CHAVE_DO_TEMA, t);
    } catch {
      // navegador sem armazenamento (modo privado): o tema só não fica salvo
    }
  },
  /** @param {number} ms @param {() => void} fn */
  agendar: (ms, fn) => void setTimeout(fn, ms),
};

const loja = criarLoja(ESTADO_INICIAL);
const cliente = criarCliente();
const apiDaConta = criarApiDaConta(cliente);
const controlador = criarControlador({ api: { ...criarApiDaEntrevista(cliente), quemE: apiDaConta.quemE }, loja, navegador });
const conta = criarControladorDaConta({ api: apiDaConta, loja, navegador, continuar: controlador.continuar });
const voz = criarControladorDeVoz({
  loja,
  voz: criarVoz(window),
  entrevista: controlador,
  agendar: navegador.agendar,
  agora: () => performance.now(),
});
voz.iniciar();
voz.visibilidade(document.hidden);
document.addEventListener("visibilitychange", () => voz.visibilidade(document.hidden));

let temaSalvo = null;
try {
  temaSalvo = localStorage.getItem(CHAVE_DO_TEMA);
} catch {
  temaSalvo = null;
}

createRoot(/** @type {HTMLElement} */ (document.getElementById("app"))).render(<App loja={loja} controlador={controlador} conta={conta} voz={voz} />);
void controlador.iniciar(location.hash, temaSalvo, matchMedia("(prefers-color-scheme: dark)").matches);
