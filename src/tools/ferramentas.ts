// AS FERRAMENTAS DA IA (VC-12): o "estagiário" que o entrevistador pode chamar para consultar algo.
//
// A IA não executa nada: ela PEDE ("ler_criterios, área communication") e este código confere e roda.
// Três travas, todas em código (não em prompt):
//   1. Sem ID: o servidor cria as ferramentas JÁ PRESAS à vaga da sessão (closure = a função lembra
//      das variáveis de quando foi criada). Não existe campo para pedir "a vaga de outra pessoa".
//   2. Só leitura: nenhuma ferramenta grava, apaga ou muda nada. O que sai é cópia congelada.
//   3. Argumento estrito: chave a mais, tipo errado ou valor fora da lista = recusa E anota no
//      caderno de erros. Nunca ignorar em silêncio (o pedido da IA é dado não confiável).
//
// Puro: sem rede, sem relógio, sem LLM. Nesta fase NÃO está ligado ao Claude (fica pronto e testado).

import { DIMENSIONS } from "../harness/types.ts";
import type { Dimension } from "../harness/types.ts";
import type { Vaga } from "../policy/context.ts";

export interface ContextoDaSessao {
  vaga: Vaga;
  criterios: Record<Dimension, string>;
}

export interface DefinicaoDeFerramenta {
  name: string;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required: string[];
    additionalProperties: false;
  };
}

export interface ErroDeFerramenta {
  ferramenta: string;
  motivo: string;
  args: string;
}

export type ResultadoDeFerramenta = { ok: true; valor: unknown } | { ok: false; erro: string };

export interface Ferramentas {
  readonly definicoes: readonly DefinicaoDeFerramenta[];
  executar(nome: unknown, args: unknown): ResultadoDeFerramenta;
  erros(): readonly ErroDeFerramenta[];
}

// Congela o objeto e tudo dentro dele (o schema tem objetos dentro de objetos).
function congelar<T>(o: T): T {
  if (o !== null && typeof o === "object") {
    for (const v of Object.values(o)) congelar(v);
    Object.freeze(o);
  }
  return o;
}

