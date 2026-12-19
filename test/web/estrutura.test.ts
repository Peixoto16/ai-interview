// VC-27/28/29/31 (Fases 8 e 8b): a ARQUITETURA do frontend vira teste, não promessa.
// Lê todos os arquivos de web/ (menos o build e a configuração do Vite) e fica vermelho se alguém
// quebrar uma regra de camada ou de segurança da versão React.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, relative, dirname, resolve, sep } from "node:path";

const RAIZ = "web";

function arquivos(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((i) => {
    const p = join(dir, i.name);
    return i.isDirectory() ? arquivos(p) : [p];
  });
}

// Caminho relativo a web/, sempre com "/" (para as regras valerem igual no Windows).
const rel = (p: string) => relative(RAIZ, p).split(sep).join("/");
// dist/ é gerado pelo build e vite.config.js é configuração de desenvolvimento: ficam fora das regras.
const TODOS = arquivos(RAIZ)
  .map((p) => ({ caminho: rel(p), disco: p, texto: readFileSync(p, "utf8") }))
  .filter((a) => !a.caminho.startsWith("dist/") && a.caminho !== "vite.config.js");
const JS = TODOS.filter((a) => a.caminho.startsWith("src/") && /\.jsx?$/.test(a.caminho));

// Tira os comentários, para a regra olhar só o código (um comentário pode citar a palavra).
const semComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

