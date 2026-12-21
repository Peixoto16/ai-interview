// O ORÇAMENTO (etapa A, VC-50/VC-51): o freio do dinheiro, em volta da chamada ao Claude.
//
// Funciona como o hotel que bloqueia um valor no cartão:
//   1. RESERVA: antes de chamar, soma no gasto do dia o PIOR preço possível. Não coube? Não chama.
//   2. ACERTO: depois da resposta, troca a reserva pelo preço real (o `uso` que a API informou).
// Somar só depois não bastaria: várias chamadas juntas veriam "ainda cabe" e passariam do limite.
//
// Dois limites: no TETO, nenhuma entrevista nova começa (`podeComecar`); em 2 vezes o teto, nem as que
// estão em andamento chamam o Claude: a chamada falha e vale o plano B que já existe no laço.

import { FalhaDaIA } from "../llm/types.ts";
import type { LlmCall, Uso } from "../llm/types.ts";
import type { Caixa } from "../store/gastos.ts";
import { custoMicro, reservaMicro, diaDe } from "./precos.ts";
import type { Preco } from "./precos.ts";
import { semRegistro, eventoDeErro } from "../log/registro.ts";
import type { Registrar } from "../log/registro.ts";

export class SemVerba extends Error {
  constructor() {
    super("teto de gasto do dia");
    this.name = "SemVerba";
  }
}

export interface Orcamento {
  podeComecar(): Promise<boolean>;
  contarEntrevista(): Promise<void>;
  embrulhar(call: LlmCall): LlmCall;
}

const FATOR_DO_CORTE = 2;

// A API respondeu com erro HTTP (ex.: 429, 500): ela recusou o pedido, então não houve resposta cobrada.
const recusadoPelaApi = (e: unknown) => e !== null && typeof e === "object" && typeof (e as { status?: unknown }).status === "number";

export function criarOrcamento(d: { caixa: Caixa; preco: Preco; tetoMicro: number; registrar?: Registrar; agora?: () => number }): Orcamento {
  const { caixa, preco, tetoMicro } = d;
  if (!Number.isSafeInteger(tetoMicro) || tetoMicro < 1) throw new Error("o teto de gasto tem que ser um valor positivo");
  const registrar = d.registrar ?? semRegistro;
  const agora = d.agora ?? Date.now;
  const hoje = () => diaDe(agora());

  // Troca a reserva pelo custo real. `uso` desconhecido: o custo é a própria reserva (na dúvida, conta a
  // mais). Falha aqui não derruba nada: a reserva continua contada e o log avisa.
  async function acertar(dia: string, reserva: number, uso: Uso | undefined, micro: number): Promise<void> {
    try {
      const hojeMicro = await caixa.acertar(dia, micro - reserva);
      registrar({ evento: "gasto", entrada: uso?.entrada ?? null, saida: uso?.saida ?? null, micro, hojeMicro });
    } catch (e) {
      registrar(eventoDeErro("gasto", e));
    }
  }

  return {
    podeComecar: async () => (await caixa.gastoDe(hoje())) < tetoMicro,
    contarEntrevista: () => caixa.contarEntrevista(hoje()),

    embrulhar: (call) => async (req) => {
      const dia = hoje(); // guardado: se virar a meia-noite, o acerto volta para o dia da reserva
      const reserva = reservaMicro(preco, req);
      if (!(await caixa.reservar(dia, reserva, tetoMicro * FATOR_DO_CORTE))) throw new SemVerba();
      if (req.signal?.aborted) {
        await acertar(dia, reserva, undefined, 0); // o prazo acabou antes de chamar: nada foi gasto
        throw new Error("desistiu antes de chamar");
      }
      const custo = (uso: Uso | undefined) => (uso ? custoMicro(preco, uso) : reserva);
      try {
        const r = await call(req);
        await acertar(dia, reserva, r.uso, custo(r.uso));
        return r;
      } catch (e) {
        const uso = e instanceof FalhaDaIA ? e.uso : undefined;
        await acertar(dia, reserva, uso, recusadoPelaApi(e) ? 0 : custo(uso));
        throw e;
      }
    },
  };
}
