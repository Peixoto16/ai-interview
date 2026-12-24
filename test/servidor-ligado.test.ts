// Etapa A (VC-51, VC-52): o servidor DE VERDADE (`npm run servidor`) liga o freio do dinheiro e a fila.
// As peças têm os seus testes; este confere que elas foram ligadas. Claude de mentira, neste computador.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resposta } from "./apoio.ts";

const portaLivre = async () => {
  const s = createServer();
  await new Promise<void>((r) => s.listen(0, "127.0.0.1", r));
  const { port } = s.address() as AddressInfo;
  await new Promise((r) => s.close(r));
  return port;
};

test("VC-51/VC-52: no servidor ligado, 9 respostas juntas → no máximo 5 no Claude, e cada chamada passa pelo orçamento", { timeout: 60_000 }, async (t) => {
  let juntas = 0, pico = 0, total = 0;
  const claude = createServer((req, res) => {
    req.resume();
    total++;
    pico = Math.max(pico, ++juntas);
    setTimeout(() => {
      juntas--;
      res.writeHead(400, { "content-type": "application/json" }).end('{"type":"error","error":{"type":"invalid_request_error","message":"x"}}');
    }, 400);
  });
  await new Promise<void>((r) => claude.listen(0, "127.0.0.1", r));
  t.after(() => claude.close());

  const porta = await portaLivre();
  const env = { ...process.env, ANTHROPIC_API_KEY: "falsa", ANTHROPIC_BASE_URL: `http://127.0.0.1:${(claude.address() as AddressInfo).port}`, PORT: String(porta) };
  for (const nome of ["DATABASE_URL", "TETO_DIARIO_USD", "AI_INTERVIEW_MODEL"]) delete (env as NodeJS.ProcessEnv)[nome];
  const servidor = spawn(process.execPath, ["--experimental-strip-types", "--no-warnings", "src/cli/servidor.ts"], { env });
  t.after(() => servidor.kill());
  let saida = "";
  await new Promise<void>((ligou, falhou) => {
    const ler = (d: Buffer) => { saida += d; if (saida.includes("Servidor no ar")) ligou(); };
    servidor.stdout.on("data", ler);
    servidor.stderr.on("data", ler);
    servidor.on("exit", () => falhou(new Error(`o servidor não ligou: ${saida}`)));
  });

  const post = (caminho: string, corpo: unknown, cookie = "") =>
    fetch(`http://127.0.0.1:${porta}${caminho}`, { method: "POST", headers: { cookie }, body: JSON.stringify(corpo) });
  const entrevistas: { id: string; cookie: string }[] = [];
  for (const nome of ["a", "b", "c"]) {
    const conta = await post("/contas", { nome, email: `${nome}@x.com`, senha: "uma-senha-boa" });
    const cookie = conta.headers.get("set-cookie")!.split(";")[0];
    for (let i = 0; i < 3; i++) entrevistas.push({ id: ((await (await post("/sessoes", { vagaId: "backend" }, cookie)).json()) as { sessionId: string }).sessionId, cookie });
  }
  const r = await Promise.all(entrevistas.map((e) => post(`/sessoes/${e.id}/respostas`, { resposta: resposta(0) }, e.cookie)));
  assert.deepEqual(r.map((x) => x.status), Array(9).fill(200), "o Claude falhou, e o plano B seguiu a entrevista");
  assert.match(saida, /escutando em 127\.0\.0\.1:/, "sem PUBLICADO, só o próprio computador (VC-60)");
  assert.equal(total, 9);
  assert.equal(pico, 5);
  assert.equal(saida.split("\n").filter((l) => l.includes('"evento":"gasto"')).length, 9);

  // VC-60/VC-61: o limite está ligado e, sem PUBLICADO, um CF-Connecting-IP inventado não abre balde novo.
  const contaCom = (ip: string) =>
    fetch(`http://127.0.0.1:${porta}/contas`, { method: "POST", headers: { "cf-connecting-ip": ip }, body: "{}" }).then((x) => x.status);
  assert.deepEqual([await contaCom("203.0.113.1"), await contaCom("203.0.113.2"), await contaCom("203.0.113.3")], [400, 400, 429]);
});

test("VC-60: PUBLICADO com valor torto → o servidor não liga (código 1) e diz como escrever", () => {
  const env = { ...process.env, ANTHROPIC_API_KEY: "falsa", ANTHROPIC_BASE_URL: "http://127.0.0.1:9", PUBLICADO: "talvez", PORT: "0" };
  delete (env as NodeJS.ProcessEnv).DATABASE_URL;
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "src/cli/servidor.ts"], { env, encoding: "utf8", timeout: 30_000 });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /PUBLICADO.*sim/);
  assert.doesNotMatch(r.stdout, /Servidor no ar/);
});

test("VC-62: banco que não responde na partida → código 1, a frase traz o código do erro e não traz o endereço nem a senha", () => {
  const env = { ...process.env, ANTHROPIC_API_KEY: "falsa", ANTHROPIC_BASE_URL: "http://127.0.0.1:9", PORT: "0",
    DATABASE_URL: "postgres://dono:senha-secreta-123@127.0.0.1:9/banco_x" };
  delete (env as NodeJS.ProcessEnv).PUBLICADO;
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "src/cli/servidor.ts"], { env, encoding: "utf8", timeout: 30_000 });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /Não deu para falar com o banco \(código ECONNREFUSED\)/);
  assert.match(r.stderr, /DATABASE_URL/);
  assert.doesNotMatch(r.stdout + r.stderr, /senha-secreta|banco_x|dono:|127\.0\.0\.1:9/);
});

test("Revisão (I1): publicado sem DATABASE_URL → não liga (na memória, o gasto do dia zeraria a cada vez que o Render dorme)", () => {
  const env = { ...process.env, ANTHROPIC_API_KEY: "falsa", ANTHROPIC_BASE_URL: "http://127.0.0.1:9", PUBLICADO: "sim", PORT: "0" };
  delete (env as NodeJS.ProcessEnv).DATABASE_URL;
  const r = spawnSync(process.execPath, ["--experimental-strip-types", "--no-warnings", "src/cli/servidor.ts"], { env, encoding: "utf8", timeout: 30_000 });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /PUBLICADO=sim precisa de DATABASE_URL/);
  assert.doesNotMatch(r.stdout, /Servidor no ar/);
});