// Todo jeito de puxar outro arquivo: import ... from, export ... from, import "x" e import("x").
function importsDe(texto: string): string[] {
  const t = semComentarios(texto);
  return [
    ...[...t.matchAll(/^\s*(?:import|export)\s[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]),
    ...[...t.matchAll(/^\s*import\s+["']([^"']+)["']/gm)].map((m) => m[1]),
    ...[...t.matchAll(/\bimport\s*\(\s*["']([^"']+)["']/g)].map((m) => m[1]),
  ];
}
const BIBLIOTECAS = ["react", "react-dom/client"];
const ehBiblioteca = (i: string) => BIBLIOTECAS.includes(i);

test("estrutura: as pastas e arquivos combinados existem", () => {
  for (const p of ["index.html", "estilos/tokens.css", "estilos/base.css", "estilos/componentes.css", "estilos/telas.css", "src/main.jsx", "src/App.jsx"]) {
    assert.ok(TODOS.some((a) => a.caminho === p), p);
  }
  for (const pasta of ["dominio", "api", "estado", "controlador", "telas", "componentes", "voz"]) {
    assert.ok(JS.some((a) => a.caminho.startsWith(`src/${pasta}/`)), pasta);
  }
  assert.ok(!existsSync(join(RAIZ, "src", "util", "dom.js")), "o dom.js da versão em JS puro saiu");
});

test("VC-31: dominio/ não importa nada", () => {
  for (const a of JS.filter((a) => a.caminho.startsWith("src/dominio/"))) assert.deepEqual(importsDe(a.texto), [], a.caminho);
});

test("VC-31: só api/cliente.js fala com a rede", () => {
  const usam = JS.filter((a) => /\bfetch\b|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(semComentarios(a.texto))).map((a) => a.caminho);
  assert.deepEqual(usam, ["src/api/cliente.js"]);
});

test("VC-31: telas/ e componentes/ importam só react, dominio/ e componentes/", () => {
  for (const a of JS.filter((a) => /^src\/(telas|componentes)\//.test(a.caminho))) {
    for (const i of importsDe(a.texto)) {
      assert.match(i, /^(react|\.\.\/dominio\/|\.\.\/componentes\/|\.\/)/, `${a.caminho} → ${i}`);
    }
  }
});

test("VC-31: só App.jsx e main.jsx usam api/, controlador/ e estado/; só App.jsx usa as telas", () => {
  for (const a of JS) {
    for (const i of importsDe(a.texto)) {
      const camada = i.match(/(?:^|\/)(api|controlador|estado|telas)\//)?.[1];
      if (!camada) continue;
      if (a.caminho.startsWith(`src/${camada}/`)) continue; // dentro da própria camada
      const podem = camada === "telas" ? ["src/App.jsx"] : ["src/App.jsx", "src/main.jsx"];
      assert.ok(podem.includes(a.caminho), `${a.caminho} → ${i}`);
    }
  }
});

test("VC-31: endereço, histórico, tema salvo e tema do sistema só no main.jsx", () => {
  for (const a of JS) {
    const usa = /\b(location|history|localStorage|sessionStorage|matchMedia)\b/.test(semComentarios(a.texto));
    if (a.caminho !== "src/main.jsx") assert.equal(usa, false, a.caminho);
  }
});

test("VC-46: só voz/ usa a Web Speech API, ninguém grava áudio, e só o main.jsx importa voz/", () => {
  for (const a of JS) {
    const codigo = semComentarios(a.texto);
    if (!a.caminho.startsWith("src/voz/")) assert.doesNotMatch(codigo, /SpeechRecognition|speechSynthesis|SpeechSynthesisUtterance/, a.caminho);
    assert.doesNotMatch(codigo, /getUserMedia|MediaRecorder|AudioContext/, a.caminho);
    for (const i of importsDe(a.texto)) {
      if (a.caminho.startsWith("src/voz/")) assert.match(i, /^\.\.\/dominio\//, `${a.caminho} → ${i}`);
      else if (/(?:^|\/)voz\//.test(i)) assert.equal(a.caminho, "src/main.jsx", `${a.caminho} → ${i}`);
    }
  }
});

test("VC-28: nada de web/ importa de fora de web/ (nem do backend); bibliotecas só as combinadas", () => {
  for (const a of JS) {
    for (const i of importsDe(a.texto)) {
      if (ehBiblioteca(i)) continue;
      assert.match(i, /^\.\.?\//, `${a.caminho} → ${i} (biblioteca não combinada)`);
      const fora = relative(resolve(RAIZ), resolve(dirname(a.disco), i));
      assert.ok(!fora.startsWith("..") && !fora.includes(":"), `${a.caminho} → ${i} sai de web/`);
    }
  }
});

test("VC-28: nenhum arquivo de web/ tem a chave nem endereço de fora", () => {
  for (const a of TODOS) assert.doesNotMatch(a.texto, /anthropic|sk-ant|api[-_]?key|https?:\/\//i, a.caminho);
});

test("VC-29: nenhum arquivo de web/ monta HTML a partir de texto", () => {
  const proibido = /dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|document\.write|document\.createElement|\beval\s*\(|new Function/;
  for (const a of TODOS) assert.doesNotMatch(a.texto, proibido, a.caminho);
});

// Escolha de projeto: estilo mora nos .css (um lugar só, com o tema). Não é por causa da CSP: o React
// aplica `style={...}` pelo JavaScript, e a CSP não bloqueia isso; ela bloqueia `style=` escrito no HTML.
test("VC-31: sem estilo inline nos componentes (estilo mora nos .css)", () => {
  for (const a of JS) assert.doesNotMatch(semComentarios(a.texto), /\sstyle=\{/, a.caminho);
});

test("VC-27: o index.html não tem script nem estilo inline", () => {
  const html = TODOS.find((a) => a.caminho === "index.html")!.texto;
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, "script sem src");
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "atributo on...=");
  assert.doesNotMatch(html, /\sstyle\s*=/i, "style= inline");
  assert.doesNotMatch(html, /<style/i, "<style> inline");
  assert.match(html, /<script type="module" src="\/src\/main\.jsx"><\/script>/);
});

test("padrão: todo arquivo de web/src começa com comentário e não usa export default", () => {
  for (const a of JS) {
    assert.match(a.texto, /^\/\/ /, `${a.caminho} começa com comentário`);
    assert.doesNotMatch(a.texto, /export\s+default/, a.caminho);
  }
});

test("padrão: nomes em minúsculo com hífen (menos o App.jsx) e sufixo pela camada", () => {
  for (const a of TODOS) if (a.caminho !== "src/App.jsx") assert.match(a.caminho, /^[a-z0-9/.-]+$/, a.caminho);
  for (const a of JS.filter((a) => a.caminho.startsWith("src/telas/"))) assert.match(a.caminho, /\.tela\.jsx$/, a.caminho);
  for (const a of JS.filter((a) => a.caminho.startsWith("src/controlador/"))) assert.match(a.caminho, /\.controlador\.js$/, a.caminho);
});

test("padrão: todo import relativo termina em .js, .jsx ou .css (só o main.jsx importa css) e o arquivo existe", () => {
  for (const a of JS) {
    for (const i of importsDe(a.texto)) {
      if (ehBiblioteca(i)) continue;
      assert.match(i, /\.(jsx?|css)$/, `${a.caminho} → ${i}`);
      if (i.endsWith(".css")) assert.equal(a.caminho, "src/main.jsx", `${a.caminho} → ${i}`);
      assert.ok(existsSync(resolve(dirname(a.disco), i)), `${a.caminho} → ${i} não existe`);
    }
  }
});

test("acessibilidade: o campo de resposta é descrito pela pergunta, e o contador não fala a cada tecla", () => {
  const tela = JS.find((a) => a.caminho === "src/telas/entrevista.tela.jsx")!.texto;
  assert.match(tela, /id=\{ID_DA_PERGUNTA\}/, "a pergunta tem id");
  assert.match(tela, /aria-describedby=\{ID_DA_PERGUNTA\}/, "o campo aponta para a pergunta");
  assert.doesNotMatch(tela, /aria-live/, "o contador não é região ao vivo");
});
