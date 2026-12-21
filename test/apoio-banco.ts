// Apoio dos testes que usam o Postgres (etapa B). Cada arquivo de teste usa o seu próprio "schema"
// (uma pasta dentro do banco), para os arquivos, que rodam ao mesmo tempo, não se atrapalharem.
// Banco desligado → undefined, e o teste é PULADO com aviso (nunca passa verde em silêncio).
// No CI (CI=true) é diferente: sem banco, FALHA.
import pg from "pg";
import type { Pool } from "pg";
import { prepararBanco } from "../src/store/postgres.ts";

export const URL_TESTE =
  process.env.DATABASE_URL_TESTE ?? "postgres://ai_interview:dev-local-apenas@127.0.0.1:5433/ai_interview_teste";

const abertos = new Map<string, Promise<Pool | undefined>>();

export function bancoDeTeste(esquema: string): Promise<Pool | undefined> {
  if (!/^[a-z_]+$/.test(esquema)) throw new Error(`nome de schema inválido: ${esquema}`);
  let p = abertos.get(esquema);
  if (!p) {
    p = abrir(esquema);
    abertos.set(esquema, p);
  }
  return p;
}

async function abrir(esquema: string): Promise<Pool | undefined> {
  const pool = new pg.Pool({ connectionString: URL_TESTE, options: `-c search_path=${esquema}`, connectionTimeoutMillis: 1000, max: 4 });
  pool.on("error", () => {}); // conexão parada que cai: não derruba o processo de teste
  try {
    await pool.query(`CREATE SCHEMA IF NOT EXISTS ${esquema}`);
    await pool.query("DROP TABLE IF EXISTS sessoes, entradas, contas, gastos");
    await prepararBanco(pool);
    return pool;
  } catch {
    await pool.end().catch(() => {});
    // No CI, pular seria um verde falso (VC-36/37/38 sem teste): lá, sem banco é erro.
    if (process.env.CI === "true") throw new Error("CI sem banco: o serviço postgres do workflow não respondeu");
    return undefined;
  }
}

// O node:test espera o processo esvaziar; fecha as conexões quando os testes do arquivo acabarem.
export async function fecharBancos(): Promise<void> {
  for (const p of abertos.values()) await (await p)?.end().catch(() => {});
  abertos.clear();
}
