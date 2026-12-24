// VC-21/VC-23 (Fase 7): a casca HTTP de verdade (porta aleatória, no próprio computador).
// A API aqui é falsa: o que se testa é o caminho pedido → API → resposta, e o limite de tamanho.
import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { criarServidor } from "../src/api/servidor.ts";
import type { Pedido, Resposta } from "../src/api/app.ts";

async function subir(api: (p: Pedido) => Promise<Resposta>, limiteCorpo?: number) {
  const srv = criarServidor(api, { limiteCorpo });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const porta = (srv.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${porta}`, porta, fechar: () => new Promise<void>((r) => srv.close(() => r())) };
}

test("VC-21: o pedido chega intacto na API e a resposta volta como JSON", async () => {
  const recebidos: Pedido[] = [];
  const s = await subir(async (p) => {
    recebidos.push(p);
    return { status: 201, corpo: { ok: "sim" } };
  });
  try {
    const r = await fetch(`${s.url}/sessoes?x=1`, { method: "POST", body: '{"vagaId":"backend"}' });
    assert.equal(r.status, 201);
    assert.match(r.headers.get("content-type") ?? "", /application\/json/);
    assert.deepEqual(await r.json(), { ok: "sim" });
    assert.deepEqual(recebidos, [{ metodo: "POST", caminho: "/sessoes?x=1", corpo: '{"vagaId":"backend"}' }]);
  } finally {
    await s.fechar();
  }
});

test("VC-23: erro dentro da API vira 500 com frase curta, sem stack", async () => {
  const s = await subir(async () => {
    throw new Error("detalhe interno em /src/x.ts:10");
  });
  try {
    const r = await fetch(`${s.url}/qualquer`);
    assert.equal(r.status, 500);
    const corpo = (await r.json()) as Record<string, unknown>;
    assert.deepEqual(Object.keys(corpo), ["erro"]);
    assert.doesNotMatch(JSON.stringify(corpo), /detalhe interno|\.ts/);
  } finally {
    await s.fechar();
  }
});

test("VC-23: corpo acima do limite (em vários pedaços) → 413, e a API nem é chamada", async () => {
  let chamou = false;
  const s = await subir(async () => {
    chamou = true;
    return { status: 200, corpo: {} };
  }, 1000);
  try {
    const status = await new Promise<number>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port: s.porta, method: "POST", path: "/sessoes" }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on("error", reject);
      let n = 0;
      const mandar = () => {
        if (n++ < 5) req.write("x".repeat(400), () => setImmediate(mandar));
        else req.end();
      };
      mandar();
    });
    assert.equal(status, 413);
    assert.equal(chamou, false);
  } finally {
    await s.fechar();
  }
});

test("VC-23: corpo dentro do limite contado em BYTES (acentos contam 2)", async () => {
  const s = await subir(async (p) => ({ status: 200, corpo: { tamanho: p.corpo.length } }), 10);
  try {
    assert.equal((await fetch(s.url, { method: "POST", body: "ééééé" })).status, 200); // 10 bytes
    assert.equal((await fetch(s.url, { method: "POST", body: "éééééé" })).status, 413); // 12 bytes
  } finally {
    await s.fechar();
  }
});

test("VC-56: POST que o navegador marcou como vindo de outro site → 403, e a API nem é chamada", async () => {
  let chamadas = 0;
  const s = await subir(async () => (chamadas++, { status: 200, corpo: {} }));
  try {
    const mandar = (method: string, h: Record<string, string>) => fetch(s.url, { method, headers: h });
    for (const v of ["cross-site", "same-site"]) assert.equal((await mandar("POST", { "sec-fetch-site": v })).status, 403, v);
    assert.equal(chamadas, 0);
    for (const v of ["same-origin", "none"]) assert.equal((await mandar("POST", { "sec-fetch-site": v })).status, 200, v);
    assert.equal((await mandar("POST", {})).status, 200, "sem o cabeçalho (ex.: PowerShell) passa");
    assert.equal((await mandar("GET", { "sec-fetch-site": "cross-site" })).status, 200, "abrir um link de fora pode");
  } finally {
    await s.fechar();
  }
});

test("VC-56: o cookie do pedido chega na API, e o da resposta sai como Set-Cookie", async () => {
  let recebido: Pedido | undefined;
  const s = await subir(async (p) => ((recebido = p), { status: 200, corpo: { a: 1 }, cookie: "x=1; HttpOnly" }));
  try {
    const r = await fetch(s.url, { headers: { cookie: "x=0" } });
    assert.equal(recebido?.cookie, "x=0");
    assert.equal(r.headers.get("set-cookie"), "x=1; HttpOnly");
    assert.deepEqual(await r.json(), { a: 1 }, "o cookie não vai no corpo");
  } finally {
    await s.fechar();
  }
});

// ---- Etapa C (VC-61): limite por endereço na porta da rua ----
type OpServidor = NonNullable<Parameters<typeof criarServidor>[1]>;
async function subirCom(op: OpServidor) {
  let chamadas = 0;
  const linhas: Record<string, unknown>[] = [];
  const srv = criarServidor(async () => {
    chamadas++;
    return { status: 200, corpo: {} };
  }, { registrar: (l) => void linhas.push(l), ...op });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const post = async (caminho: string, headers: Record<string, string> = {}) => {
    const r = await fetch(`${url}${caminho}`, { method: "POST", headers, body: "{}" });
    return { status: r.status, corpo: await r.json() };
  };
  return { url, post, chamadas: () => chamadas, linhas, fechar: () => new Promise<void>((r) => srv.close(() => r())) };
}
const MUITAS = { status: 429, corpo: { erro: "muitas tentativas, espere alguns minutos" } };

test("VC-61: 5 contas por hora por endereço; a 6ª é 429 sem chamar a API; depois de 1 h, passa de novo", async () => {
  let agora = 0;
  const s = await subirCom({ agora: () => agora });
  try {
    for (let i = 0; i < 5; i++) assert.equal((await s.post("/contas")).status, 200, `conta ${i + 1}`);
    assert.deepEqual(await s.post("/contas"), MUITAS);
    assert.equal(s.chamadas(), 5, "o 429 não chega na API");
    agora = 60 * 60_000;
    assert.equal((await s.post("/contas")).status, 200);
  } finally {
    await s.fechar();
  }
});

test("VC-61: entrar, 20 em 15 min; a 21ª é 429; criar contas não gasta a vez de entrar (baldes separados)", async () => {
  let agora = 0;
  const s = await subirCom({ agora: () => agora });
  try {
    for (let i = 0; i < 5; i++) await s.post("/contas");
    assert.deepEqual(await s.post("/contas"), MUITAS);
    for (let i = 0; i < 20; i++) assert.equal((await s.post("/entrar")).status, 200, `entrada ${i + 1}`);
    assert.deepEqual(await s.post("/entrar"), MUITAS);
    assert.equal((await s.post("/sessoes")).status, 200, "o resto da API não tem esse limite");
    agora = 15 * 60_000;
    assert.equal((await s.post("/entrar")).status, 200);
  } finally {
    await s.fechar();
  }
});

test("VC-61: publicado, vale o CF-Connecting-IP: X-Forwarded-For trocado a cada pedido não escapa, e outro endereço não é afetado", async () => {
  const s = await subirCom({ endereco: "cloudflare" });
  try {
    for (let i = 0; i < 5; i++) await s.post("/contas", { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": `10.0.0.${i}` });
    assert.deepEqual(await s.post("/contas", { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "10.0.0.99" }), MUITAS);
    assert.equal((await s.post("/contas", { "cf-connecting-ip": "198.51.100.1" })).status, 200);
    assert.doesNotMatch(JSON.stringify(s.linhas), /203\.0\.113|198\.51\.100|10\.0\.0/, "o endereço não vai para o log");
    assert.ok(s.linhas.every((l) => !("semEndereco" in l)), "com o cabeçalho, nada de aviso");
  } finally {
    await s.fechar();
  }
});

test("VC-61: publicado, sem CF-Connecting-IP todos caem num balde só, e o log avisa (semEndereco)", async () => {
  const s = await subirCom({ endereco: "cloudflare" });
  try {
    for (let i = 0; i < 5; i++) await s.post("/contas", { "x-forwarded-for": `10.0.0.${i}` });
    assert.deepEqual(await s.post("/contas", { "x-forwarded-for": "10.0.0.50" }), MUITAS);
    assert.ok(s.linhas.length >= 6 && s.linhas.every((l) => l.semEndereco === true));
  } finally {
    await s.fechar();
  }
});

test("VC-61: no computador (sem PUBLICADO), vale o endereço da conexão: cabeçalhos inventados não escapam", async () => {
  const s = await subirCom({});
  try {
    for (let i = 0; i < 5; i++) await s.post("/contas", { "cf-connecting-ip": `203.0.113.${i}`, "x-forwarded-for": `10.0.0.${i}` });
    assert.deepEqual(await s.post("/contas", { "cf-connecting-ip": "203.0.113.200" }), MUITAS);
    assert.ok(s.linhas.every((l) => !("semEndereco" in l)));
  } finally {
    await s.fechar();
  }
});

test("VC-61: o 429 sai antes de ler o corpo: um corpo enorme recebe 429, não 413, e a API não é chamada", async () => {
  const s = await subirCom({});
  try {
    for (let i = 0; i < 20; i++) await s.post("/entrar");
    const antes = s.chamadas();
    const r = await fetch(`${s.url}/entrar`, { method: "POST", body: "x".repeat(100_000) });
    assert.deepEqual([r.status, await r.json()], [MUITAS.status, MUITAS.corpo]);
    assert.equal(s.chamadas(), antes);
  } finally {
    await s.fechar();
  }
});

test("VC-61: caminhos hostis (/constructor, /__proto__, /toString) seguem para a API, sem derrubar o servidor", async () => {
  const s = await subirCom({});
  try {
    for (const c of ["/constructor", "/__proto__", "/toString", "/hasOwnProperty"]) assert.equal((await s.post(c)).status, 200, c);
    assert.equal(s.chamadas(), 4);
  } finally {
    await s.fechar();
  }
});

test("Revisão (I2): publicado, o aviso semEndereco só sai no cadastro e na entrada (a checagem de saúde do Render chega sem o cabeçalho)", async () => {
  const s = await subirCom({ endereco: "cloudflare" });
  try {
    await fetch(`${s.url}/vagas`);
    await s.post("/sessoes");
    await s.post("/entrar");
    const [vagas, sessoes, entrar] = s.linhas;
    assert.deepEqual([vagas.caminho, "semEndereco" in vagas], ["/vagas", false]);
    assert.deepEqual([sessoes.caminho, "semEndereco" in sessoes], ["/sessoes", false]);
    assert.deepEqual([entrar.caminho, entrar.semEndereco], ["/entrar", true]);
  } finally {
    await s.fechar();
  }
});

test("Revisão (I3): publicado, IPv6 da mesma casa (o mesmo /64) cai no mesmo balde, mesmo trocando o fim do endereço", async () => {
  const s = await subirCom({ endereco: "cloudflare" });
  try {
    for (let i = 1; i <= 5; i++) await s.post("/contas", { "cf-connecting-ip": `2001:db8:1:2::${i.toString(16)}` });
    assert.deepEqual(await s.post("/contas", { "cf-connecting-ip": "2001:0DB8:0001:0002:aaaa:bbbb:cccc:dddd" }), MUITAS);
    assert.equal((await s.post("/contas", { "cf-connecting-ip": "2001:db8:1:3::1" })).status, 200, "outra casa (outro /64)");
  } finally {
    await s.fechar();
  }
});
