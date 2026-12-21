// OS CONVITES NO BANCO (etapa A, VC-47/48/49): a portaria. Guarda a impressão do código, nunca o código.

import type { Pool } from "pg";
import { BancoIndisponivel } from "./sessoes.ts";
import { gerarCodigo, normalizarCodigo, impressaoDoCodigo } from "../convite/codigo.ts";

export type UsoDoConvite = { ok: true; conviteId: number } | { ok: false; motivo: "invalido" | "esgotado" };

// O que o service precisa: entrar e, se a sessão não puder ser criada, devolver o uso.
export interface Portaria {
  usar(codigo: string): Promise<UsoDoConvite>;
  devolver(conviteId: number): Promise<void>;
}

export interface ConviteListado {
  id: number;
  nome: string;
  limite: number;
  usadas: number;
  cancelado: boolean;
  criadoEm: number;
}

// O que o dono faz (pelos comandos do terminal).
export interface Convites extends Portaria {
  criar(nome: string, limite: number): Promise<{ id: number; codigo: string }>; // a ÚNICA vez que o código aparece
  listar(): Promise<ConviteListado[]>;
  cancelar(id: number): Promise<boolean>; // false = não existe
}

export const LIMITE_POR_CONVITE = 50;
export const LIMITE_DO_NOME = 60;

export function convitesPostgres(pool: Pool): Convites {
  async function consultar<T extends object>(sql: string, valores: unknown[]) {
    try {
      return await pool.query<T>(sql, valores);
    } catch (e) {
      throw new BancoIndisponivel(e);
    }
  }

  return {
    async usar(codigo) {
      const normal = normalizarCodigo(codigo);
      if (normal === null) return { ok: false, motivo: "invalido" };
      const impressao = impressaoDoCodigo(normal);
      // Conferir e descontar numa consulta só (VC-48): separadas, duas pessoas leriam "sobra 1" juntas.
      const r = await consultar<{ id: number }>(
        `UPDATE convites SET usadas = usadas + 1
          WHERE impressao = $1 AND NOT cancelado AND usadas < limite RETURNING id`,
        [impressao],
      );
      if (r.rows[0]) return { ok: true, conviteId: r.rows[0].id };
      // Não entrou: só agora vale perguntar por quê. Cancelado responde igual a inexistente.
      const c = await consultar("SELECT id FROM convites WHERE impressao = $1 AND NOT cancelado", [impressao]);
      return { ok: false, motivo: c.rowCount === 0 ? "invalido" : "esgotado" };
    },

    async devolver(conviteId) {
      await consultar("UPDATE convites SET usadas = usadas - 1 WHERE id = $1 AND usadas > 0", [conviteId]);
    },

    async criar(nome, limite) {
      const limpo = nome.trim().replace(/\s+/g, " ");
      if (limpo === "" || limpo.length > LIMITE_DO_NOME) throw new RangeError(`o nome tem que ter de 1 a ${LIMITE_DO_NOME} caracteres`);
      if (!Number.isInteger(limite) || limite < 1 || limite > LIMITE_POR_CONVITE) {
        throw new RangeError(`o número de entrevistas tem que ser de 1 a ${LIMITE_POR_CONVITE}`);
      }
      const codigo = gerarCodigo();
      const r = await consultar<{ id: number }>(
        "INSERT INTO convites (impressao, nome, limite, criado_em) VALUES ($1, $2, $3, $4) RETURNING id",
        [impressaoDoCodigo(normalizarCodigo(codigo)!), limpo, limite, Date.now()],
      );
      return { id: r.rows[0].id, codigo };
    },

    async listar() {
      const r = await consultar<{ id: number; nome: string; limite: number; usadas: number; cancelado: boolean; criado_em: string }>(
        "SELECT id, nome, limite, usadas, cancelado, criado_em FROM convites ORDER BY id DESC",
        [],
      );
      return r.rows.map(({ criado_em, ...c }) => ({ ...c, criadoEm: Number(criado_em) }));
    },

    async cancelar(id) {
      const r = await consultar("UPDATE convites SET cancelado = true WHERE id = $1", [id]);
      return r.rowCount === 1;
    },
  };
}
