// VC-28/VC-30 (Fase 8): o único lugar da tela que fala com o servidor.
// Só caminho relativo; resposta não-JSON vira corpo null; rede caída ou prazo estourado vira status 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { criarCliente, PRAZO_MS } from "../../../web/src/api/cliente.js";

type Chamada = { url: string; init: RequestInit };

function fetchFalso(resposta: () => Promise<Response>) {
  const chamadas: Chamada[] = [];
  const f = async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    return resposta();
  };
  return { f, chamadas };
}

test("VC-28: caminho absoluto ou de outro site é recusado (nem chama o fetch)", async () => {
  const { f, chamadas } = fetchFalso(async () => new Response("{}"));
  const pedir = criarCliente(f);
  for (const ruim of ["https://api.anthropic.com/v1", "//outro.site/x", "vagas", ""]) {
    await assert.rejects(() => pedir("GET", ruim), Error, ruim);
  }
  assert.equal(chamadas.length, 0);
});

test("VC-30: o corpo vai como JSON, com o cabeçalho certo, e a resposta volta lida", async () => {
  const { f, chamadas } = fetchFalso(async () => new Response('{"pergunta":"E depois?"}', { status: 200 }));
  const r = await criarCliente(f)("POST", "/sessoes/x/respostas", { resposta: "oi" });
  assert.deepEqual(r, { status: 200, corpo: { pergunta: "E depois?" } });
  assert.equal(chamadas[0].url, "/sessoes/x/respostas");
  assert.equal(chamadas[0].init.method, "POST");
  assert.equal(chamadas[0].init.body, '{"resposta":"oi"}');
  assert.equal((chamadas[0].init.headers as Record<string, string>)["content-type"], "application/json");
});

test("VC-30: GET vai sem corpo", async () => {
  const { f, chamadas } = fetchFalso(async () => new Response('{"vagas":[]}'));
  await criarCliente(f)("GET", "/vagas");
  assert.equal(chamadas[0].init.body, undefined);
});

test("VC-30: resposta que não é JSON vira corpo null (com o status de verdade)", async () => {
  const { f } = fetchFalso(async () => new Response("<html>erro</html>", { status: 502 }));
  assert.deepEqual(await criarCliente(f)("GET", "/vagas"), { status: 502, corpo: null });
});

test("VC-30: fetch que lança (rede caiu) vira status 0", async () => {
  const pedir = criarCliente(async () => {
    throw new TypeError("Failed to fetch");
  });
  assert.deepEqual(await pedir("GET", "/vagas"), { status: 0, corpo: null });
});

test("VC-30: passou do prazo vira status 0 (o pedido é cancelado)", async () => {
  let cancelado = false;
  const nuncaResponde = (_url: string, init: RequestInit) =>
    new Promise<Response>((_ok, falha) => {
      init.signal?.addEventListener("abort", () => {
        cancelado = true;
        falha(new DOMException("prazo", "TimeoutError"));
      });
    });
  assert.deepEqual(await criarCliente(nuncaResponde, 20)("GET", "/vagas"), { status: 0, corpo: null });
  assert.equal(cancelado, true);
  assert.equal(PRAZO_MS, 120_000); // o fim: avaliador (60 s) + orientador (25 s) + a última pergunta
});

test("VC-30: funciona com o fetch de verdade contra um servidor local", async () => {
  const srv = createServer((req, res) => {
    let corpo = "";
    req.on("data", (d) => (corpo += d));
    req.on("end", () => {
      res.writeHead(201, { "content-type": "application/json" });
      res.end(JSON.stringify({ recebi: JSON.parse(corpo), metodo: req.method, caminho: req.url }));
    });
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    // No navegador o caminho relativo vai para o próprio site; aqui o teste põe a base na frente.
    const pedir = criarCliente((url: string, init: RequestInit) => fetch(base + url, init));
    const r = await pedir("POST", "/sessoes", { vagaId: "backend" });
    assert.deepEqual(r, { status: 201, corpo: { recebi: { vagaId: "backend" }, metodo: "POST", caminho: "/sessoes" } });
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
  }
});
