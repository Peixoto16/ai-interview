// VC-12: as ferramentas da IA (o "estagiário"). Presas a uma vaga só, só leitura, sem ID,
// e todo pedido fora do formato é recusado E anotado no caderno de erros.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarFerramentas } from "../src/tools/ferramentas.ts";
import { CRITERIOS } from "../src/judge/context.ts";

const vaga = () => ({ titulo: "Backend", descricao: "Filas e workers", openingQuestion: "Conte...", fallbackQuestion: "Fale..." });
const nova = () => criarFerramentas({ vaga: vaga(), criterios: { ...CRITERIOS } });
const ID = /id$|^id|session|job/i;
const valor = (r: unknown) => (r as { ok: true; valor: any }).valor;

test("VC-12: só existem ler_vaga e ler_criterios, sem campo de ID e sem chave extra", () => {
  const f = nova();
  assert.deepEqual(f.definicoes.map((d) => d.name).sort(), ["ler_criterios", "ler_vaga"]);
  for (const d of f.definicoes) {
    assert.equal(d.input_schema.additionalProperties, false);
    for (const campo of Object.keys(d.input_schema.properties)) assert.doesNotMatch(campo, ID);
  }
});

test("VC-12: ler_vaga devolve só título e descrição da vaga da fábrica", () => {
  assert.deepEqual(nova().executar("ler_vaga", {}), { ok: true, valor: { titulo: "Backend", descricao: "Filas e workers" } });
});

test("VC-12: duas fábricas não se enxergam (cada uma presa à sua vaga)", () => {
  const a = criarFerramentas({ vaga: { ...vaga(), titulo: "A" }, criterios: { ...CRITERIOS } });
  const b = criarFerramentas({ vaga: { ...vaga(), titulo: "B" }, criterios: { ...CRITERIOS } });
  assert.equal(valor(a.executar("ler_vaga", {})).titulo, "A");
  assert.equal(valor(b.executar("ler_vaga", {})).titulo, "B");
});

test("VC-12: mexer no que foi devolvido não muda a vaga", () => {
  const f = nova();
  const v = valor(f.executar("ler_vaga", {}));
  assert.throws(() => {
    v.titulo = "hackeado";
  }); // o devolvido vem congelado
  assert.equal(valor(f.executar("ler_vaga", {})).titulo, "Backend");
});

test("VC-12: mudar o objeto original depois de criar não muda a ferramenta (cópia na criação)", () => {
  const v = vaga();
  const c = { ...CRITERIOS };
  const f = criarFerramentas({ vaga: v, criterios: c });
  v.titulo = "trocado";
  c.communication = "trocado";
  assert.equal(valor(f.executar("ler_vaga", {})).titulo, "Backend");
  assert.equal(valor(f.executar("ler_criterios", { area: "communication" })).criterio, CRITERIOS.communication);
});

test("VC-12: a lista de definições não pode ser alterada por fora", () => {
  const f = nova();
  assert.throws(() => (f.definicoes as unknown[]).push({ name: "apagar_tudo" }));
  assert.throws(() => {
    (f.definicoes[0].input_schema as { additionalProperties: boolean }).additionalProperties = true;
  });
});

// ---- As recusas (o porteiro): cada uma devolve ok:false E fica anotada no caderno ----

const recusa = (nome: unknown, args: unknown) => {
  const f = nova();
  const r = f.executar(nome, args);
  assert.equal(r.ok, false, `deveria recusar ${typeof nome === "string" ? nome.slice(0, 50) : typeof nome}`);
  assert.equal(f.erros().length, 1, "a recusa tem que ficar registrada");
  return f.erros()[0];
};

test("VC-12: ler_criterios devolve o critério da área pedida", () => {
  assert.deepEqual(nova().executar("ler_criterios", { area: "communication" }), {
    ok: true,
    valor: { area: "communication", criterio: CRITERIOS.communication },
  });
});

test("VC-12: chave a mais (sessionId) é recusada e registrada", () => {
  const e = recusa("ler_criterios", { area: "communication", sessionId: "outra-pessoa" });
  assert.equal(e.ferramenta, "ler_criterios");
  assert.match(e.motivo, /sessionId/);
});

test("VC-12: ler_vaga com qualquer argumento é recusada", () => {
  recusa("ler_vaga", { jobId: "x" });
});

test("VC-12: tipo errado, valor fora da lista e campo faltando são recusados", () => {
  recusa("ler_criterios", { area: 5 });
  recusa("ler_criterios", { area: "inventada" });
  recusa("ler_criterios", {});
});

test("VC-12: área com caixa ou espaço diferente é recusada (lista exata)", () => {
  recusa("ler_criterios", { area: "Communication" });
  recusa("ler_criterios", { area: " communication" });
});

