// A API MONTADA (Fase 7, VC-21..VC-25): junta as camadas, de fora para dentro.
//
//   servidor.ts (HTTP de verdade)
//     → router            escolhe pelo endereço          (a recepcionista)
//       → controller      confere o formato, traduz erro  (o garçom)
//         → service       trava, passo, salva, avalia     (o chefe de cozinha)
//           → store       guarda e busca as sessões       (a despensa)
//           → loop/harness  as regras da entrevista       (a receita: ninguém muda)
//
// Quem usa a API só conhece `criarApi`: entra {metodo, caminho, corpo}, sai {status, corpo}.

import type { Pedido, Resposta } from "./models/http.ts";
import { criarServicoDeEntrevista } from "./services/entrevista.service.ts";
import type { DepsDoServico } from "./services/entrevista.service.ts";
import { criarControllerDeSessoes } from "./controllers/sessoes.controller.ts";
import { criarServicoDeConta } from "./services/conta.service.ts";
import { criarControllerDeContas } from "./controllers/contas.controller.ts";
import type { Contas } from "../store/contas.ts";
import { criarRouter } from "./router.ts";
import { eventoDeErro } from "../log/registro.ts";

export type { Pedido, Resposta } from "./models/http.ts";
export { LIMITE_RESPOSTA } from "./models/pedidos.ts";

export interface DepsDaApi extends DepsDoServico {
  contas: Contas; // obrigatório (VC-47)
  // Onde registrar erro interno (só no servidor; o candidato nunca vê). Padrão: com log ligado, um
  // evento de erro (só nome e código, VC-39); sem log, console.error.
  aoErro?: (e: unknown) => void;
  cookieSeguro?: boolean; // publicado com HTTPS (VC-60); padrão: não
}

export function criarApi(deps: DepsDaApi): (p: Pedido) => Promise<Resposta> {
  const servico = criarServicoDeEntrevista(deps);
  const registrar = deps.registrar;
  const aoErro = deps.aoErro ?? (registrar ? (e: unknown) => registrar(eventoDeErro("api", e)) : (e: unknown) => console.error(e));
  const contas = criarServicoDeConta({ contas: deps.contas, registrar, agora: deps.agora });
  return criarRouter(criarControllerDeSessoes(servico, contas), criarControllerDeContas(contas, deps.cookieSeguro ?? false), aoErro);
}
