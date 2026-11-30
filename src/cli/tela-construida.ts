// A TELA CONSTRUÍDA (Fase 8b): o servidor entrega o build do React (`web/dist/`), não o código-fonte.
// Se ninguém rodou o build, o servidor não sobe meio quebrado: avisa o que fazer.

import { existsSync } from "node:fs";
import { join } from "node:path";
import { carregarTela } from "../api/estaticos/tela.ts";
import type { Arquivo } from "../api/estaticos/tela.ts";

export const PASTA_DA_TELA = "web/dist";

export function exigirTela(pasta: string = PASTA_DA_TELA): Map<string, Arquivo> {
  if (!existsSync(join(pasta, "index.html"))) {
    throw new Error(`A tela não foi construída (falta ${pasta}/index.html): rode npm.cmd run build e ligue o servidor de novo.`);
  }
  return carregarTela(pasta);
}
