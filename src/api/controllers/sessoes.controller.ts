// CONTROLLER: o "garçom". Traduz entre o mundo HTTP e o service:
//   antes de tudo: quem é? (o cookie; sem entrada válida, 401, VC-47);
//   entrada: confere o formato do corpo (models/pedidos) → 400 se estiver torto;
//   chama o service;
//   saída: devolve status + corpo; e traduz os erros com nome do service em código HTTP.
// Ele NÃO mexe no laço, no store nem no harness: só fala com o service.

import type { Resposta } from "../models/http.ts";
import { lerComecar, lerResposta } from "../models/pedidos.ts";
import type { ServicoDeEntrevista } from "../services/entrevista.service.ts";
import type { ServicoDeConta } from "../services/conta.service.ts";
import { lerToken } from "./cookie.ts";
import { erro, traduzir } from "./respostas.ts";

const resposta = (status: number, corpo: object): Resposta => ({ status, corpo: { ...corpo } });

export interface ControllerDeSessoes {
  vagas(): Promise<Resposta>;
  comecar(corpo: string, cookie?: string): Promise<Resposta>;
  responder(id: string, corpo: string, cookie?: string): Promise<Resposta>;
  ver(id: string, cookie?: string): Promise<Resposta>;
}

export function criarControllerDeSessoes(servico: ServicoDeEntrevista, contas: Pick<ServicoDeConta, "quemE">): ControllerDeSessoes {
  const contaDe = async (cookie?: string) => (await contas.quemE(lerToken(cookie))).id;

  return {
    vagas: async () => resposta(200, { vagas: servico.listarVagas() }),

    comecar: (corpo, cookie) =>
      traduzir(async () => {
        const conta = await contaDe(cookie);
        const c = lerComecar(corpo);
        if (!c.ok) return erro(400, c.erro);
        return resposta(201, await servico.comecar(c.dado.vagaId, conta));
      }),

    responder: (id, corpo, cookie) =>
      traduzir(async () => {
        const conta = await contaDe(cookie);
        const c = lerResposta(corpo);
        if (!c.ok) return erro(400, c.erro);
        return resposta(200, await servico.responder(id, c.dado.resposta, conta));
      }),

    ver: (id, cookie) => traduzir(async () => resposta(200, await servico.ver(id, await contaDe(cookie)))),
  };
}
