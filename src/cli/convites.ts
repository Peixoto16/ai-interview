// `npm run convites` (etapa A, VC-49): o dono cria, vê e cancela convites. Precisa da DATABASE_URL.
//   npm.cmd run convites                       → a lista
//   npm.cmd run convites -- criar "Ana" 3      → um código que vale 3 entrevistas (aparece UMA vez)
//   npm.cmd run convites -- cancelar 2         → o convite 2 não começa mais nada

import { criarPool, prepararBanco } from "../store/postgres.ts";
import { convitesPostgres } from "../store/convites.ts";
import { interpretarConvites } from "./ajustes.ts";
import { descreverConvites } from "./descrever-controle.ts";

const AJUDA = `Como usar:
  npm.cmd run convites                     lista os convites
  npm.cmd run convites -- criar "Ana" 3    cria um convite para 3 entrevistas (de 1 a 50)
  npm.cmd run convites -- cancelar 2       cancela o convite número 2`;

const cmd = interpretarConvites(process.argv.slice(2));
if (cmd.acao === "ajuda") {
  console.error(AJUDA);
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("Falta a DATABASE_URL no .env (veja o .env.example) e o banco ligado: docker compose up -d");
  process.exit(1);
}

const pool = criarPool(process.env.DATABASE_URL, { max: 1 });
let codigo = 0;
try {
  await prepararBanco(pool);
  const convites = convitesPostgres(pool);
  if (cmd.acao === "listar") console.log(descreverConvites(await convites.listar()).join("\n"));
  if (cmd.acao === "criar") {
    const novo = await convites.criar(cmd.nome, cmd.limite);
    console.log(`Convite ${novo.id} criado. Vale ${cmd.limite} ${cmd.limite === 1 ? "entrevista" : "entrevistas"}.\n\n   ${novo.codigo}\n`);
    console.log("Copie agora: o código não fica guardado e não aparece de novo. Se perder, cancele e crie outro.");
  }
  if (cmd.acao === "cancelar") {
    if (await convites.cancelar(cmd.id)) console.log(`Convite ${cmd.id} cancelado. Entrevistas em andamento terminam normalmente.`);
    else {
      console.error(`Não existe o convite ${cmd.id}.`);
      codigo = 1;
    }
  }
} catch (e) {
  // RangeError é nosso (nome ou número fora do limite). O resto é banco, e o erro dele pode trazer a senha.
  console.error(e instanceof RangeError ? `Não criei: ${e.message}.` : "Não deu para falar com o banco. Suba com: docker compose up -d (ou confira a DATABASE_URL no .env).");
  codigo = 1;
} finally {
  await pool.end().catch(() => {});
}
process.exit(codigo);
