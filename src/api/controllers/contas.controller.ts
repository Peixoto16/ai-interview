// CONTROLLER DA CONTA (etapa A): o corpo do pedido e o cookie de um lado, o service do outro.
// Só esta pasta sabe o que é um cookie. Nas respostas sai só o nome: nem e-mail, nem número da conta.

import type { Resposta } from "../models/http.ts";
import { lerCriarConta, lerEntrar } from "../models/pedidos.ts";
import type { ServicoDeConta } from "../services/conta.service.ts";
import { lerToken, escreverCookie, apagarCookie } from "./cookie.ts";
import { erro, traduzir } from "./respostas.ts";

export interface ControllerDeContas {
  criar(corpo: string): Promise<Resposta>;
  entrar(corpo: string): Promise<Resposta>;
  sair(cookie?: string): Promise<Resposta>;
  quemE(cookie?: string): Promise<Resposta>;
}

// `cookieSeguro`: publicado com HTTPS (VC-60).
export function criarControllerDeContas(servico: ServicoDeConta, cookieSeguro: boolean): ControllerDeContas {
  return {
    criar: (corpo) =>
      traduzir(async () => {
        const c = lerCriarConta(corpo);
        if (!c.ok) return erro(400, c.erro);
        const { conta, token } = await servico.criar(c.dado.nome, c.dado.email, c.dado.senha);
        return { status: 201, corpo: { nome: conta.nome }, cookie: escreverCookie(token, cookieSeguro) };
      }),
    entrar: (corpo) =>
      traduzir(async () => {
        const c = lerEntrar(corpo);
        if (!c.ok) return erro(400, c.erro);
        const { conta, token } = await servico.entrar(c.dado.email, c.dado.senha);
        return { status: 200, corpo: { nome: conta.nome }, cookie: escreverCookie(token, cookieSeguro) };
      }),
    sair: (cookie) =>
      traduzir(async () => {
        await servico.sair(lerToken(cookie));
        return { status: 200, corpo: {}, cookie: apagarCookie(cookieSeguro) };
      }),
    quemE: (cookie) => traduzir(async () => ({ status: 200, corpo: { nome: (await servico.quemE(lerToken(cookie))).nome } })),
  };
}
