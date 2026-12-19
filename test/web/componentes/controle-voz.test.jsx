// VC-41, VC-45, VC-46: o controle da voz. Só desenha a situação que recebeu e repassa os cliques.
import { test, expect, afterEach, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ControleVoz } from "../../../web/src/componentes/controle-voz.jsx";
import { AVISO_PRIVACIDADE, LEMBRETE_TERMOS } from "../../../web/src/dominio/voz.js";
import { ESTADO_INICIAL } from "../../../web/src/estado/loja.js";

afterEach(cleanup);

function montar(voz = {}, props = {}) {
  const acoes = { aoLigar: vi.fn(), aoDesligar: vi.fn(), aoFalar: vi.fn(), aoTerminar: vi.fn() };
  const r = render(
    <ControleVoz voz={{ ...ESTADO_INICIAL.voz, podeFalar: true, podeOuvir: true, ...voz }} naEntrevista enviando={false} {...acoes} {...props} />,
  );
  return { ...r, ...acoes };
}
const botao = (nome) => screen.queryByRole("button", { name: nome });

test("VC-46: o aviso de privacidade aparece antes de ligar, e o botão liga", () => {
  const m = montar();
  expect(screen.getByText(AVISO_PRIVACIDADE)).toBeTruthy();
  fireEvent.click(botao("Conversar por voz"));
  expect(m.aoLigar).toHaveBeenCalledTimes(1);
});

test("VC-41: sem fala e sem escuta, o controle não aparece", () => {
  const { container } = montar({ podeFalar: false, podeOuvir: false });
  expect(container.innerHTML).toBe("");
});

test("VC-41: navegador que só lê avisa para digitar e não oferece o microfone", () => {
  montar({ ligada: true, podeOuvir: false });
  expect(screen.getByText("Este navegador só lê as perguntas. Responda digitando.")).toBeTruthy();
  expect(botao(/Falar/)).toBeNull();
  expect(screen.queryByText(LEMBRETE_TERMOS)).toBeNull();
});

test("VC-42/44: cada fase mostra o seu texto e o botão certo", () => {
  for (const [fase, texto, nome, acao] of [
    ["falando", "A entrevistadora está falando", "Responder agora", "aoFalar"],
    ["abrindo", "Abrindo o microfone…", "Terminei", "aoTerminar"],
    ["ouvindo", "Ouvindo você", "Terminei", "aoTerminar"],
    ["contando", "Enviando em", "Terminei", "aoTerminar"],
    ["parada", null, "🎤 Falar", "aoFalar"],
    ["fechando", "Finalizando…", null, null],
  ]) {
    const m = montar({ ligada: true, fase, segundos: fase === "contando" ? 2 : null });
    if (texto) expect(screen.getByRole("status").textContent).toContain(texto);
    if (nome) {
      fireEvent.click(botao(nome));
      expect(m[acao]).toHaveBeenCalledTimes(1);
    } else expect(screen.getAllByRole("button").length).toBe(1); // só o Desligar voz
    fireEvent.click(botao("Desligar voz"));
    expect(m.aoDesligar).toHaveBeenCalledTimes(1);
    cleanup();
  }
});

test("VC-44: o número da contagem aparece, mas o leitor de tela não conta por cima da pessoa", () => {
  montar({ ligada: true, fase: "contando", segundos: 2 });
  expect(screen.getByText("2").getAttribute("aria-hidden")).toBe("true");
});

test("VC-44: o lembrete dos termos técnicos aparece na entrevista com a voz ligada", () => {
  montar({ ligada: true, fase: "ouvindo" });
  expect(screen.getByText(LEMBRETE_TERMOS)).toBeTruthy();
});

test("VC-45: o aviso do microfone aparece como alerta", () => {
  montar({ ligada: true, aviso: "O microfone está bloqueado." });
  expect(screen.getByRole("alert").textContent).toBe("O microfone está bloqueado.");
});

test("na lista de vagas, ligada só diz que a voz começa com a entrevista; enviando, o Falar fica desligado", () => {
  montar({ ligada: true }, { naEntrevista: false });
  expect(screen.getByText("Voz ligada. Escolha a vaga e a primeira pergunta será falada.")).toBeTruthy();
  expect(botao(/Falar/)).toBeNull();
  cleanup();
  montar({ ligada: true }, { enviando: true });
  expect(botao(/Falar/).disabled).toBe(true);
});
