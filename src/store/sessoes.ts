// O BLOCO DE COMANDAS (Fase 7, VC-22/24/25): onde ficam as entrevistas em andamento.
//
// Fica atrás de uma "tomada" (a interface SessionStore): quem usa só conhece criar/ler/salvar/
// ocupar/liberar. Duas implementações: a MEMÓRIA (aqui; se o servidor desligar, as sessões somem)
// e o POSTGRES (`postgres.ts`, etapa B, VC-36). As rotas não sabem qual está ligada.
// Tudo devolve Promise: um banco responde "depois", então a tomada já é desse formato.
//
// - O número da sessão é sorteado AQUI (crypto.randomUUID), nunca vem de quem pede (VC-22).
// - A trava (ocupar/liberar) impede duas respostas ao mesmo tempo na mesma sessão (VC-24).
// - O que sai daqui é congelado: quem lê não consegue mudar o guardado por fora. Congela uma CÓPIA,
//   para não congelar junto a vaga e a config de quem chamou.
// - Sessões vencem (VC-25), senão o bloco lota para sempre: em andamento parada há mais de 30 min
//   sai; encerrada fica 24 h (tempo de ver a nota) e sai; ocupada (avaliando) nunca sai.

import { randomUUID } from "node:crypto";
import { registroDa, acabou } from "../loop/passo.ts";
import type { SessaoEmAndamento } from "../loop/passo.ts";
import type { SessaoGravada } from "../loop/entrevista.ts";

export interface SessaoGuardada {
  readonly id: string;
  readonly vagaId: string;
  readonly sessao: SessaoEmAndamento;
  readonly registro: SessaoGravada;
  readonly conviteId?: number; // qual convite começou (VC-55); ausente = começou sem convite
}

export interface SessionStore {
  criar(vagaId: string, sessao: SessaoEmAndamento, conviteId?: number): Promise<string>; // devolve o id; rejeita com LotadoError acima do limite
  ler(id: string): Promise<SessaoGuardada | undefined>;
  salvar(id: string, sessao: SessaoEmAndamento, registro: SessaoGravada): Promise<void>;
  ocupar(id: string): Promise<boolean>; // false se não existe ou já está ocupada (VC-24)
  liberar(id: string): Promise<void>;
  ocupada(id: string): Promise<boolean>; // só pergunta, não trava (ex.: "ainda está avaliando?")
}

export class LotadoError extends Error {
  constructor() {
    super("limite de sessões em andamento atingido");
    this.name = "LotadoError";
  }
}

// O banco não respondeu (VC-38). O erro original (que pode ter endereço, usuário...) fica só no
// `cause`, para o servidor; quem traduz para o candidato é a API, com uma frase curta.
export class BancoIndisponivel extends Error {
  constructor(causa?: unknown) {
    super("banco indisponível", { cause: causa });
    this.name = "BancoIndisponivel";
  }
}

export const INATIVA_MS = 30 * 60_000; // em andamento sem uso: 30 min
export const ENCERRADA_MS = 24 * 60 * 60_000; // encerrada: 24 h para ver a nota

// Congela uma cópia do objeto e tudo dentro dela (o original de quem chamou fica intocado).
function congelarCopia<T>(o: T): T {
  return congelar(structuredClone(o));
}

export function congelar<T>(o: T): T {
  if (o !== null && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) congelar(v);
  }
  return o;
}

export function storeNaMemoria(
  op: { gerarId?: () => string; limite?: number; agora?: () => number; inativaMs?: number; encerradaMs?: number } = {},
): SessionStore {
  const gerarId = op.gerarId ?? randomUUID;
  const limite = op.limite ?? 1000;
  const agora = op.agora ?? Date.now;
  const inativaMs = op.inativaMs ?? INATIVA_MS;
  const encerradaMs = op.encerradaMs ?? ENCERRADA_MS;
  // Map (e não objeto comum): ids como "__proto__" ou "constructor" não acham nada escondido.
  const sessoes = new Map<string, SessaoGuardada>();
  const ultimoUso = new Map<string, number>();
  const ocupadas = new Set<string>();

  // Venceu? Ocupada nunca vence (a avaliação do fim está rodando).
  function venceu(id: string, g: SessaoGuardada): boolean {
    if (ocupadas.has(id)) return false;
    const prazo = acabou(g.sessao) ? encerradaMs : inativaMs;
    return agora() - (ultimoUso.get(id) ?? 0) > prazo;
  }
  function tirar(id: string): void {
    sessoes.delete(id);
    ultimoUso.delete(id);
  }
  function viva(id: string): SessaoGuardada | undefined {
    const g = sessoes.get(id);
    if (g && venceu(id, g)) {
      tirar(id);
      return undefined;
    }
    return g;
  }

  return {
    async criar(vagaId, sessao, conviteId) {
      for (const [id, g] of sessoes) if (venceu(id, g)) tirar(id); // abre espaço antes de conferir o teto
      if (sessoes.size >= limite) throw new LotadoError();
      const id = gerarId();
      if (sessoes.has(id)) throw new Error(`id repetido: ${id}`); // nunca sobrescreve outra sessão
      sessoes.set(id, congelarCopia({ id, vagaId, sessao, registro: registroDa(sessao), ...(conviteId === undefined ? {} : { conviteId }) })); // antes da 1a resposta: sem turnos, sem nota
      ultimoUso.set(id, agora());
      return id;
    },
    ler: async (id) => viva(id),
    async salvar(id, sessao, registro) {
      const atual = viva(id);
      if (!atual) throw new Error(`sessão não existe: ${id}`);
      sessoes.set(id, congelarCopia({ ...atual, sessao, registro }));
      ultimoUso.set(id, agora());
    },
    async ocupar(id) {
      if (!viva(id) || ocupadas.has(id)) return false;
      ocupadas.add(id);
      return true;
    },
    liberar: async (id) => void ocupadas.delete(id),
    ocupada: async (id) => ocupadas.has(id),
  };
}
