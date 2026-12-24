// Etapa C (VC-61): o contador por endereço, sozinho. Relógio de mentira, sem rede.
import { test } from "node:test";
import assert from "node:assert/strict";
import { criarLimite, chaveDoEndereco } from "../src/api/limite-por-endereco.ts";

test("VC-61: até o máximo passa; acima, não; depois da janela, passa de novo", () => {
  let agora = 0;
  const l = criarLimite({ maximo: 5, janelaMs: 60 * 60_000, agora: () => agora });
  for (let i = 0; i < 5; i++) assert.equal(l.tentar("a"), true, `vez ${i + 1}`);
  assert.equal(l.tentar("a"), false);
  agora = 60 * 60_000 - 1;
  assert.equal(l.tentar("a"), false, "ainda dentro da hora");
  agora = 60 * 60_000;
  assert.equal(l.tentar("a"), true, "a hora passou");
});

test("VC-61: um endereço no limite não atrapalha outro", () => {
  const l = criarLimite({ maximo: 1, janelaMs: 1000, agora: () => 0 });
  assert.equal(l.tentar("a"), true);
  assert.equal(l.tentar("a"), false);
  assert.equal(l.tentar("b"), true);
});

test("VC-61: no máximo 10.000 endereços na memória (o mais antigo sai)", () => {
  const l = criarLimite({ maximo: 1, janelaMs: 1000, agora: () => 0 });
  for (let i = 0; i < 10_000; i++) l.tentar(`e${i}`);
  assert.equal(l.tentar("e1"), false, "ainda lembra (cabem 10.000)");
  assert.equal(l.tentar("novo"), true);
  assert.equal(l.tentar("e0"), true, "o mais antigo saiu para caber o novo");
});

test("Revisão (I3): a chave do endereço: IPv4 inteiro; IPv6 pelos 4 primeiros grupos (o /64), sem diferenciar maiúsculas nem a forma curta", () => {
  assert.equal(chaveDoEndereco("203.0.113.7"), "203.0.113.7");
  assert.equal(chaveDoEndereco("2001:db8:1:2::a"), "2001:db8:1:2");
  assert.equal(chaveDoEndereco("2001:DB8:0001:0002:0:0:0:B"), "2001:db8:1:2");
  assert.equal(chaveDoEndereco("2001:db8::1"), "2001:db8:0:0");
  assert.equal(chaveDoEndereco("::1"), "0:0:0:0");
  assert.equal(chaveDoEndereco("fe80::1%eth0"), "fe80:0:0:0");
  assert.equal(chaveDoEndereco("::ffff:203.0.113.7"), "203.0.113.7", "IPv4 escrito como IPv6 (o socket do Node faz isso)");
  assert.equal(chaveDoEndereco("isso não é endereço"), "isso não é endereço", "o que não dá para entender vira a própria chave");
  assert.equal(chaveDoEndereco("x".repeat(500)).length, 64);
});
