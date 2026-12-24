// Etapa A (VC-47, VC-48, VC-56, VC-57): criar conta, entrar, sair e "quem é". Sem rede, menos no fim.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { criarApi } from "../src/api/app.ts";
import type { DepsDaApi, Resposta } from "../src/api/app.ts";
import { criarServidor } from "../src/api/servidor.ts";
import { criarRegistrador } from "../src/log/registro.ts";
import { storeNaMemoria, BancoIndisponivel } from "../src/store/sessoes.ts";
import { contasNaMemoria } from "../src/store/contas.ts";
import { guardarSenha } from "../src/conta/senha.ts";
import { DEFAULT_CONFIG } from "../src/harness/config.ts";
import { vaga, claudeBom, orcamentoLivre } from "./apoio.ts";

const ANA = { nome: "Ana", email: "ana@x.com", senha: "segredo-da-ana" };

function montar(extra: Partial<DepsDaApi> = {}) {
  const api = criarApi({
    store: storeNaMemoria(), vagas: new Map([["backend", vaga]]), call: claudeBom(), config: DEFAULT_CONFIG, model: "fake",
    contas: contasNaMemoria(), orcamento: orcamentoLivre, aoErro: () => {}, ...extra,
  } as DepsDaApi);
  return (metodo: string, caminho: string, corpo: unknown = "", cookie?: string) =>
    api({ metodo, caminho, corpo: typeof corpo === "string" ? corpo : JSON.stringify(corpo), ...(cookie === undefined ? {} : { cookie }) });
}
const par = (r: Resposta) => r.cookie!.split(";")[0]; // "ai_interview=<token>", o que o navegador devolve

test("VC-60: publicado, criar conta e entrar devolvem o cookie com Secure; sair também apaga com Secure", async () => {
  const pedir = montar({ cookieSeguro: true });
  const criou = await pedir("POST", "/contas", ANA);
  assert.match(criou.cookie!, /^ai_interview=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=604800$/);
  const entrou = await pedir("POST", "/entrar", { email: ANA.email, senha: ANA.senha });
  assert.match(entrou.cookie!, /; Secure; Max-Age=604800$/);
  const saiu = await pedir("POST", "/sair", "", par(entrou));
  assert.equal(saiu.cookie, "ai_interview=; Path=/; HttpOnly; SameSite=Strict; Secure; Max-Age=0");
});

test("VC-47/VC-56: criar conta já entra; sair encerra no servidor, mesmo que alguém tenha guardado o cookie", async () => {
  const pedir = montar();
  assert.equal((await pedir("GET", "/conta")).status, 401);
  const criou = await pedir("POST", "/contas", ANA);
  assert.deepEqual([criou.status, criou.corpo], [201, { nome: "Ana" }]);
  assert.match(criou.cookie!, /^ai_interview=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=604800$/);
  const quem = await pedir("GET", "/conta", "", par(criou));
  assert.deepEqual([quem.status, quem.corpo], [200, { nome: "Ana" }]);
  const saiu = await pedir("POST", "/sair", "", par(criou));
  assert.deepEqual([saiu.status, saiu.corpo, saiu.cookie], [200, {}, "ai_interview=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"]);
  assert.equal((await pedir("GET", "/conta", "", par(criou))).status, 401);
  assert.equal((await pedir("POST", "/sair")).status, 200, "sair sem estar dentro não é erro");
});

test("VC-48: entrar funciona com o e-mail em maiúsculas, e cada entrada tem o seu token", async () => {
  const pedir = montar();
  const a = await pedir("POST", "/contas", ANA);
  const b = await pedir("POST", "/entrar", { email: " ANA@X.com ", senha: ANA.senha });
  assert.deepEqual([b.status, b.corpo], [200, { nome: "Ana" }]);
  assert.notEqual(par(a), par(b));
  await pedir("POST", "/sair", "", par(b));
  assert.equal((await pedir("GET", "/conta", "", par(a))).status, 200, "sair em um aparelho não derruba o outro");
});

test("VC-48: o mesmo e-mail não cria outra conta nem troca a senha da primeira", async () => {
  const pedir = montar();
  await pedir("POST", "/contas", ANA);
  const r = await pedir("POST", "/contas", { nome: "Outra", email: "ANA@x.com", senha: "outra-senha" });
  assert.deepEqual([r.status, r.corpo, r.cookie], [409, { erro: "já existe uma conta com este e-mail" }, undefined]);
  assert.equal((await pedir("POST", "/entrar", { email: ANA.email, senha: "outra-senha" })).status, 401);
  assert.equal((await pedir("POST", "/entrar", { email: ANA.email, senha: ANA.senha })).status, 200);
});

