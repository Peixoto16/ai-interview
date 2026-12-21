// API · entrevista: as 4 rotas da Fase 7, do jeito que a tela usa. Não interpreta a resposta
// (isso é do domínio); só monta o pedido certo. O número da sessão é conferido antes de ir no caminho.

import { ehIdDeSessao } from "../dominio/sessao.js";

/** @typedef {import("./cliente.js").Pedir} Pedir */

/** @param {string} id */
function conferirId(id) {
  if (!ehIdDeSessao(id)) throw new Error("número de sessão inválido");
  return id;
}

/** @param {Pedir} pedir */
export function criarApiDaEntrevista(pedir) {
  return {
    listarVagas: () => pedir("GET", "/vagas"),
    /** @param {string} vagaId */
    comecar: (vagaId) => pedir("POST", "/sessoes", { vagaId }),
    /** @param {string} sessionId @param {string} resposta */
    responder: async (sessionId, resposta) => pedir("POST", `/sessoes/${conferirId(sessionId)}/respostas`, { resposta }),
    /** @param {string} sessionId */
    ver: async (sessionId) => pedir("GET", `/sessoes/${conferirId(sessionId)}`),
  };
}
