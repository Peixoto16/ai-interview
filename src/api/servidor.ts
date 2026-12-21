// A PORTA DA RUA (Fase 7): o servidor HTTP de verdade, com o `node:http` que já vem no Node.
//
// Só traduz: pedido HTTP → {metodo, caminho, corpo} → API (app.ts) → resposta JSON.
// A única regra que mora aqui é o tamanho máximo do corpo (VC-23), contado em BYTES enquanto
// os pedaços chegam: passou do limite, responde 413 e fecha a conexão, sem nem chamar a API.
// Fase 8: também entrega a tela (`estaticos/tela.ts`), sem chamar a API.

import { createServer } from "node:http";
import type { Server, ServerResponse } from "node:http";
import type { Pedido, Resposta } from "./app.ts";
import { CABECALHOS_DA_TELA } from "./estaticos/tela.ts";
import type { Arquivo } from "./estaticos/tela.ts";
import { eventoDeErro } from "../log/registro.ts";
import type { Registrar } from "../log/registro.ts";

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
  op: { limiteCorpo?: number; tela?: ReadonlyMap<string, Arquivo>; registrar?: Registrar } = {},
): Server {
  const limite = op.limiteCorpo ?? LIMITE_CORPO;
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
    // "close" vem sempre, uma vez (terminou ou a pessoa cortou a conexão); "finish" não vem se ela cortou.
    res.once("close", () =>
      op.registrar?.({
        evento: "pedido", metodo, caminho, status: res.statusCode, ms: Math.round(performance.now() - inicio),
        ...(res.writableFinished ? {} : { abortado: true }),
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
