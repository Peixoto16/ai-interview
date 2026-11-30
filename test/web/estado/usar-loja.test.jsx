// Fase 8b: a "ponte" entre a loja (a comanda) e o React. Quando a loja muda, o componente redesenha;
// quando o componente sai da tela, a assinatura é cancelada (não fica ninguém escutando à toa).
import { test, expect } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import { criarLoja, ESTADO_INICIAL } from "../../../web/src/estado/loja.js";
import { usarLoja } from "../../../web/src/estado/usar-loja.js";

function MostraTela({ loja }) {
  const estado = usarLoja(loja);
  return <p>{estado.tela}</p>;
}

test("usarLoja: o componente redesenha quando a loja muda", () => {
  const loja = criarLoja(ESTADO_INICIAL);
  render(<MostraTela loja={loja} />);
  expect(screen.getByText("carregando")).toBeTruthy();
  act(() => loja.mudar({ tela: "vagas" }));
  expect(screen.getByText("vagas")).toBeTruthy();
  cleanup();
});

test("usarLoja: desmontar cancela a assinatura", () => {
  const real = criarLoja(ESTADO_INICIAL);
  let assinantes = 0;
  const loja = {
    ler: real.ler,
    mudar: real.mudar,
    assinar(fn) {
      assinantes++;
      const cancelar = real.assinar(fn);
      return () => {
        assinantes--;
        cancelar();
      };
    },
  };
  const { unmount } = render(<MostraTela loja={loja} />);
  expect(assinantes).toBe(1);
  unmount();
  expect(assinantes).toBe(0);
});
