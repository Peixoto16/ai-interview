// VC-27/VC-28 (Fases 8 e 8b): o servidor de verdade, com o BUILD da tela (web/dist/) e um Claude falso.
// Prova que o build não tem nada que a CSP bloquearia, que o navegador consegue baixar tudo o que a
// página pede, fazer uma entrevista inteira pelas rotas, e que a chave nunca aparece em nada.
// O `npm test` faz o build antes; rodando este teste sozinho, faça `npm run build` primeiro.
import { test } from "node:test";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { criarServidor } from "../../src/api/servidor.ts";
import { carregarTela } from "../../src/api/estaticos/tela.ts";
import { criarApi } from "../../src/api/app.ts";
import { storeNaMemoria } from "../../src/store/sessoes.ts";
import { contasNaMemoria } from "../../src/store/contas.ts";
import { DEFAULT_CONFIG } from "../../src/harness/config.ts";
import { vaga, resposta, claudeBom, orcamentoLivre } from "../apoio.ts";

const CSP = "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

test("VC-28: ponta a ponta pela tela de verdade, sem a chave em nada que sai do servidor", async () => {
  const antes = process.env.ANTHROPIC_API_KEY;
  process.env.ANTHROPIC_API_KEY = "sk-ant-CHAVE-FALSA-DO-TESTE";
  const api = criarApi({
    store: storeNaMemoria(),
    vagas: new Map([["backend", vaga]]),
    call: claudeBom(),
    config: DEFAULT_CONFIG,
    model: "fake",
    contas: contasNaMemoria(),
    orcamento: orcamentoLivre,
    aoErro: () => {},
  });
  assert.ok(existsSync("web/dist/index.html"), "falta o build da tela: rode npm run build");
  const srv = criarServidor(api, { tela: carregarTela("web/dist") });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  const tudo: string[] = [];
  let cookie = "";
  const pegar = async (caminho: string, init?: RequestInit) => {
    const r = await fetch(base + caminho, { ...init, headers: { cookie } });
    const texto = await r.text();
    tudo.push(texto);
    return { r, texto };
  };

  try {
    // 1. A página do build: com CSP, e sem nada inline que a CSP bloquearia (página em branco).
    const pagina = await pegar("/");
    assert.equal(pagina.r.status, 200);
    assert.equal(pagina.r.headers.get("content-security-policy"), CSP);
    assert.doesNotMatch(pagina.texto, /<script(?![^>]*\bsrc=)[^>]*>/i, "script inline no build");
    assert.doesNotMatch(pagina.texto, /\sstyle\s*=|<style/i, "estilo inline no build");

    // 2. Tudo o que a página pede (scripts e folhas de estilo) é entregue, com o tipo certo.
    const pedidos = [
      ...[...pagina.texto.matchAll(/<script[^>]*\bsrc="([^"]+)"/g)].map((m) => [m[1], /^text\/javascript/] as const),
      ...[...pagina.texto.matchAll(/<link[^>]*\bhref="([^"]+)"/g)].map((m) => [m[1], /^text\/css/] as const),
    ];
    assert.ok(pedidos.some(([, t]) => String(t).includes("javascript")), "o build tem script");
    assert.ok(pedidos.some(([, t]) => String(t).includes("css")), "o build tem estilo");
    for (const [caminho, tipo] of pedidos) {
      assert.match(caminho, /^\//, `${caminho} é caminho do próprio site`);
      const r = await pegar(caminho);
      assert.equal(r.r.status, 200, caminho);
      assert.match(r.r.headers.get("content-type") ?? "", tipo, caminho);
      // (Não dá para procurar `dangerouslySetInnerHTML` aqui: o código do próprio React, dentro do build,
      // tem essa palavra. A proibição vale para o NOSSO código e é conferida em web/src pelo estrutura.test.)
    }

    // 3. Sem entrar, nada começa. Criar a conta já entra, e o cookie vale para o resto.
    assert.equal((await pegar("/sessoes", { method: "POST", body: JSON.stringify({ vagaId: "backend" }) })).r.status, 401);
    const criou = await pegar("/contas", { method: "POST", body: JSON.stringify({ nome: "Ana", email: "ana@x.com", senha: "segredo-da-ana" }) });
    assert.equal(criou.r.status, 201);
    cookie = criou.r.headers.get("set-cookie")!.split(";")[0];

    // 4. Uma entrevista inteira pelas rotas.
    const vagas = JSON.parse((await pegar("/vagas")).texto);
    assert.deepEqual(vagas.vagas.map((v: { id: string }) => v.id), ["backend"]);
    const comecou = JSON.parse((await pegar("/sessoes", { method: "POST", body: JSON.stringify({ vagaId: "backend" }) })).texto);
    let fim = false;
    for (let i = 0; i < 20 && !fim; i++) {
      const passo = await pegar(`/sessoes/${comecou.sessionId}/respostas`, { method: "POST", body: JSON.stringify({ resposta: resposta(i) }) });
      assert.equal(passo.r.status, 200);
      fim = JSON.parse(passo.texto).fim === true;
    }
    assert.ok(fim, "a entrevista terminou");
    const situacao = JSON.parse((await pegar(`/sessoes/${comecou.sessionId}`)).texto);
    assert.equal(situacao.encerrada, true);
    assert.ok("resultado" in situacao);

    // 5. Em nada do que saiu do servidor aparece a chave.
    assert.ok(!tudo.join("\n").includes("CHAVE-FALSA"));
    assert.ok(!tudo.join("\n").includes("segredo-da-ana"));
  } finally {
    await new Promise<void>((r) => srv.close(() => r()));
    if (antes === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = antes;
  }
});
