// `npm run entrevistas` (etapa B, VC-40): a lupa do dono para as entrevistas guardadas no banco.
//   npm.cmd run entrevistas             → as 20 mais recentes (id, vaga, data, perguntas, nota)
//   npm.cmd run entrevistas -- <id>     → uma entrevista por dentro: cada pergunta marcada como nova,
//                                         aprofundamento verificado ou plano B, a resposta e a nota
// Só lê. Precisa da DATABASE_URL no .env e do banco ligado (docker compose up -d).

import { listarSessoes, lerSessao } from "../store/consulta.ts";
import { criarPool, prepararBanco } from "../store/postgres.ts";
import { descreverSessao, descreverLista } from "./descrever-sessao.ts";

if (!process.env.DATABASE_URL) {
  console.error("Falta a DATABASE_URL no .env (veja o .env.example) e o banco ligado: docker compose up -d");
  process.exit(1);
}

const pool = criarPool(process.env.DATABASE_URL, { max: 1 });
const id = process.argv[2];
let codigo = 0;
try {
  await prepararBanco(pool); // um banco de antes da etapa A ainda não tem os convites
  if (id) {
    const g = await lerSessao(pool, id);
    if (g) console.log(descreverSessao(g).join("\n"));
    else {
      console.error(`Sessão não encontrada: ${id}`);
      codigo = 1;
    }
  } else {
    console.log(descreverLista(await listarSessoes(pool)).join("\n"));
  }
} catch {
  // não mostra o erro do banco: ele pode trazer o endereço com a senha
  console.error("Não deu para falar com o banco. Suba com: docker compose up -d (ou confira a DATABASE_URL no .env).");
  codigo = 1;
} finally {
  await pool.end().catch(() => {});
}
process.exit(codigo);
