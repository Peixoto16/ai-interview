// O BLOCO DE COMANDAS (Fase 7, VC-22/24/25): onde ficam as entrevistas em andamento.
//
// Fica atrás de uma "tomada" (a interface SessionStore): quem usa só conhece criar/ler/salvar/
// ocupar/liberar. Hoje a tomada está ligada na MEMÓRIA (se o servidor desligar, as sessões somem:
// limite aceito na v1). Um dia liga num banco (ADR 0003) e as rotas nem percebem.
//
// - O número da sessão é sorteado AQUI (crypto.randomUUID), nunca vem de quem pede (VC-22).
// - A trava (ocupar/liberar) impede duas respostas ao mesmo tempo na mesma sessão (VC-24).
// - O que sai daqui é congelado: quem lê não consegue mudar o guardado por fora.

import { randomUUID } from "node:crypto";
import { registroDa } from "../loop/passo.ts";
import type { SessaoEmAndamento } from "../loop/passo.ts";
import type { SessaoGravada } from "../loop/entrevista.ts";

export interface SessaoGuardada {
  readonly id: string;
  readonly vagaId: string;
  readonly sessao: SessaoEmAndamento;
  readonly registro: SessaoGravada;
}

export interface SessionStore {
  criar(vagaId: string, sessao: SessaoEmAndamento): string; // devolve o id; lança LotadoError acima do limite
  ler(id: string): SessaoGuardada | undefined;
  salvar(id: string, sessao: SessaoEmAndamento, registro: SessaoGravada): void;
  ocupar(id: string): boolean; // false se não existe ou já está ocupada (VC-24)
  liberar(id: string): void;
  ocupada(id: string): boolean; // só pergunta, não trava (ex.: "ainda está avaliando?")
}

export class LotadoError extends Error {
  constructor() {
    super("limite de sessões em andamento atingido");
    this.name = "LotadoError";
  }
}

// Congela o objeto e tudo dentro dele.
function congelar<T>(o: T): T {
  if (o !== null && typeof o === "object" && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) congelar(v);
  }
  return o;
}

export function storeNaMemoria(op: { gerarId?: () => string; limite?: number } = {}): SessionStore {
  const gerarId = op.gerarId ?? randomUUID;
  const limite = op.limite ?? 1000;
  // Map (e não objeto comum): ids como "__proto__" ou "constructor" não acham nada escondido.
  const sessoes = new Map<string, SessaoGuardada>();
  const ocupadas = new Set<string>();

  return {
    criar(vagaId, sessao) {
      if (sessoes.size >= limite) throw new LotadoError();
      const id = gerarId();
      if (sessoes.has(id)) throw new Error(`id repetido: ${id}`); // nunca sobrescreve outra sessão
      sessoes.set(id, congelar({ id, vagaId, sessao, registro: registroDa(sessao) })); // antes da 1a resposta: sem turnos, sem nota
      return id;
    },
    ler: (id) => sessoes.get(id),
    salvar(id, sessao, registro) {
      const atual = sessoes.get(id);
      if (!atual) throw new Error(`sessão não existe: ${id}`);
      sessoes.set(id, congelar({ ...atual, sessao, registro }));
    },
    ocupar(id) {
      if (!sessoes.has(id) || ocupadas.has(id)) return false;
      ocupadas.add(id);
      return true;
    },
    liberar: (id) => void ocupadas.delete(id),
    ocupada: (id) => ocupadas.has(id),
  };
}
