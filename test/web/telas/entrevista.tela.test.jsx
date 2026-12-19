// VC-29/VC-30 (Fase 8b): a tela da entrevista em React. Mostra a pergunta do servidor como TEXTO,
// não deixa enviar enquanto envia nem fora do limite, e o Ctrl+Enter envia.
import { test, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { EntrevistaTela } from "../../../web/src/telas/entrevista.tela.jsx";
import { estado, HOSTIL, nada } from "./apoio-telas.js";

afterEach(cleanup);

const tela = (mudancas, acoes = {}) =>
  render(
    <EntrevistaTela
      estado={estado({ tela: "entrevista", pergunta: "Conte de um sistema.", ...mudancas })}
      aoEditar={acoes.aoEditar ?? nada}
      aoEnviar={acoes.aoEnviar ?? nada}
      aoTrocarTema={nada}
    />,
  );

test("VC-29: pergunta, título e erro com HTML aparecem como texto (nada vira elemento)", () => {
  const { container } = tela({ pergunta: HOSTIL, vagaTitulo: HOSTIL, erro: HOSTIL });
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getAllByText(HOSTIL, { exact: false }).length).toBeGreaterThanOrEqual(3);
  expect(window.invadiu).toBeUndefined();
});

test("VC-30: Enviar fica desligado com texto vazio, acima de 4000 e enquanto envia", () => {
  const botao = () => screen.getByRole("button", { name: /^Envia/ }); // "Enviar" ou "Enviando…"
  tela({ rascunho: "" });
  expect(botao().disabled).toBe(true);
  cleanup();
  tela({ rascunho: "x".repeat(4001) });
  expect(botao().disabled).toBe(true);
  cleanup();
  tela({ rascunho: "minha resposta", enviando: true });
  expect(botao().disabled).toBe(true);
  expect(botao().textContent).toBe("Enviando…");
  cleanup();
  tela({ rascunho: "minha resposta" });
  expect(botao().disabled).toBe(false);
});

test("VC-30: Ctrl+Enter envia; Enter sozinho não", () => {
  const aoEnviar = vi.fn();
  tela({ rascunho: "oi" }, { aoEnviar });
  const campo = screen.getByRole("textbox", { name: "Sua resposta" });
  fireEvent.keyDown(campo, { key: "Enter" });
  expect(aoEnviar).not.toHaveBeenCalled();
  fireEvent.keyDown(campo, { key: "Enter", ctrlKey: true });
  expect(aoEnviar).toHaveBeenCalledTimes(1);
});

test("VC-30: clicar em Enviar chama aoEnviar; digitar chama aoEditar com o texto", () => {
  const aoEnviar = vi.fn();
  const aoEditar = vi.fn();
  tela({ rascunho: "oi" }, { aoEnviar, aoEditar });
  fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
  expect(aoEnviar).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole("textbox", { name: "Sua resposta" }), { target: { value: "oi, tudo" } });
  expect(aoEditar).toHaveBeenCalledWith("oi, tudo");
});

test("entrevista: o campo é descrito pela pergunta e o contador mostra quanto foi escrito", () => {
  tela({ rascunho: "abc" });
  const campo = screen.getByRole("textbox", { name: "Sua resposta" });
  const pergunta = document.getElementById(campo.getAttribute("aria-describedby"));
  expect(pergunta.textContent).toContain("Conte de um sistema.");
  expect(screen.getByText(/3 \/ 4000/)).toBeTruthy();
  expect(campo.value).toBe("abc");
});

// Para provar que o foco VOLTA, ele tem que sair antes: vai para o botão de tema (no jsdom,
// `document.body.focus()` não tira o foco de nada, porque o body não é focável).
const tirarFoco = () => {
  screen.getByRole("button", { name: /Mudar para o tema/ }).focus();
  expect(document.activeElement.tagName).toBe("BUTTON");
};
const campo = () => screen.getByRole("textbox", { name: "Sua resposta" });
const entrevista = (mudancas) => (
  <EntrevistaTela estado={estado({ tela: "entrevista", ...mudancas })} aoEditar={nada} aoEnviar={nada} aoTrocarTema={nada} />
);

test("entrevista: pergunta nova põe o foco no campo", () => {
  const { rerender } = render(entrevista({ pergunta: "Q1" }));
  tirarFoco();
  rerender(entrevista({ pergunta: "Q2" }));
  expect(document.activeElement).toBe(campo());
});

test("entrevista: fim do envio (mesma pergunta, ex.: erro) devolve o foco ao campo", () => {
  const { rerender } = render(entrevista({ pergunta: "Q1", rascunho: "oi", enviando: true }));
  tirarFoco();
  rerender(entrevista({ pergunta: "Q1", rascunho: "oi", enviando: false }));
  expect(document.activeElement).toBe(campo());
});

test("entrevista: nada muda (mesma pergunta, sem envio) → o foco não é roubado", () => {
  const { rerender } = render(entrevista({ pergunta: "Q1" }));
  tirarFoco();
  rerender(entrevista({ pergunta: "Q1", erro: "um aviso" }));
  expect(document.activeElement.tagName).toBe("BUTTON");
});

test("VC-44: clicar na caixa ou andar com as setas segura o envio; Ctrl+Enter e letras não", () => {
  const aoSegurar = vi.fn();
  render(<EntrevistaTela estado={estado({ tela: "entrevista", pergunta: "Q1", rascunho: "oi" })} aoEditar={nada} aoEnviar={nada} aoTrocarTema={nada} aoSegurar={aoSegurar} />);
  fireEvent.pointerDown(campo());
  expect(aoSegurar).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(campo(), { key: "ArrowLeft" });
  expect(aoSegurar).toHaveBeenCalledTimes(2);
  fireEvent.keyDown(campo(), { key: "a" });
  fireEvent.keyDown(campo(), { key: "Enter", ctrlKey: true });
  expect(aoSegurar).toHaveBeenCalledTimes(2);
});

test("VC-43: enquanto ouve, a caixa rola para o fim; digitando, não mexe", () => {
  const com = (rascunho, fase) => entrevista({ pergunta: "Q1", rascunho, voz: { ...estado().voz, ligada: true, podeOuvir: true, fase } });
  const { rerender } = render(com("a", "ouvindo"));
  Object.defineProperty(campo(), "scrollHeight", { value: 500 });
  rerender(com("a b", "ouvindo"));
  expect(campo().scrollTop).toBe(500);
  campo().scrollTop = 10;
  rerender(com("a b c", "parada"));
  expect(campo().scrollTop).toBe(10);
});
