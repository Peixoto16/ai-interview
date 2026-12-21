// VC-38: o banco caiu → erro com nome (503 no controller); o detalhe fica no `cause`, nunca vai ao candidato.
// VC-39: antes, uma linha de erro no log (só nome e código), para o dono saber que foi o banco.
// Usado pelos dois services (entrevista e conta).

import { BancoIndisponivel } from "../../store/sessoes.ts";
import { ServicoIndisponivel } from "../models/erros.ts";
import { eventoDeErro } from "../../log/registro.ts";
import type { Registrar } from "../../log/registro.ts";

export function protegerDoBanco(registrar: Registrar) {
  return async function semBancoCaido<T>(fazer: () => Promise<T>): Promise<T> {
    try {
      return await fazer();
    } catch (e) {
      if (!(e instanceof BancoIndisponivel)) throw e;
      registrar(eventoDeErro("banco", e));
      throw new ServicoIndisponivel();
    }
  };
}
