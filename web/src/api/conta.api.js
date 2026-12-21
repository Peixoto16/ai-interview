// API · conta: as 4 rotas da conta (etapa A). A senha vai no corpo, nunca no caminho (VC-53).
// O crachá (cookie) não aparece aqui: o navegador guarda e manda sozinho, e o JavaScript nem consegue ler.

/** @typedef {import("./cliente.js").Pedir} Pedir */

/** @param {Pedir} pedir */
export function criarApiDaConta(pedir) {
  return {
    quemE: () => pedir("GET", "/conta"),
    /** @param {{ email: string, senha: string }} dados */
    entrar: (dados) => pedir("POST", "/entrar", dados),
    /** @param {{ nome: string, email: string, senha: string }} dados */
    criar: (dados) => pedir("POST", "/contas", dados),
    sair: () => pedir("POST", "/sair"),
  };
}
