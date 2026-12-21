// A CAIXA DO DIA (etapa A, VC-50/51/54): quanto já foi gasto com o Claude hoje, em micro-dólares.
//
// Duas versões com o mesmo contrato, como o store das sessões: memória (some ao desligar) e Postgres.
// `reservar` é a parte importante: conferir e somar são UMA operação só. Separadas, duas chamadas ao
// mesmo tempo leriam "ainda cabe" e as duas gastariam.

import type { Pool } from "pg";
import { BancoIndisponivel } from "./sessoes.ts";

export interface DiaDeGasto {
  dia: string; // "2026-12-18"
  micro: number;
  entrevistas: number;
}

export interface Caixa {
  reservar(dia: string, micro: number, corteMicro: number): Promise<boolean>; // false = não cabe (e nada é somado)
  acertar(dia: string, diferencaMicro: number): Promise<number>; // soma a diferença e devolve o total do dia
  gastoDe(dia: string): Promise<number>;
  contarEntrevista(dia: string): Promise<void>;
  ultimos(n: number): Promise<DiaDeGasto[]>; // só dias com uso, do mais novo para o mais velho
}

export function caixaNaMemoria(): Caixa {
  const dias = new Map<string, DiaDeGasto>();
  const abrir = (dia: string): DiaDeGasto => {
    const d = dias.get(dia) ?? { dia, micro: 0, entrevistas: 0 };
    dias.set(dia, d);
    return d;
  };
  return {
    async reservar(dia, micro, corteMicro) {
      if ((dias.get(dia)?.micro ?? 0) + micro > corteMicro) return false;
      abrir(dia).micro += micro;
      return true;
    },
    acertar: async (dia, diferenca) => (abrir(dia).micro += diferenca),
    gastoDe: async (dia) => dias.get(dia)?.micro ?? 0,
    contarEntrevista: async (dia) => void abrir(dia).entrevistas++,
    ultimos: async (n) => [...dias.values()].sort((a, b) => (a.dia < b.dia ? 1 : -1)).slice(0, n).map((d) => ({ ...d })),
  };
}

export function caixaPostgres(pool: Pool): Caixa {
  // Qualquer falha do banco vira BancoIndisponivel, como no store (VC-38).
  async function consultar<T extends object>(sql: string, valores: unknown[]) {
    try {
      return await pool.query<T>(sql, valores);
    } catch (e) {
      throw new BancoIndisponivel(e);
    }
  }

  return {
    async reservar(dia, micro, corteMicro) {
      // Uma consulta só: o banco confere e soma com a linha do dia travada. Nenhuma linha = não coube.
      const r = await consultar(
        `INSERT INTO gastos (dia, micro) SELECT $1::date, $2::bigint WHERE $2::bigint <= $3::bigint
         ON CONFLICT (dia) DO UPDATE SET micro = gastos.micro + EXCLUDED.micro
           WHERE gastos.micro + EXCLUDED.micro <= $3::bigint
         RETURNING micro`,
        [dia, micro, corteMicro],
      );
      return r.rowCount === 1;
    },
    async acertar(dia, diferenca) {
      const r = await consultar<{ micro: string }>(
        `INSERT INTO gastos (dia, micro) VALUES ($1::date, $2::bigint)
         ON CONFLICT (dia) DO UPDATE SET micro = gastos.micro + EXCLUDED.micro RETURNING micro`,
        [dia, diferenca],
      );
      return Number(r.rows[0].micro);
    },
    async gastoDe(dia) {
      const r = await consultar<{ micro: string }>("SELECT micro FROM gastos WHERE dia = $1::date", [dia]);
      return Number(r.rows[0]?.micro ?? 0); // bigint chega como texto
    },
    async contarEntrevista(dia) {
      await consultar(
        `INSERT INTO gastos (dia, entrevistas) VALUES ($1::date, 1)
         ON CONFLICT (dia) DO UPDATE SET entrevistas = gastos.entrevistas + 1`,
        [dia],
      );
    },
    async ultimos(n) {
      const r = await consultar<{ dia: string; micro: string; entrevistas: number }>(
        "SELECT dia::text AS dia, micro, entrevistas FROM gastos ORDER BY gastos.dia DESC LIMIT $1",
        [n],
      );
      return r.rows.map((l) => ({ dia: l.dia, micro: Number(l.micro), entrevistas: l.entrevistas }));
    },
  };
}
