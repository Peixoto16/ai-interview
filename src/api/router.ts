// ROUTER: a "recepcionista". Olha o método e o endereço do pedido e manda para o controller certo.
//   GET  /vagas                   → controller.vagas (a lista da tela)
//   POST /sessoes                 → controller.comecar
//   POST /sessoes/<id>/respostas  → controller.responder
//   GET  /sessoes/<id>            → controller.ver
// Endereço desconhecido: 404. Endereço certo com método errado: 405. O número da sessão (id) vem
// daqui, do CAMINHO, e tem que ter cara de UUID (VC-22). Qualquer erro inesperado vira 500 sem detalhe.

import type { Pedido, Resposta } from "./models/http.ts";
import type { ControllerDeSessoes } from "./controllers/sessoes.controller.ts";
import { erro } from "./controllers/sessoes.controller.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const naoPermitido = () => erro(405, "método não permitido");
const naoEncontrada = () => erro(404, "rota não encontrada");

export function criarRouter(ct: ControllerDeSessoes, aoErro: (e: unknown) => void): (p: Pedido) => Promise<Resposta> {
  async function rotear(p: Pedido): Promise<Resposta> {
    const metodo = String(p.metodo).toUpperCase();
    const caminho = String(p.caminho).split("?")[0]; // a query (?a=1) é ignorada
    if (caminho === "/vagas") return metodo === "GET" ? ct.vagas() : naoPermitido();
    if (caminho === "/sessoes") return metodo === "POST" ? ct.comecar(p.corpo) : naoPermitido();
    const partes = caminho.split("/"); // "", "sessoes", id, ["respostas"]
    if (partes[1] !== "sessoes" || !UUID.test(partes[2] ?? "")) return naoEncontrada();
    const id = partes[2];
    if (partes.length === 3) return metodo === "GET" ? ct.ver(id) : naoPermitido();
    if (partes.length === 4 && partes[3] === "respostas") return metodo === "POST" ? ct.responder(id, p.corpo) : naoPermitido();
    return naoEncontrada();
  }

  return async (p) => {
    try {
      return await rotear(p);
    } catch (e) {
      aoErro(e); // o detalhe fica só no servidor
      return erro(500, "erro interno, tente de novo");
    }
  };
}