// O caderno guarda o pedido como texto curto. Pedido circular ou com BigInt não quebra o caderno,
// e pedido gigante não enche a memória: no máximo 200 caracteres.
// O caderno descreve o pedido OLHANDO POR FORA: usa a cópia limpa (copiarPedido, que não roda getter),
// mostra só texto, número, sim/não e nulo, e tudo que poderia esconder truque vira "[objeto]",
// sem abrir. Assim nenhum getter ou toJSON do pedido roda na hora de anotar.
function simples(v: unknown): unknown {
  if (v === null || typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : String(v);
  if (typeof v === "object" || typeof v === "function") return "[objeto]";
  return `[${typeof v}]`; // bigint, symbol, undefined
}

function emTextoSeguro(args: unknown): string {
  let descricao: unknown;
  try {
    if (args === null || (typeof args !== "object" && typeof args !== "function")) descricao = simples(args);
    else if (Array.isArray(args)) descricao = "[lista]"; // Array.isArray pode lançar com Proxy revogado
    else {
      const copia = copiarPedido(args);
      descricao =
        typeof copia === "string" ? "[argumentos ilegíveis]" : Object.fromEntries(Object.entries(copia).map(([k, v]) => [k, simples(v)]));
    }
  } catch {
    descricao = "[argumentos ilegíveis]";
  }
  return (JSON.stringify(descricao) ?? String(descricao)).slice(0, 200);
}

// Tira uma cópia LIMPA do pedido antes de conferir qualquer coisa. Assim a conferência e a ferramenta
// usam o MESMO valor (um getter não consegue mostrar "communication" na conferência e "constructor"
// depois), chave escondida (não enumerável ou Symbol) aparece, e Proxy que lança erro vira recusa.
// Devolve a cópia, ou o motivo da recusa (texto).
function copiarPedido(args: unknown): Record<string, unknown> | string {
  try {
    if (args === null || typeof args !== "object" || Array.isArray(args)) return "argumentos têm que ser um objeto";
    const copia: Record<string, unknown> = Object.create(null);
    for (const chave of Reflect.ownKeys(args)) {
      if (typeof chave !== "string") return "chave fora do schema: [symbol]";
      const d = Object.getOwnPropertyDescriptor(args, chave);
      if (d === undefined || !Object.hasOwn(d, "value")) return `chave com getter: ${chave.slice(0, 50)}`;
      copia[chave] = d.value;
    }
    return copia;
  } catch {
    return "argumentos ilegíveis";
  }
}

export function criarFerramentas(ctx: ContextoDaSessao): Ferramentas {
  // Cópia na criação: mudar a vaga original depois não muda o que a IA lê.
  // openingQuestion e fallbackQuestion ficam de fora: são do harness, não da IA.
  const vaga = congelar({ titulo: ctx.vaga.titulo, descricao: ctx.vaga.descricao });
  // Área sem critério daria "ok" com resposta vazia: melhor falhar na hora, apontando a área.
  for (const d of DIMENSIONS) {
    const c: unknown = ctx.criterios[d];
    if (typeof c !== "string" || c.trim() === "") throw new Error(`criterio da área ${d} faltando ou vazio`);
  }
  // Sem "pai" também: criterios["constructor"] não acha nada, mesmo se a conferência falhasse.
  const criterios: Record<Dimension, string> = congelar(
    Object.assign(Object.create(null), Object.fromEntries(DIMENSIONS.map((d) => [d, ctx.criterios[d]]))),
  );

  const definicoes: readonly DefinicaoDeFerramenta[] = congelar([
    {
      name: "ler_vaga",
      description: "Lê o título e a descrição da vaga desta entrevista. Não recebe argumentos.",
      input_schema: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
    {
      name: "ler_criterios",
      description: "Lê o critério de avaliação de uma área da entrevista.",
      input_schema: {
        type: "object",
        properties: { area: { type: "string", enum: [...DIMENSIONS] } },
        required: ["area"],
        additionalProperties: false,
      },
    },
  ]);

  // O que cada ferramenta faz, depois que o pedido passou pela conferência.
  // Tabela sem "pai" (Object.create(null)): nomes como "constructor" ou "__proto__" não existem nela.
  const rodar: Record<string, (args: Record<string, unknown>) => unknown> = Object.assign(Object.create(null), {
    ler_vaga: () => congelar({ ...vaga }),
    ler_criterios: (a: Record<string, unknown>) => congelar({ area: a.area, criterio: criterios[a.area as Dimension] }),
  });
  const schemaDe = new Map(definicoes.map((d) => [d.name, d.input_schema]));

  const registro: ErroDeFerramenta[] = [];

  // Recusa = devolve o erro E anota no caderno. Nunca uma recusa em silêncio.
  function recusar(nome: unknown, args: unknown, motivo: string): ResultadoDeFerramenta {
    // Nome que não é texto vira só o tipo ("[object]"): String() de um objeto sem toString quebraria.
    const ferramenta = typeof nome === "string" ? nome.slice(0, 50) : `[${typeof nome}]`;
    registro.push(Object.freeze({ ferramenta, motivo, args: emTextoSeguro(args) })); // anotação a caneta
    return { ok: false, erro: motivo };
  }

  function executar(nome: unknown, args: unknown): ResultadoDeFerramenta {
    if (typeof nome !== "string" || !Object.hasOwn(rodar, nome)) return recusar(nome, args, "ferramenta desconhecida");
    const pedido = copiarPedido(args);
    if (typeof pedido === "string") return recusar(nome, args, pedido);
    const schema = schemaDe.get(nome)!;
    for (const chave of Object.keys(pedido)) {
      if (!Object.hasOwn(schema.properties, chave)) return recusar(nome, args, `chave fora do schema: ${chave.slice(0, 50)}`);
    }
    for (const chave of schema.required) {
      if (!Object.hasOwn(pedido, chave)) return recusar(nome, args, `falta a chave: ${chave}`);
    }
    if (nome === "ler_criterios") {
      // Comparação exata com a lista: "Communication" ou " communication" não são "ajeitados".
      if (typeof pedido.area !== "string" || !(DIMENSIONS as readonly string[]).includes(pedido.area)) {
        return recusar(nome, args, "area fora da lista");
      }
    }
    return { ok: true, valor: rodar[nome](pedido) };
  }

  return { definicoes, executar, erros: () => registro.slice() };
}
