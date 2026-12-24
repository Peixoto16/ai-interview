// Etapa C (VC-60): os arquivos que dizem ao Render como montar e ligar o site. Eles vão para o GitHub,
// então não podem ter segredo nenhum: a chave e a URL do banco são coladas no painel (sync: false).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const yaml = () => readFileSync("render.yaml", "utf8").replaceAll("\r\n", "\n"); // o git do Windows pode trocar o fim de linha

test("VC-60: o render.yaml não contém segredo: nem chave, nem endereço de banco, nem senha", () => {
  assert.doesNotMatch(yaml(), /sk-ant|postgres(ql)?:\/\/|password|senha|dev-local-apenas/i);
});

test("VC-60: a chave e a URL do banco são segredos do painel (sync: false), cada uma com o seu", () => {
  for (const nome of ["ANTHROPIC_API_KEY", "DATABASE_URL"]) {
    assert.match(yaml(), new RegExp(`- key: ${nome}\\n\\s+sync: false\\n`), nome);
  }
});

test("VC-60: publicado de verdade: PUBLICADO=sim, plano grátis, teto do dia, build, start e checagem de saúde", () => {
  const y = yaml();
  assert.match(y, /- key: PUBLICADO\n\s+value: "sim"\n/);
  assert.match(y, /- key: TETO_DIARIO_USD\n\s+value: "1"\n/);
  assert.match(y, /plan: free\n/);
  assert.match(y, /buildCommand: npm ci --include=dev && npm run build\n/);
  assert.match(y, /startCommand: npm run servidor\n/);
  assert.match(y, /healthCheckPath: \/vagas\n/);
});

test("VC-60: o Node do Render (.node-version) é o mesmo em que o CI roda a suíte inteira", () => {
  const render = readFileSync(".node-version", "utf8").trim();
  const ci = /node-version: (\d+)/.exec(readFileSync(".github/workflows/claude-review.yml", "utf8"))?.[1];
  assert.match(render, /^\d+$/);
  assert.equal(render, ci);
});

// Ligar o servidor de verdade com PUBLICADO=sim abriria a porta 0.0.0.0 (no Windows, a janela do firewall no meio
// do teste). Então este confere a montagem pelo texto: a chave chega às três peças. Mais fraco que ligar, mas pega
// o esquecimento de uma delas (a sabotagem "servidor não passa o cookieSeguro" passava em branco sem ele).
test("VC-60: o servidor de verdade passa a chave às três peças: porta, cookie e endereço", () => {
  const s = readFileSync("src/cli/servidor.ts", "utf8");
  assert.match(s, /publicacao = lerPublicacao\(process\.env\)/);
  assert.match(s, /\.listen\(porta, publicacao\.host,/);
  assert.match(s, /cookieSeguro: publicacao\.cookieSeguro,/);
  assert.match(s, /endereco: publicacao\.endereco \}/);
});
