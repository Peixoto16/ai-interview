// A PORTA DA RUA (Fase 7): o servidor HTTP de verdade, com o `node:http` que já vem no Node.
//
// Só traduz: pedido HTTP → {metodo, caminho, corpo} → API (app.ts) → resposta JSON.
// A única regra que mora aqui é o tamanho máximo do corpo (VC-23), contado em BYTES enquanto
// os pedaços chegam: passou do limite, responde 413 e fecha a conexão, sem nem chamar a API.
// Fase 8: também entrega a tela (`estaticos/tela.ts`), sem chamar a API.
// Etapa C (VC-61): criar conta e entrar têm limite por endereço, conferido antes de ler o corpo.

import { createServer } from "node:http";
import type { Server, ServerResponse } from "node:http";
import type { Pedido, Resposta } from "./app.ts";
import { CABECALHOS_DA_TELA } from "./estaticos/tela.ts";
import type { Arquivo } from "./estaticos/tela.ts";
import { eventoDeErro } from "../log/registro.ts";
import type { Registrar } from "../log/registro.ts";
import { criarLimite, chaveDoEndereco } from "./limite-por-endereco.ts";
import type { IncomingMessage } from "node:http";

const MUITAS_TENTATIVAS: Resposta = { status: 429, corpo: { erro: "muitas tentativas, espere alguns minutos" } };

// De onde vem o endereço da pessoa (VC-60). "socket": a conexão (no computador). "cloudflare": publicado, só o
// CF-Connecting-IP, que a Cloudflare reescreve; sem ele, um balde único (e o log avisa). Nunca X-Forwarded-For.
function enderecoDe(req: IncomingMessage, modo: "socket" | "cloudflare"): string | undefined {
  if (modo === "socket") return req.socket.remoteAddress ?? "sem-endereco";
  const cf = req.headers["cf-connecting-ip"];
  return typeof cf === "string" && cf !== "" ? cf.slice(0, 64) : undefined;
}

export const LIMITE_CORPO = 16_384; // 16 KB
const CORTE_DURO = 1_048_576; // 1 MB: depois do 413, quem insiste em mandar perde a conexão

function enviar(res: ServerResponse, r: Resposta): void {
  if (res.headersSent) return;
  res.writeHead(r.status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store", // resultado de entrevista não fica guardado em cache
    "x-content-type-options": "nosniff",
    ...(r.cookie === undefined ? {} : { "set-cookie": r.cookie }),
  });
  res.end(JSON.stringify(r.corpo));
}

export function criarServidor(
  api: (p: Pedido) => Promise<Resposta>,
  op: {
    limiteCorpo?: number;
    tela?: ReadonlyMap<string, Arquivo>;
    registrar?: Registrar;
    endereco?: "socket" | "cloudflare"; // VC-60; padrão: socket
    agora?: () => number; // relógio dos limites (testes)
  } = {},
): Server {
  const limite = op.limiteCorpo ?? LIMITE_CORPO;
  const modo = op.endereco ?? "socket";
  // VC-61: criar conta, 5 por hora; entrar, 20 a cada 15 min. Baldes separados: quem já tem conta não paga pelo cadastro.
  // Map: um caminho como "__proto__" não acha nada.
  const limites = new Map([
    ["/contas", criarLimite({ maximo: 5, janelaMs: 60 * 60_000, agora: op.agora })],
    ["/entrar", criarLimite({ maximo: 20, janelaMs: 15 * 60_000, agora: op.agora })],
  ]);
  return createServer((req, res) => {
    // A tela: só GET e só caminho que está na lista lida na partida (VC-27). O resto vai para a API.
    const arquivo = req.method === "GET" ? op.tela?.get((req.url ?? "").split("?")[0]) : undefined;
    if (arquivo) {
      res.writeHead(200, { ...CABECALHOS_DA_TELA, "content-type": arquivo.tipo });
      res.end(arquivo.conteudo);
      req.resume(); // descarta um eventual corpo, sem guardar
      return;
    }

    // VC-39: uma linha por pedido da API (os arquivos da tela não entram: seria barulho).
    const inicio = performance.now();
    const metodo = req.method ?? "";
    const caminho = (req.url ?? "").split("?")[0];
    const endereco = enderecoDe(req, modo);
    // VC-61: só criar conta e entrar têm limite (POST). O resto da API não conta.
    const freio = metodo === "POST" ? limites.get(caminho) : undefined;
    // "close" vem sempre, uma vez (terminou ou a pessoa cortou a conexão); "finish" não vem se ela cortou.
    res.once("close", () =>
      op.registrar?.({
        evento: "pedido", metodo, caminho, status: res.statusCode, ms: Math.round(performance.now() - inicio),
        ...(res.writableFinished ? {} : { abortado: true }),
        // Publicado sem CF-Connecting-IP numa rota com limite: o limite virou um balde só. Só nelas: a checagem de
        // saúde do Render chega por dentro, sem o cabeçalho, e o aviso não pode virar barulho.
        ...(freio && endereco === undefined ? { semEndereco: true } : {}),
      }),
    );

    // VC-56: o navegador diz de onde veio o pedido. Mudar algo (tudo que não é GET) a partir de outro site,
    // não. Quem não é navegador (PowerShell, testes) não manda o cabeçalho, e também não tem o cookie da pessoa.
    const origem = req.headers["sec-fetch-site"];
    if (metodo !== "GET" && origem !== undefined && origem !== "same-origin" && origem !== "none") {
      enviar(res, { status: 403, corpo: { erro: "pedido vindo de outro site" } });
      req.resume();
      return;
    }

    // VC-61: antes de ler o corpo. O endereço só serve de chave aqui; não vai para o log nem para a API.
    if (freio && !freio.tentar(endereco === undefined ? "sem-endereco" : chaveDoEndereco(endereco))) {
      enviar(res, MUITAS_TENTATIVAS);
      req.resume();
      return;
    }

    const pedacos: Buffer[] = [];
    let tamanho = 0;
    let estourou = false;

    req.on("data", (b: Buffer) => {
      tamanho += b.length;
      if (estourou) {
        // Já respondeu 413: o resto que ainda chega é jogado fora (sem guardar). Cortar na hora faria o
        // cliente perder a resposta (ECONNRESET); só corta à força se passar muito do limite.
        if (tamanho > CORTE_DURO) req.destroy();
        return;
      }
      if (tamanho > limite) {
        estourou = true;
        pedacos.length = 0; // não guarda nada
        enviar(res, { status: 413, corpo: { erro: "pedido grande demais" } });
        return;
      }
      pedacos.push(b);
    });

    req.on("end", async () => {
      if (estourou) return;
      try {
        const corpo = Buffer.concat(pedacos).toString("utf8");
        enviar(res, await api({ metodo: req.method ?? "", caminho: req.url ?? "", corpo, ...(req.headers.cookie === undefined ? {} : { cookie: req.headers.cookie }) }));
      } catch (e) {
        if (op.registrar) op.registrar(eventoDeErro("servidor", e));
        else console.error(e); // o detalhe fica só aqui no servidor
        enviar(res, { status: 500, corpo: { erro: "erro interno, tente de novo" } });
      }
    });

    req.on("error", () => req.destroy()); // conexão caiu no meio: só larga
  });
}
