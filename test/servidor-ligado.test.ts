// Etapa A (VC-51, VC-52): o servidor DE VERDADE (`npm run servidor`) liga o freio do dinheiro e a fila.
// As peças têm os seus testes; este confere que elas foram ligadas. Claude de mentira, neste computador.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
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
  assert.equal(total, 9);
  assert.equal(pico, 5);
  assert.equal(saida.split("\n").filter((l) => l.includes('"evento":"gasto"')).length, 9);
});