test("VC-57: e-mail inexistente e senha errada: mesma resposta, e os dois fazem a conta pesada", async () => {
  const pedir = montar();
  await pedir("POST", "/contas", ANA);
  const medir = async (email: string) => {
    const t0 = performance.now();
    const r = await pedir("POST", "/entrar", { email, senha: "errada-errada" });
    return { r, ms: performance.now() - t0 };
  };
  await medir("aquece@x.com");
  const errada = await medir(ANA.email);
  const ninguem = await medir("ninguem@x.com");
  assert.deepEqual(ninguem.r, errada.r);
  assert.deepEqual([errada.r.status, errada.r.corpo], [401, { erro: "e-mail ou senha incorretos" }]);
  assert.ok(ninguem.ms > errada.ms / 4, `inexistente respondeu rápido demais: ${ninguem.ms} ms contra ${errada.ms} ms`);
});

test("VC-57: na 11ª tentativa → 429, mesmo com a senha certa; acertar antes zera a conta", async () => {
  const pedir = montar();
  await pedir("POST", "/contas", ANA);
  const errar = () => pedir("POST", "/entrar", { email: ANA.email, senha: "errada-errada" });
  for (let i = 0; i < 9; i++) assert.equal((await errar()).status, 401);
  assert.equal((await pedir("POST", "/entrar", { email: ANA.email, senha: ANA.senha })).status, 200);
  for (let i = 0; i < 10; i++) assert.equal((await errar()).status, 401);
  const r = await pedir("POST", "/entrar", { email: ANA.email, senha: ANA.senha });
  assert.deepEqual([r.status, r.corpo], [429, { erro: "muitas tentativas, espere 15 minutos" }]);
});

test("VC-48: pedido torto → 400 com frase curta, sem repetir a senha", async () => {
  const pedir = montar();
  const tortos: [string, unknown][] = [
    ["/contas", { ...ANA, admin: true }], ["/contas", { nome: "Ana", email: "ana@x.com" }], ["/contas", { ...ANA, senha: "curta" }],
    ["/contas", { ...ANA, email: "ana" }], ["/contas", { ...ANA, nome: " " }], ["/contas", "{x"], ["/contas", { ...ANA, senha: { a: 1 } }],
    ["/entrar", { email: ANA.email }], ["/entrar", { ...ANA }], ["/entrar", { email: ANA.email, senha: 5 }], ["/entrar", { email: ANA.email, senha: "SENHA-SECRETA".repeat(20) }],
  ];
  for (const [rota, corpo] of tortos) {
    const r = await pedir("POST", rota, corpo);
    assert.equal(r.status, 400, JSON.stringify(corpo));
    assert.deepEqual(Object.keys(r.corpo), ["erro"]);
    assert.ok(!JSON.stringify(r.corpo).includes("SENHA-SECRETA"));
  }
  for (const [m, rota] of [["GET", "/contas"], ["GET", "/entrar"], ["GET", "/sair"], ["POST", "/conta"]]) assert.equal((await pedir(m, rota)).status, 405, rota);
});

test("VC-56: cookie torto, de outro nome, repetido ou gigante → 401, nunca 500; no meio de outros, vale", async () => {
  const pedir = montar();
  const bom = par(await pedir("POST", "/contas", ANA));
  for (const c of ["", ";;;", "ai_interview", "ai_interview=", "ai_interview=%%%", `x${bom}`, bom.slice(0, -1), "a".repeat(9000), "ai_interview=__proto__"]) {
    assert.equal((await pedir("GET", "/conta", "", c)).status, 401, c.slice(0, 30));
  }
  assert.equal((await pedir("GET", "/conta", "", `tema=1; ${bom}; outro=2`)).status, 200);
});

test("VC-38: banco fora ao entrar, criar ou perguntar quem é → 503 com frase curta", async () => {
  const caiu = async () => { throw new BancoIndisponivel(new Error("senha=abc")); };
  const pedir = montar({ contas: { ...contasNaMemoria(), porEmail: caiu, contaDaEntrada: caiu } });
  for (const r of [await pedir("POST", "/contas", ANA), await pedir("POST", "/entrar", { email: ANA.email, senha: ANA.senha }), await pedir("GET", "/conta", "", `ai_interview=${"a".repeat(43)}`)]) {
    assert.deepEqual([r.status, r.corpo], [503, { erro: "serviço indisponível, tente de novo" }]);
  }
});