test("VC-12: argumento que não é objeto é recusado sem exceção", () => {
  for (const a of [null, undefined, [], "texto", 5]) recusa("ler_vaga", a);
});

test("VC-12: nomes mágicos do JavaScript não passam (Object.hasOwn, não in)", () => {
  for (const area of ["constructor", "toString", "__proto__", "hasOwnProperty"]) recusa("ler_criterios", { area });
  for (const nome of ["__proto__", "constructor", "hasOwnProperty", "toString"]) recusa(nome, {});
});

test("VC-12: __proto__ vindo de JSON.parse é chave a mais", () => {
  recusa("ler_criterios", JSON.parse('{"area":"communication","__proto__":{"x":1}}'));
});

test("VC-12: ferramenta desconhecida ou nome que não é texto é recusado e registrado", () => {
  assert.equal(recusa("gravar_nota", {}).ferramenta, "gravar_nota");
  recusa(42, {});
});

test("VC-12: o caderno não quebra com argumento circular ou BigInt e corta o gigante", () => {
  const c: Record<string, unknown> = { area: "communication" };
  c.eu = c;
  recusa("ler_criterios", c);
  recusa("ler_criterios", { area: 1n });
  assert.ok(recusa("ler_criterios", { area: "x".repeat(1_000_000) }).args.length <= 200);
  assert.ok(recusa("x".repeat(1_000), {}).ferramenta.length <= 50);
});

test("VC-12: erros() é uma cópia (apagar por fora não some com a recusa)", () => {
  const f = nova();
  f.executar("gravar_nota", {});
  (f.erros() as unknown[]).length = 0;
  assert.equal(f.erros().length, 1);
});

test("VC-12: nome esquisito (objeto sem toString) é recusado sem quebrar o caderno", () => {
  assert.equal(recusa(Object.create(null), {}).ferramenta, "[object]");
  recusa(Symbol("x"), {});
});

// ---- Achados da revisão final: pedidos "de truque" (não vêm de JSON, mas args é unknown) ----

test("VC-12: getter é recusado (não lê o valor, então não troca no meio)", () => {
  let i = 0;
  const truque = {
    get area() {
      return ++i < 3 ? "communication" : "constructor";
    },
  };
  recusa("ler_criterios", truque);
});

test("VC-12: Proxy revogado, ownKeys que lança e getter que lança são recusados sem exceção", () => {
  const p = Proxy.revocable({}, {});
  p.revoke();
  recusa("ler_vaga", p.proxy);
  recusa("ler_vaga", new Proxy({}, { ownKeys: () => { throw new Error("x"); } }));
  recusa("ler_criterios", { get area(): string { throw new Error("x"); } });
});

test("VC-12: chave escondida (não enumerável ou Symbol) é recusada", () => {
  const escondida = { area: "communication" };
  Object.defineProperty(escondida, "sessionId", { value: "outra-pessoa", enumerable: false });
  recusa("ler_criterios", escondida);
  recusa("ler_criterios", { area: "communication", [Symbol("id")]: "x" });
});

// ---- Achados do robô de review (PR da Fase 6) ----

test("VC-12: criar sem alguma área (ou com texto vazio) dá erro na hora, apontando a área", () => {
  const { communication: _, ...faltando } = CRITERIOS;
  assert.throws(
    () => criarFerramentas({ vaga: vaga(), criterios: faltando as typeof CRITERIOS }),
    /communication/,
  );
  assert.throws(() => criarFerramentas({ vaga: vaga(), criterios: { ...CRITERIOS, role_fit: "  " } }), /role_fit/);
});

test("VC-12: as anotações do caderno não podem ser rabiscadas por quem recebe", () => {
  const f = nova();
  f.executar("gravar_nota", {});
  assert.throws(() => {
    (f.erros()[0] as { motivo: string }).motivo = "tudo certo";
  });
  assert.equal(f.erros()[0].motivo, "ferramenta desconhecida");
});

test("VC-12: o caderno não abre o pedido perigoso (getter e toJSON nunca rodam)", () => {
  let chamadas = 0;
  const truque = {
    area: "x",
    get escondido() {
      chamadas++;
      return "y";
    },
    toJSON() {
      chamadas++;
      return {};
    },
  };
  recusa("ler_criterios", truque);
  recusa("gravar_nota", truque);
  recusa("ler_criterios", { area: "x", dentro: truque }); // truque escondido um nível abaixo
  assert.equal(chamadas, 0, "o caderno abriu o pacote");
  const e = recusa("ler_criterios", { area: "inventada", n: 5, dentro: { a: 1 } });
  assert.equal(e.args, '{"area":"inventada","n":5,"dentro":"[objeto]"}');
});
