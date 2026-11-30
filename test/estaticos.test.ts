// VC-27 (Fase 8): o servidor entrega a tela a partir dos arquivos de web/ lidos NA PARTIDA.
// O caminho pedido só é procurado nessa lista: "/../package.json" nunca vira leitura de disco.
import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { criarServidor } from "../src/api/servidor.ts";
import { carregarTela, CABECALHOS_DA_TELA } from "../src/api/estaticos/tela.ts";
import type { Pedido, Resposta } from "../src/api/app.ts";

const CSP = "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

// Uma pasta "web" de mentira, com arquivos que devem e que NÃO devem ser entregues.
function pastaDaTela(semIndex = false): string {
  const dir = mkdtempSync(join(tmpdir(), "web-"));
  mkdirSync(join(dir, "js", "dominio"), { recursive: true });
  mkdirSync(join(dir, "estilos"));
  if (!semIndex) writeFileSync(join(dir, "index.html"), "<!doctype html><title>t</title>");
  writeFileSync(join(dir, "js", "main.js"), "export const main = 1;");
  writeFileSync(join(dir, "js", "dominio", "tema.js"), "export const tema = 1;");
  writeFileSync(join(dir, "estilos", "base.css"), "body{}");
  writeFileSync(join(dir, ".oculto.js"), "segredo");
  writeFileSync(join(dir, "leia.md"), "# nota");
  return dir;
}

async function subir() {
  const pedidos: Pedido[] = [];
  const api = async (p: Pedido): Promise<Resposta> => {
    pedidos.push(p);
    return { status: 404, corpo: { erro: "rota não encontrada" } };
  };
  const pasta = pastaDaTela();
  const srv = criarServidor(api, { tela: carregarTela(pasta) });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const porta = (srv.address() as AddressInfo).port;
  return {
    porta,
    pedidos,
    fechar: async () => {
      await new Promise<void>((r) => srv.close(() => r()));
      rmSync(pasta, { recursive: true, force: true });
    },
  };
}

// Pedido "cru": o caminho vai EXATAMENTE como escrito (o fetch normalizaria "/../x" para "/x").
function cru(porta: number, metodo: string, caminho: string): Promise<{ status: number; headers: Record<string, unknown>; corpo: string }> {
  return new Promise((ok, falha) => {
    const req = request({ host: "127.0.0.1", port: porta, method: metodo, path: caminho }, (res) => {
      let corpo = "";
      res.setEncoding("utf8");
      res.on("data", (d) => (corpo += d));
      res.on("end", () => ok({ status: res.statusCode ?? 0, headers: res.headers, corpo }));
    });
    req.on("error", falha);
    req.end();
  });
}

test("VC-27: GET / devolve o index com CSP, nosniff, no-referrer e no-store", async () => {
  const s = await subir();
  try {
    const r = await cru(s.porta, "GET", "/");
    assert.equal(r.status, 200);
    assert.match(String(r.headers["content-type"]), /^text\/html/);
    assert.equal(r.headers["content-security-policy"], CSP);
    assert.equal(r.headers["x-content-type-options"], "nosniff");
    assert.equal(r.headers["referrer-policy"], "no-referrer");
    assert.equal(r.headers["cache-control"], "no-store");
    assert.match(r.corpo, /<!doctype html>/);
    assert.equal(s.pedidos.length, 0, "a API nem é chamada");
  } finally {
    await s.fechar();
  }
});

test("VC-27: js e css de subpastas saem com o tipo certo", async () => {
  const s = await subir();
  try {
    for (const [caminho, tipo] of [
      ["/js/main.js", /^text\/javascript/],
      ["/js/dominio/tema.js", /^text\/javascript/],
      ["/estilos/base.css", /^text\/css/],
    ] as const) {
      const r = await cru(s.porta, "GET", caminho);
      assert.equal(r.status, 200, caminho);
      assert.match(String(r.headers["content-type"]), tipo, caminho);
      assert.equal(r.headers["content-security-policy"], CSP, caminho);
    }
  } finally {
    await s.fechar();
  }
});

test("VC-27: GET /?x=1 serve o index (a query é ignorada)", async () => {
  const s = await subir();
  try {
    const r = await cru(s.porta, "GET", "/?x=1");
    assert.equal(r.status, 200);
    assert.match(String(r.headers["content-type"]), /^text\/html/);
  } finally {
    await s.fechar();
  }
});

test("VC-27: caminho fora da lista nunca lê disco (vai para a API, que dá 404)", async () => {
  const s = await subir();
  const caminhos = [
    "/../package.json",
    "/%2e%2e/package.json",
    "/index.html",
    "/.oculto.js",
    "/leia.md",
    "/js/../js/main.js",
    "/js/main.js/",
    "//js/main.js",
    "/JS/MAIN.JS",
  ];
  try {
    for (const caminho of caminhos) {
      const r = await cru(s.porta, "GET", caminho);
      assert.equal(r.status, 404, caminho);
      assert.ok(!r.corpo.includes("segredo") && !r.corpo.includes('"name"'), caminho);
      assert.equal(r.headers["content-security-policy"], undefined, caminho);
    }
    assert.equal(s.pedidos.length, caminhos.length, "todos chegaram na API");
  } finally {
    await s.fechar();
  }
});

test("VC-27: POST /js/main.js não é servido como arquivo (vai para a API)", async () => {
  const s = await subir();
  try {
    const r = await cru(s.porta, "POST", "/js/main.js");
    assert.equal(r.status, 404);
    assert.equal(s.pedidos.length, 1);
  } finally {
    await s.fechar();
  }
});

test("VC-27: carregarTela sem index.html lança erro citando o nome", () => {
  const pasta = pastaDaTela(true);
  try {
    assert.throws(() => carregarTela(pasta), /index\.html/);
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
});

test("VC-27: os cabeçalhos da tela são exatamente os combinados", () => {
  assert.deepEqual({ ...CABECALHOS_DA_TELA }, {
    "content-security-policy": CSP,
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  });
});
