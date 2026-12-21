// `npm run contas` (etapa A, VC-49): o dono vê as contas, cria senha nova e apaga. Precisa da DATABASE_URL.
//   npm.cmd run contas                              → a lista
//   npm.cmd run contas -- nova-senha ana@x.com      → uma senha sorteada (aparece UMA vez); quem estava dentro sai
//   npm.cmd run contas -- apagar ana@x.com          → apaga a conta E as entrevistas dela (não tem volta)

import { randomBytes } from "node:crypto";
import { criarPool, prepararBanco } from "../store/postgres.ts";
import { contasPostgres } from "../store/contas.ts";
import { guardarSenha } from "../conta/senha.ts";
import { interpretarContas } from "./ajustes.ts";
import { descreverContas } from "./descrever-controle.ts";

const AJUDA = `Como usar:
  npm.cmd run contas                            lista as contas
  npm.cmd run contas -- nova-senha ana@x.com    cria uma senha nova para a pessoa
  npm.cmd run contas -- apagar ana@x.com        apaga a conta e as entrevistas dela (não tem volta)`;

const cmd = interpretarContas(process.argv.slice(2));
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
function naoExiste(email: string) {
  console.error(`Não existe conta com o e-mail ${email}.`);
  codigo = 1;
}
try {
  await prepararBanco(pool);
  const contas = contasPostgres(pool);
  if (cmd.acao === "listar") console.log(descreverContas(await contas.listar()).join("\n"));
  if (cmd.acao === "nova-senha") {
    const senha = randomBytes(12).toString("base64url"); // 16 caracteres
    if (await contas.trocarSenha(cmd.email, await guardarSenha(senha))) {
      console.log(`Senha nova de ${cmd.email}:\n\n   ${senha}\n\nCopie agora: ela não aparece de novo. Quem estava dentro dessa conta saiu.`);
    } else naoExiste(cmd.email);
  }
  if (cmd.acao === "apagar") {
    if (await contas.apagar(cmd.email)) console.log(`Conta ${cmd.email} apagada, com as entrevistas dela.`);
    else naoExiste(cmd.email);
  }
} catch {
  // não mostra o erro do banco: ele pode trazer o endereço com a senha
  console.error("Não deu para falar com o banco. Suba com: docker compose up -d (ou confira a DATABASE_URL no .env).");
  codigo = 1;
} finally {
  await pool.end().catch(() => {});
}
process.exit(codigo);
