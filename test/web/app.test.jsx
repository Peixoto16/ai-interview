// Fase 8b: o App liga a loja às telas. Escolhe a tela pelo estado, põe o tema no <html> e, como o
// React só troca o que mudou, trocar o tema e digitar NÃO tiram o foco do lugar.
import { test, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";
import { App } from "../../web/src/App.jsx";
import { criarLoja, ESTADO_INICIAL } from "../../web/src/estado/loja.js";

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.tema;
});

const RESULTADO = { nota: "78 de 100", areas: null, revisaoHumana: false };

// Controlador falso: as ações mudam a loja como o de verdade faria, sem servidor.
function montar(mudancas = {}) {
  const loja = criarLoja({ ...ESTADO_INICIAL, ...mudancas });
  const controlador = {
    comecar: vi.fn(),
    enviar: vi.fn(),
    novaEntrevista: vi.fn(),
    tentarDeNovo: vi.fn(),
    editar: vi.fn((texto) => loja.mudar({ rascunho: texto })),
    trocarTema: vi.fn(() => loja.mudar({ tema: loja.ler().tema === "claro" ? "escuro" : "claro" })),
  };
  // A voz falsa repassa o que o controlador de voz de verdade repassaria com a voz parada.
  const voz = {
    ligar: vi.fn(), desligar: vi.fn(), ouvirAgora: vi.fn(), terminei: vi.fn(), segurar: vi.fn(),
    digitar: vi.fn((texto) => controlador.editar(texto)),
    enviar: vi.fn(() => controlador.enviar()),
  };
  const conta = { entrar: vi.fn(), criarConta: vi.fn(), sair: vi.fn(), trocarModo: vi.fn() };
  render(<App loja={loja} controlador={controlador} conta={conta} voz={voz} />);
  return { loja, controlador, conta, voz };
}

test("app: cada estado.tela mostra a tela certa", () => {
  const { loja } = montar();
  expect(screen.getByText("Carregando…")).toBeTruthy();
  act(() => loja.mudar({ tela: "conta" }));
  expect(screen.getByRole("heading", { name: "Entrar" })).toBeTruthy();
  act(() => loja.mudar({ tela: "vagas" }));
  expect(screen.getByText("Escolha a vaga")).toBeTruthy();
  act(() => loja.mudar({ tela: "entrevista", pergunta: "Q1" }));
  expect(screen.getByRole("textbox", { name: "Sua resposta" })).toBeTruthy();
  act(() => loja.mudar({ tela: "avaliando" }));
  expect(screen.getByText("Calculando a sua nota…")).toBeTruthy();
  act(() => loja.mudar({ tela: "resultado", resultado: RESULTADO }));
  expect(screen.getByText("78 de 100")).toBeTruthy();
});

test("app: trocar o tema mantém o foco no mesmo botão", () => {
  const { controlador } = montar({ tela: "vagas" });
  const botao = screen.getByRole("button", { name: "Mudar para o tema escuro" });
  botao.focus();
  fireEvent.click(botao);
  expect(controlador.trocarTema).toHaveBeenCalledTimes(1);
  const depois = screen.getByRole("button", { name: "Mudar para o tema claro" });
  expect(depois).toBe(botao); // o MESMO elemento (não foi recriado)
  expect(document.activeElement).toBe(botao);
});

test("app: data-tema do <html> acompanha o estado", () => {
  const { loja } = montar({ tela: "vagas", tema: "escuro" });
  expect(document.documentElement.dataset.tema).toBe("escuro");
  act(() => loja.mudar({ tema: "claro" }));
  expect(document.documentElement.dataset.tema).toBe("claro");
});

test("app: digitar não troca o campo de lugar (o cursor fica)", () => {
  const { controlador } = montar({ tela: "entrevista", pergunta: "Q1" });
  const campo = screen.getByRole("textbox", { name: "Sua resposta" });
  for (const texto of ["o", "oi", "oi,", "oi, tudo"]) fireEvent.change(campo, { target: { value: texto } });
  expect(controlador.editar).toHaveBeenLastCalledWith("oi, tudo");
  expect(screen.getByRole("textbox", { name: "Sua resposta" })).toBe(campo);
  expect(campo.value).toBe("oi, tudo");
});

