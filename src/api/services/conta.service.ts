// SERVICE DA CONTA (etapa A, VC-47/48/56/57): criar conta, entrar, sair e dizer quem é o dono de um token.
// Como o service da entrevista, ele não conhece HTTP nem cookie: recebe e devolve o token como texto,
// e lança erros com nome. O que chega aqui já passou pela conferência de formato (models/pedidos.ts).

import type { Conta, Contas } from "../../store/contas.ts";
import { guardarSenha, senhaConfere, FilaCheia } from "../../conta/senha.ts";
import { gerarToken, impressaoDoToken, ENTRADA_MS } from "../../conta/token.ts";
import { criarTentativas } from "../../conta/tentativas.ts";
import { EmailJaUsado, EmailOuSenhaErrados, MuitasTentativas, PrecisaEntrar, ServidorCheio } from "../models/erros.ts";
import { protegerDoBanco } from "./banco.ts";
import { semRegistro } from "../../log/registro.ts";
import type { Registrar } from "../../log/registro.ts";

export interface Entrou {
  conta: Conta;
  token: string;
}

export interface ServicoDeConta {
  criar(nome: string, email: string, senha: string): Promise<Entrou>;
  entrar(email: string, senha: string): Promise<Entrou>;
  sair(token: string | undefined): Promise<void>;
  quemE(token: string | undefined): Promise<Conta>; // sem entrada válida: PrecisaEntrar
}

export function criarServicoDeConta(deps: { contas: Contas; registrar?: Registrar; agora?: () => number }): ServicoDeConta {
  const { contas } = deps;
  if (!contas) throw new Error("faltam as contas");
  const agora = deps.agora ?? Date.now;
  const tentativas = criarTentativas({ agora });
  const semBancoCaido = protegerDoBanco(deps.registrar ?? semRegistro);

  // A fila da senha encheu: para quem chama é só "servidor cheio".
  async function semFilaCheia<T>(fazer: () => Promise<T>): Promise<T> {
    try {
      return await fazer();
    } catch (e) {
      throw e instanceof FilaCheia ? new ServidorCheio() : e;
    }
  }

  // Conferir a senha demora. Se o dono trocou a senha nesse meio-tempo, a entrada não é gravada (VC-49).
  async function abrir({ id, nome, email }: Conta, senhaConferida: string): Promise<Entrou> {
    const token = gerarToken();
    if (!(await contas.abrirEntrada(id, impressaoDoToken(token), agora() + ENTRADA_MS, senhaConferida))) throw new EmailOuSenhaErrados();
    return { conta: { id, nome, email }, token };
  }

  // Quando o e-mail não existe, a senha é conferida contra este hash de enfeite. Sem isso, a resposta viria
  // muito mais rápido, e o tempo contaria a quem está testando quais e-mails têm conta (VC-57).
  let enfeite: Promise<string> | undefined;
  async function hashDeEnfeite(): Promise<string> {
    enfeite ??= guardarSenha(gerarToken());
    try {
      return await enfeite;
    } catch (e) {
      enfeite = undefined; // a fila estava cheia: tenta de novo no próximo
      throw e;
    }
  }

  return {
    criar: (nome, email, senha) =>
      semBancoCaido(() =>
        semFilaCheia(async () => {
          if (await contas.porEmail(email)) throw new EmailJaUsado(); // evita a conta pesada à toa
          const guardada = await guardarSenha(senha);
          const conta = await contas.criar(nome, email, guardada);
          if (!conta) throw new EmailJaUsado(); // dois cadastros juntos: o banco decide quem ficou
          return abrir(conta, guardada);
        }),
      ),

    entrar: (email, senha) =>
      semBancoCaido(() =>
        semFilaCheia(async () => {
          if (!tentativas.tentar(email)) throw new MuitasTentativas();
          let conta, certa;
          try {
            conta = await contas.porEmail(email);
            certa = await senhaConfere(senha, conta ? conta.senhaGuardada : await hashDeEnfeite());
          } catch (e) {
            tentativas.devolver(email); // fila cheia ou banco fora: a senha não foi conferida
            throw e;
          }
          if (!conta || !certa) throw new EmailOuSenhaErrados();
          tentativas.acertou(email);
          return abrir(conta, conta.senhaGuardada);
        }),
      ),

    sair: (token) =>
      semBancoCaido(async () => {
        if (token !== undefined) await contas.fecharEntrada(impressaoDoToken(token));
      }),

    quemE: (token) =>
      semBancoCaido(async () => {
        const conta = token === undefined ? undefined : await contas.contaDaEntrada(impressaoDoToken(token));
        if (!conta) throw new PrecisaEntrar();
        return conta;
      }),
  };
}
