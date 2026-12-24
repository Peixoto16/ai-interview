// Etapa A (VC-53): a tela de Entrar / Criar conta.
import { test, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ContaTela } from "../../../web/src/telas/conta.tela.jsx";
import { AVISO_DADOS } from "../../../web/src/dominio/conta.js";
import { estado, nada } from "./apoio-telas.js";

afterEach(cleanup);
const tela = (mudancas = {}, props = {}) => (
  <ContaTela estado={estado({ tela: "conta", ...mudancas })} aoEntrar={nada} aoCriar={nada} aoTrocarModo={nada} aoTrocarTema={nada} {...props} />
);
const digitar = (rotulo, value) => fireEvent.change(screen.getByLabelText(rotulo), { target: { value } });

test("VC-53: entrar pede e-mail e senha, e o envio do formulário (botão ou Enter) manda os dois", () => {
  const aoEntrar = vi.fn();
  const { container } = render(tela({}, { aoEntrar }));
  expect(screen.queryByLabelText("Nome")).toBeNull();
  expect(screen.queryByText(AVISO_DADOS)).toBeNull();
  const senha = screen.getByLabelText("Senha");
  expect([senha.type, senha.autocomplete]).toEqual(["password", "current-password"]);
  expect([screen.getByLabelText("E-mail").type, screen.getByLabelText("E-mail").autocomplete]).toEqual(["email", "email"]);
  digitar("E-mail", "ana@x.com");
  digitar("Senha", "segredo-da-ana");
  // fireEvent devolve false quando alguém chamou preventDefault: senão o navegador mandaria a senha no endereço
  expect(fireEvent.submit(container.querySelector("form"))).toBe(false);
  expect(aoEntrar).toHaveBeenCalledWith({ email: "ana@x.com", senha: "segredo-da-ana" });
});

test("VC-53: criar conta pede também o nome, mostra o aviso e manda os três", () => {
  const aoCriar = vi.fn();
  render(tela({ modoDaConta: "criar" }, { aoCriar }));
  expect(screen.getByText(AVISO_DADOS)).toBeTruthy();
  const senha = screen.getByLabelText("Senha");
  expect([senha.autocomplete, senha.minLength, senha.maxLength]).toEqual(["new-password", 8, 128]);
  digitar("Nome", "Ana");
  digitar("E-mail", "ana@x.com");
  digitar("Senha", "segredo-da-ana");
  fireEvent.click(screen.getByRole("button", { name: "Criar conta" }));
  expect(aoCriar).toHaveBeenCalledWith({ nome: "Ana", email: "ana@x.com", senha: "segredo-da-ana" });
});

test("VC-53: o aviso de erro aparece, o e-mail digitado fica ao trocar de modo, e o botão desliga enquanto envia", () => {
  const aoTrocarModo = vi.fn();
  const { rerender } = render(tela({ erro: "e-mail ou senha incorretos" }, { aoTrocarModo }));
  expect(screen.getByRole("alert").textContent).toBe("e-mail ou senha incorretos");
  digitar("E-mail", "ana@x.com");
  fireEvent.click(screen.getByRole("button", { name: "Ainda não tenho conta" }));
  expect(aoTrocarModo).toHaveBeenCalledTimes(1);
  rerender(tela({ modoDaConta: "criar", enviando: true }));
  expect(screen.getByLabelText("E-mail").value).toBe("ana@x.com");
  expect(screen.getByRole("button", { name: "Criar conta" }).disabled).toBe(true);
  expect(screen.getByRole("button", { name: "Já tenho conta" })).toBeTruthy();
});

test("VC-53 (5.5): ao abrir a tela de entrar (ou quando o login vence), o foco já está no e-mail; ao criar, no nome", () => {
  render(tela({ erro: "Sua entrada venceu. Entre de novo para continuar de onde parou." }));
  expect(document.activeElement).toBe(screen.getByLabelText("E-mail"));
  cleanup();
  render(tela({ modoDaConta: "criar" }));
  expect(document.activeElement).toBe(screen.getByLabelText("Nome"));
});
