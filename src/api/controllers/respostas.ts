// O que os controllers têm em comum: montar um erro e traduzir erro com nome (do service) em código HTTP.

import type { Resposta } from "../models/http.ts";
import {
  ErroDaEntrevista, VagaDesconhecida, SessaoNaoEncontrada, EntrevistaEncerrada, SessaoOcupada, ServidorCheio,
  ServicoIndisponivel, LimiteDoDia, LimiteDaConta,
  PrecisaEntrar, EmailOuSenhaErrados, EmailJaUsado, MuitasTentativas,
} from "../models/erros.ts";

export const erro = (status: number, mensagem: string): Resposta => ({ status, corpo: { erro: mensagem } });

const STATUS: [new () => ErroDaEntrevista, number][] = [
  [VagaDesconhecida, 400],
  [PrecisaEntrar, 401],
  [EmailOuSenhaErrados, 401],
  [SessaoNaoEncontrada, 404],
  [EntrevistaEncerrada, 409],
  [SessaoOcupada, 409],
  [EmailJaUsado, 409],
  [MuitasTentativas, 429],
  [ServidorCheio, 503],
  [ServicoIndisponivel, 503],
  [LimiteDoDia, 429],
  [LimiteDaConta, 429],
];

// Erro sem nome (bug) sobe para o router (500).
export async function traduzir(fazer: () => Promise<Resposta>): Promise<Resposta> {
  try {
    return await fazer();
  } catch (e) {
    for (const [Tipo, status] of STATUS) if (e instanceof Tipo) return erro(status, e.message);
    throw e;
  }
}
