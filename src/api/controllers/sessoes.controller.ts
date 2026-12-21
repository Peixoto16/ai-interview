// CONTROLLER: o "garçom". Traduz entre o mundo HTTP e o service:
//   entrada: confere o formato do corpo (models/pedidos) → 400 se estiver torto;
//   chama o service;
//   saída: devolve status + corpo; e traduz os erros com nome do service em código HTTP.
// Ele NÃO mexe no laço, no store nem no harness: só fala com o service.

import type { Resposta } from "../models/http.ts";
import { lerComecar, lerResposta } from "../models/pedidos.ts";
import {
  ErroDaEntrevista, VagaDesconhecida, SessaoNaoEncontrada, EntrevistaEncerrada, SessaoOcupada, ServidorCheio,
  ServicoIndisponivel, ConviteInvalido, ConviteEsgotado, LimiteDoDia,
} from "../models/erros.ts";
import type { ServicoDeEntrevista } from "../services/entrevista.service.ts";

const resposta = (status: number, corpo: object): Resposta => ({ status, corpo: { ...corpo } });
export const erro = (status: number, mensagem: string): Resposta => ({ status, corpo: { erro: mensagem } });

// Erro com nome do service → código HTTP. Erro sem nome (bug) sobe para o router (500).
const STATUS: [new () => ErroDaEntrevista, number][] = [
  [VagaDesconhecida, 400],
  [SessaoNaoEncontrada, 404],
  [EntrevistaEncerrada, 409],
  [SessaoOcupada, 409],
  [ServidorCheio, 503],
  [ServicoIndisponivel, 503],
  [ConviteInvalido, 403],
  [ConviteEsgotado, 403],
  [LimiteDoDia, 429],
];

function traduzir(e: unknown): Resposta {
  for (const [Tipo, status] of STATUS) if (e instanceof Tipo) return erro(status, e.message);
  throw e;
}

export interface ControllerDeSessoes {
  vagas(): Promise<Resposta>;
  comecar(corpo: string): Promise<Resposta>;
  responder(id: string, corpo: string): Promise<Resposta>;
  ver(id: string): Promise<Resposta>;
}

export function criarControllerDeSessoes(servico: ServicoDeEntrevista): ControllerDeSessoes {
  return {
    async vagas() {
      return resposta(200, { vagas: servico.listarVagas(), exigeConvite: servico.exigeConvite() });
    },

    async comecar(corpo) {
      const c = lerComecar(corpo);
      if (!c.ok) return erro(400, c.erro);
      try {
        return resposta(201, await servico.comecar(c.dado.vagaId, c.dado.convite));
      } catch (e) {
        return traduzir(e);
      }
    },

    async responder(id, corpo) {
      const c = lerResposta(corpo);
      if (!c.ok) return erro(400, c.erro);
      try {
        return resposta(200, await servico.responder(id, c.dado.resposta));
      } catch (e) {
        return traduzir(e);
      }
    },

    async ver(id) {
      try {
        return resposta(200, await servico.ver(id));
      } catch (e) {
        return traduzir(e);
      }
    },
  };
}