test("VC-48: muita gente entrando ao mesmo tempo → quem não cabe na fila recebe 503, sem derrubar nada", async () => {
  const pedir = montar();
  const r = await Promise.all(Array.from({ length: 30 }, (_, i) => pedir("POST", "/entrar", { email: `${i}@x.com`, senha: "errada-errada" })));
  assert.equal(r.filter((x) => x.status === 503).length, 8);
  assert.equal(r.filter((x) => x.status === 401).length, 22);
});

test("VC-56/VC-39: pelo servidor de verdade: o cookie vai e volta, e senha, e-mail e token não aparecem no log nem nas respostas", async () => {
  const linhas: string[] = [];
  const registrar = criarRegistrador((l) => void linhas.push(l));
  const api = criarApi({
    store: storeNaMemoria(), vagas: new Map([["backend", vaga]]), call: claudeBom(), config: DEFAULT_CONFIG, model: "fake",
    contas: contasNaMemoria(), orcamento: orcamentoLivre, registrar,
  } as DepsDaApi);
  const srv = criarServidor(api, { registrar });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  try {
    const corpos: string[] = [];
    const segredo = { nome: "Ana", email: "ana-secreta@x.com", senha: "SENHA-SECRETA" };
    const criou = await fetch(`${base}/contas`, { method: "POST", body: JSON.stringify(segredo) });
    const cookie = criou.headers.get("set-cookie")!;
    assert.match(cookie, /HttpOnly; SameSite=Strict/);
    corpos.push(await criou.text());
    const quem = await fetch(`${base}/conta`, { headers: { cookie: cookie.split(";")[0] } });
    assert.equal(quem.status, 200);
    corpos.push(await quem.text());
    corpos.push(await (await fetch(`${base}/contas`, { method: "POST", body: JSON.stringify(segredo) })).text());
    corpos.push(await (await fetch(`${base}/entrar`, { method: "POST", body: JSON.stringify({ email: segredo.email, senha: "SENHA-SECRETA-2" }) })).text());
    const token = cookie.match(/=([\w-]{43});/)![1];
    for (const s of ["SENHA-SECRETA", "ana-secreta", token]) assert.ok(![...linhas, ...corpos].join("\n").includes(s), s);
    assert.ok(linhas.length >= 4, "o log anotou os pedidos");
  } finally {
    await new Promise<void>((ok) => srv.close(() => ok()));
  }
});

test("VC-57: servidor cheio ou banco fora não conta como senha errada", async () => {
  let fora = false;
  const base = contasNaMemoria();
  const porEmail: typeof base.porEmail = async (e) => {
    if (fora) throw new BancoIndisponivel(new Error("x"));
    return base.porEmail(e);
  };
  const pedir = montar({ contas: { ...base, porEmail } });
  await pedir("POST", "/contas", ANA);
  const certa = { email: ANA.email, senha: ANA.senha };
  await pedir("POST", "/entrar", { email: "z@x.com", senha: "errada-errada" }); // deixa o hash de enfeite pronto
  const outros = Array.from({ length: 22 }, (_, i) => pedir("POST", "/entrar", { email: `${i}@x.com`, senha: "errada-errada" }));
  await new Promise((r) => setImmediate(r)); // os 22 já estão na fila
  const cheios = await Promise.all(Array.from({ length: 10 }, () => pedir("POST", "/entrar", certa)));
  assert.deepEqual(cheios.map((r) => r.status), Array(10).fill(503));
  await Promise.all(outros);
  fora = true;
  for (let i = 0; i < 10; i++) assert.equal((await pedir("POST", "/entrar", certa)).status, 503);
  fora = false;
  assert.equal((await pedir("POST", "/entrar", certa)).status, 200);
});

test("VC-49: a senha foi trocada enquanto a pessoa entrava com a antiga → 401, sem cookie", async () => {
  const base = contasNaMemoria();
  await base.criar("Ana", ANA.email, await guardarSenha("senha-nova-do-dono"));
  const antiga = await guardarSenha(ANA.senha);
  // A leitura aconteceu antes da troca; quando a entrada vai ser gravada, a conta já tem a senha nova.
  const porEmail: typeof base.porEmail = async (e) => ({ ...(await base.porEmail(e))!, senhaGuardada: antiga });
  const r = await montar({ contas: { ...base, porEmail } })("POST", "/entrar", { email: ANA.email, senha: ANA.senha });
  assert.deepEqual([r.status, r.cookie], [401, undefined]);
});
