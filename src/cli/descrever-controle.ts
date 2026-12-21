// OS TEXTOS DO CONTROLE (etapa A, VC-49/VC-54): convites e gastos em linhas para o terminal do dono.
// Funções puras, como `descrever-sessao.ts`.

import type { ConviteListado } from "../store/convites.ts";
import type { DiaDeGasto } from "../store/gastos.ts";
import { diaDe } from "../gasto/precos.ts";
import { limpar } from "./descrever-sessao.ts";

const NUMERO = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
export const emDolar = (micro: number) => `US$ ${NUMERO.format(micro / 1_000_000)}`;

export function descreverConvites(l: ConviteListado[]): string[] {
  if (l.length === 0) return ['Nenhum convite ainda. Crie um com: npm.cmd run convites -- criar "Ana" 3'];
  return l.map((c) => {
    const situacao = c.cancelado ? "cancelado" : c.usadas >= c.limite ? "esgotado" : "valendo";
    return `${c.id}  ${limpar(c.nome)}  usou ${c.usadas} de ${c.limite}  ${situacao}  ${diaDe(c.criadoEm)}`;
  });
}

const quantas = (n: number) => `${n} ${n === 1 ? "entrevista" : "entrevistas"}`;

export function descreverGastos(dias: DiaDeGasto[], tetoMicro: number, hoje: string): string[] {
  const gastoHoje = dias.find((d) => d.dia === hoje)?.micro ?? 0;
  const linhas = [`Hoje: ${emDolar(gastoHoje)} de ${emDolar(tetoMicro)} (${Math.round((gastoHoje / tetoMicro) * 100)}%)`];
  if (dias.length === 0) return linhas;
  linhas.push("");
  for (const d of dias) {
    const media = d.entrevistas > 0 ? emDolar(d.micro / d.entrevistas) : "—";
    linhas.push(`${d.dia}  ${emDolar(d.micro)}  ${quantas(d.entrevistas)}  média ${media}`);
  }
  const soma = (f: (d: DiaDeGasto) => number) => dias.reduce((t, d) => t + f(d), 0);
  linhas.push("", `Total: ${emDolar(soma((d) => d.micro))} em ${quantas(soma((d) => d.entrevistas))}`);
  return linhas;
}
