// `npm run gastos` (etapa A, VC-54): quanto o servidor gastou com o Claude. Só lê. Precisa da DATABASE_URL.
// A média é gasto do dia ÷ entrevistas começadas no dia: uma estimativa, não o custo de cada entrevista.

import { criarPool, prepararBanco } from "../store/postgres.ts";
import { caixaPostgres } from "../store/gastos.ts";
import { diaDe } from "../gasto/precos.ts";
import { lerTetoMicro } from "./ajustes.ts";
import { descreverGastos } from "./descrever-controle.ts";

if (!process.env.DATABASE_URL) {
  console.error("Falta a DATABASE_URL no .env (veja o .env.example) e o banco ligado: docker compose up -d");
  process.exit(1);
}
let teto: number;
try {
  teto = lerTetoMicro(process.env.TETO_DIARIO_USD);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}

const pool = criarPool(process.env.DATABASE_URL, { max: 1 });
let codigo = 0;
try {
  await prepararBanco(pool);
  console.log(descreverGastos(await caixaPostgres(pool).ultimos(7), teto, diaDe(Date.now())).join("\n"));
} catch {
  // não mostra o erro do banco: ele pode trazer o endereço com a senha
  console.error("Não deu para falar com o banco. Suba com: docker compose up -d (ou confira a DATABASE_URL no .env).");
  codigo = 1;
} finally {
  await pool.end().catch(() => {});
}
process.exit(codigo);