test("app: os botões chamam as ações do controlador", () => {
  const { loja, controlador } = montar({ tela: "vagas", vagas: [{ id: "backend", titulo: "Backend", descricao: "APIs" }] });
  fireEvent.click(screen.getByRole("button", { name: "Começar" }));
  expect(controlador.comecar).toHaveBeenCalledWith("backend");
  act(() => loja.mudar({ tela: "entrevista", pergunta: "Q1", rascunho: "minha resposta" }));
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(controlador.enviar).toHaveBeenCalledTimes(1);
  act(() => loja.mudar({ tela: "resultado", resultado: RESULTADO }));
  fireEvent.click(screen.getByRole("button", { name: "Nova entrevista" }));
  expect(controlador.novaEntrevista).toHaveBeenCalledTimes(1);
});

test("VC-41/44: os botões da voz e a digitação passam pelo controlador de voz", () => {
  const suporte = { ...ESTADO_INICIAL.voz, podeFalar: true, podeOuvir: true };
  const { loja, voz } = montar({ tela: "vagas", voz: suporte });
  fireEvent.click(screen.getByRole("button", { name: "Conversar por voz" }));
  expect(voz.ligar).toHaveBeenCalledTimes(1);
  act(() => loja.mudar({ tela: "entrevista", pergunta: "Q1", rascunho: "oi", voz: { ...suporte, ligada: true, fase: "ouvindo" } }));
  fireEvent.click(screen.getByRole("button", { name: "Terminei" }));
  expect(voz.terminei).toHaveBeenCalledTimes(1);
  fireEvent.pointerDown(screen.getByRole("textbox", { name: "Sua resposta" }));
  expect(voz.segurar).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByRole("textbox", { name: "Sua resposta" }), { target: { value: "oi, tudo" } });
  expect(voz.digitar).toHaveBeenCalledWith("oi, tudo");
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
  expect(voz.enviar).toHaveBeenCalledTimes(1);
  act(() => loja.mudar({ voz: { ...suporte, ligada: true } }));
  fireEvent.click(screen.getByRole("button", { name: "🎤 Falar" }));
  expect(voz.ouvirAgora).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole("button", { name: "Desligar voz" }));
  expect(voz.desligar).toHaveBeenCalledTimes(1);
});

test("VC-53: entrar e sair passam pelo controlador da conta; sair também desliga a voz", () => {
  const { loja, conta, voz } = montar({ tela: "conta" });
  fireEvent.change(screen.getByLabelText("E-mail"), { target: { value: "ana@x.com" } });
  fireEvent.change(screen.getByLabelText("Senha"), { target: { value: "segredo-da-ana" } });
  fireEvent.click(screen.getByRole("button", { name: "Entrar" }));
  expect(conta.entrar).toHaveBeenCalledWith({ email: "ana@x.com", senha: "segredo-da-ana" });
  act(() => loja.mudar({ tela: "vagas", nomeDaConta: "Ana" }));
  fireEvent.click(screen.getByRole("button", { name: "Sair" }));
  expect(conta.sair).toHaveBeenCalledTimes(1);
  expect(voz.desligar).toHaveBeenCalledTimes(1);
});

test("VC-53 (5.2): carregando com aviso (sem rede ao abrir) mostra o aviso e o botão de tentar de novo, não o login", () => {
  const { controlador } = montar({ tela: "carregando", erro: "Sem conexão com o servidor. Tente de novo." });
  expect(screen.getByText("Sem conexão com o servidor. Tente de novo.")).toBeTruthy();
  expect(screen.queryByRole("heading", { name: "Entrar" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
  expect(controlador.tentarDeNovo).toHaveBeenCalledTimes(1);
});
