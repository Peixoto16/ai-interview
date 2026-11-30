// ESTÁTICOS (Fase 8, VC-27): os arquivos da tela que o servidor entrega ao navegador.
//
// A pasta `web/` é lida UMA vez, quando o servidor liga, e vira uma lista (caminho da URL →
// arquivo). Depois disso, um pedido só é PROCURADO nessa lista: o caminho que o navegador manda
// nunca vira caminho de disco. Por isso "/../package.json" ou "/.env" não leem nada: não estão na
// lista, então seguem para a API, que responde 404.
//
// Entra na lista: o `index.html` da raiz (servido em "/") e os `.js` e `.css`. Arquivo ou pasta
// que começa com "." fica de fora. Qualquer outro tipo também.
//
// Os cabeçalhos protegem a página:
// - CSP: o navegador só roda script e estilo que vêm de arquivo deste servidor (nada escrito
//   dentro do HTML). Se um texto malicioso escapar para a página, ele não executa.
// - nosniff: o navegador não "adivinha" o tipo do arquivo.
// - no-referrer: o endereço da página (com o #sessao=...) não vaza para outros sites.
// - no-store: nada fica guardado em cache.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export interface Arquivo {
  tipo: string;
  conteudo: Buffer;
}

export const CABECALHOS_DA_TELA: Readonly<Record<string, string>> = Object.freeze({
  "content-security-policy": "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
});

const TIPOS: Readonly<Record<string, string>> = Object.freeze({
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
});
const TIPO_HTML = "text/html; charset=utf-8";

function extensao(nome: string): string {
  const i = nome.lastIndexOf(".");
  return i < 0 ? "" : nome.slice(i);
}

// Lê a pasta e monta a lista. Sem index.html: erro na partida (melhor do que uma tela quebrada).
export function carregarTela(pasta: string): Map<string, Arquivo> {
  const tela = new Map<string, Arquivo>();

  // Desce pelas pastas. `url` é montada a partir do DISCO (nunca o contrário).
  function visitar(dir: string, url: string): void {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      if (item.name.startsWith(".")) continue;
      const noDisco = join(dir, item.name);
      if (item.isDirectory()) {
        visitar(noDisco, `${url}${item.name}/`);
      } else if (item.isFile()) {
        if (url === "/" && item.name === "index.html") {
          tela.set("/", { tipo: TIPO_HTML, conteudo: readFileSync(noDisco) });
        } else if (Object.hasOwn(TIPOS, extensao(item.name))) {
          tela.set(`${url}${item.name}`, { tipo: TIPOS[extensao(item.name)], conteudo: readFileSync(noDisco) });
        }
      }
    }
  }

  visitar(pasta, "/");
  if (!tela.has("/")) throw new Error(`arquivo da tela não encontrado: index.html (em ${pasta})`);
  return tela;
}
