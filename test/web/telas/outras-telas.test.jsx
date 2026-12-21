// Fase 8b: as telas de vagas, "calculando" e resultado, e os componentes (tema, aviso), em React.
import { test, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { VagasTela } from "../../../web/src/telas/vagas.tela.jsx";
import { AvaliandoTela } from "../../../web/src/telas/avaliando.tela.jsx";
import { ResultadoTela } from "../../../web/src/telas/resultado.tela.jsx";
import { BotaoTema } from "../../../web/src/componentes/botao-tema.jsx";
import { estado, HOSTIL, nada } from "./apoio-telas.js";

afterEach(cleanup);

const VAGAS = [
  { id: "backend", titulo: "Engenharia Backend", descricao: "APIs" },
  { id: "dados", titulo: HOSTIL, descricao: HOSTIL },
];

test("vagas: lista as vagas e Começar chama aoComecar com o id", () => {
  const aoComecar = vi.fn();
  const { container } = render(<VagasTela estado={estado({ tela: "vagas", vagas: VAGAS })} aoComecar={aoComecar} aoTrocarTema={nada} />);
  expect(screen.getByText("Engenharia Backend")).toBeTruthy();
  expect(container.querySelector("img")).toBeNull(); // VC-29: título hostil vira texto
  fireEvent.click(screen.getAllByRole("button", { name: "Começar" })[0]);
  expect(aoComecar).toHaveBeenCalledWith("backend");
});

test("vagas: sem vagas e sem erro mostra o aviso de lista vazia; com erro mostra o erro", () => {
  render(<VagasTela estado={estado({ tela: "vagas" })} aoComecar={nada} aoTrocarTema={nada} />);
  expect(screen.getByText("Nenhuma vaga disponível no momento.")).toBeTruthy();
  cleanup();
  render(<VagasTela estado={estado({ tela: "vagas", erro: "Sem conexão com o servidor. Tente de novo." })} aoComecar={nada} aoTrocarTema={nada} />);
  expect(screen.getByRole("alert").textContent).toBe("Sem conexão com o servidor. Tente de novo.");
  expect(screen.queryByText("Nenhuma vaga disponível no momento.")).toBeNull();
});

test("vagas: Começar fica desligado enquanto começa", () => {
  render(<VagasTela estado={estado({ tela: "vagas", vagas: VAGAS, enviando: true })} aoComecar={nada} aoTrocarTema={nada} />);
  for (const b of screen.getAllByRole("button", { name: "Começar" })) expect(b.disabled).toBe(true);
});

test("VC-53: vagas: com uma entrevista em aberto, aparece o botão para voltar a ela", () => {
  const aoContinuar = vi.fn();
  render(<VagasTela estado={estado({ tela: "vagas", vagas: VAGAS, sessionId: "x" })} aoComecar={nada} aoContinuar={aoContinuar} aoTrocarTema={nada} />);
  fireEvent.click(screen.getByRole("button", { name: "Voltar para a minha entrevista" }));
  expect(aoContinuar).toHaveBeenCalledTimes(1);
  cleanup();
  render(<VagasTela estado={estado({ tela: "vagas", vagas: VAGAS })} aoComecar={nada} aoContinuar={aoContinuar} aoTrocarTema={nada} />);
  expect(screen.queryByRole("button", { name: "Voltar para a minha entrevista" })).toBeNull();
});

test("VC-53: vagas e resultado têm o botão Sair, e o nome vira texto; na tela da nota sendo calculada ele não aparece", () => {
  const aoSair = vi.fn();
  const { container } = render(<VagasTela estado={estado({ tela: "vagas", vagas: VAGAS, nomeDaConta: HOSTIL })} aoComecar={nada} aoTrocarTema={nada} aoSair={aoSair} />);
  expect(container.querySelector("img")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Sair" }));
  expect(aoSair).toHaveBeenCalledTimes(1);
  cleanup();
  render(<ResultadoTela estado={estado({ tela: "resultado" })} aoNova={nada} aoTrocarTema={nada} aoSair={aoSair} />);
  expect(screen.getByRole("button", { name: "Sair" })).toBeTruthy();
  cleanup();
  render(<AvaliandoTela estado={estado({ tela: "avaliando" })} aoTrocarTema={nada} />);
  expect(screen.queryByRole("button", { name: "Sair" })).toBeNull();
});

test("avaliando: mostra 'Calculando a sua nota…' e o aviso quando há erro", () => {
  render(<AvaliandoTela estado={estado({ tela: "avaliando", erro: "A nota está demorando." })} aoTrocarTema={nada} />);
  expect(screen.getByText("Calculando a sua nota…")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe("A nota está demorando.");
});

test("resultado: nota e 4 áreas com n/5", () => {
  const resultado = {
    nota: "78 de 100",
    areas: [
      { nome: "Profundidade técnica", nota: 4 },
      { nome: "Resolução de problemas", nota: 4 },
      { nome: "Comunicação", nota: 3 },
      { nome: "Aderência à vaga", nota: 5 },
    ],
    revisaoHumana: false,
  };
  const aoNova = vi.fn();
  render(<ResultadoTela estado={estado({ tela: "resultado", resultado })} aoNova={aoNova} aoTrocarTema={nada} />);
  expect(screen.getByText("78 de 100")).toBeTruthy();
  expect(screen.getByText("Comunicação")).toBeTruthy();
  expect(screen.getByText("3/5")).toBeTruthy();
  expect(screen.queryByText(/revisada por uma pessoa/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Nova entrevista" }));
  expect(aoNova).toHaveBeenCalledTimes(1);
});

test("resultado: sem nota mostra 'sem nota', áreas indisponíveis e o aviso de revisão humana", () => {
  const resultado = { nota: "sem nota", areas: null, revisaoHumana: true };
  render(<ResultadoTela estado={estado({ tela: "resultado", resultado })} aoNova={nada} aoTrocarTema={nada} />);
  expect(screen.getByText("sem nota")).toBeTruthy();
  expect(screen.getByText("Notas por área: ainda não disponíveis.")).toBeTruthy();
  expect(screen.getByText("Esta entrevista vai ser revisada por uma pessoa antes da nota final.")).toBeTruthy();
});

test("botão de tema: rótulo e aria-label pelo tema; clique chama aoTrocar", () => {
  const aoTrocar = vi.fn();
  render(<BotaoTema tema="claro" aoTrocar={aoTrocar} />);
  const b = screen.getByRole("button", { name: "Mudar para o tema escuro" });
  expect(b.textContent).toBe("☾ Escuro");
  fireEvent.click(b);
  expect(aoTrocar).toHaveBeenCalledTimes(1);
  cleanup();
  render(<BotaoTema tema="escuro" aoTrocar={nada} />);
  expect(screen.getByRole("button", { name: "Mudar para o tema claro" }).textContent).toBe("☀ Claro");
});

// ---- Fase 10: o feedback na tela de resultado ----

const FB = [
  { nome: "Profundidade técnica", nota: 4, bom: "Explicou bem a fila.", melhorar: "Faltou falar de duplicidade.", citacao: "API de pagamentos com filas", dica: "Cite como evita cobrar duas vezes." },
  { nome: "Comunicação", nota: 2, bom: HOSTIL, melhorar: HOSTIL, citacao: HOSTIL, dica: HOSTIL },
];

test("VC-35: o resultado mostra 'Como você foi e como melhorar' com um cartão por área, a nota repetida e a citação", () => {
  const resultado = { nota: "78 de 100", areas: [{ nome: "Profundidade técnica", nota: 4 }], revisaoHumana: false, feedback: FB };
  const { container } = render(<ResultadoTela estado={estado({ tela: "resultado", resultado })} aoNova={nada} aoTrocarTema={nada} />);
  expect(screen.getByRole("heading", { name: "Como você foi e como melhorar" })).toBeTruthy();
  const cartoes = container.querySelectorAll(".cartao-feedback");
  expect(cartoes.length).toBe(2);
  expect(cartoes[0].textContent).toContain("Profundidade técnica");
  expect(cartoes[0].textContent).toContain("4/5");
  expect(cartoes[0].textContent).toContain("O que funcionou");
  expect(cartoes[0].textContent).toContain("Onde dava para ser mais claro");
  expect(cartoes[0].textContent).toContain("Dica");
  expect(cartoes[0].querySelector("blockquote").textContent).toContain("API de pagamentos com filas");
});

test("VC-29: feedback com HTML aparece como texto (nada vira elemento)", () => {
  const resultado = { nota: "78 de 100", areas: null, revisaoHumana: false, feedback: FB };
  const { container } = render(<ResultadoTela estado={estado({ tela: "resultado", resultado })} aoNova={nada} aoTrocarTema={nada} />);
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getAllByText(HOSTIL, { exact: false }).length).toBeGreaterThanOrEqual(4);
  expect(window.invadiu).toBeUndefined();
});

test("VC-35: sem feedback, a seção não aparece", () => {
  const resultado = { nota: "78 de 100", areas: null, revisaoHumana: false, feedback: null };
  render(<ResultadoTela estado={estado({ tela: "resultado", resultado })} aoNova={nada} aoTrocarTema={nada} />);
  expect(screen.queryByText("Como você foi e como melhorar")).toBeNull();
});
