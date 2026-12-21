// MODEL: o formato do que ENTRA (os "DTOs" de entrada) e a conferência estrita de cada um.
// O corpo é dado de fora (não confiável): JSON de objeto simples, só com as chaves da lista,
// todas presentes. Chave a mais (ex.: `sessionId`) = recusa (VC-22).

import { conferirNome, conferirEmail, conferirSenha, SENHA_MAX } from "../../conta/regras.ts";

export const LIMITE_RESPOSTA = 4000; // caracteres (VC-23)

export interface ComecarDto {
  vagaId: string;
}

export interface RespostaDto {
  resposta: string;
}

export interface EntrarDto {
  email: string;
  senha: string;
}

export interface CriarContaDto extends EntrarDto {
  nome: string;
}

export type Lido<T> = { ok: true; dado: T } | { ok: false; erro: string };

function lerObjeto(corpo: string, chaves: readonly string[]): Lido<Record<string, unknown>> {
  let dado: unknown;
  try {
    dado = JSON.parse(corpo);
  } catch {
    return { ok: false, erro: "o corpo tem que ser JSON válido" };
  }
  if (dado === null || typeof dado !== "object" || Array.isArray(dado)) return { ok: false, erro: "o corpo tem que ser um objeto JSON" };
  const obj = dado as Record<string, unknown>;
  for (const k of Object.keys(obj)) if (!chaves.includes(k)) return { ok: false, erro: `campo não permitido: ${k.slice(0, 40)}` };
  for (const k of chaves) if (!Object.hasOwn(obj, k)) return { ok: false, erro: `falta o campo: ${k}` };
  return { ok: true, dado: obj };
}

export function lerComecar(corpo: string): Lido<ComecarDto> {
  const r = lerObjeto(corpo, ["vagaId"]);
  if (!r.ok) return r;
  if (typeof r.dado.vagaId !== "string") return { ok: false, erro: "vaga desconhecida" };
  return { ok: true, dado: { vagaId: r.dado.vagaId } };
}

export function lerResposta(corpo: string): Lido<RespostaDto> {
  const r = lerObjeto(corpo, ["resposta"]);
  if (!r.ok) return r;
  const resposta = r.dado.resposta;
  if (typeof resposta !== "string" || resposta.trim() === "") return { ok: false, erro: "a resposta tem que ser um texto não vazio" };
  if (resposta.length > LIMITE_RESPOSTA) return { ok: false, erro: `a resposta passa de ${LIMITE_RESPOSTA} caracteres` };
  return { ok: true, dado: { resposta } };
}

export function lerCriarConta(corpo: string): Lido<CriarContaDto> {
  const r = lerObjeto(corpo, ["nome", "email", "senha"]);
  if (!r.ok) return r;
  const nome = conferirNome(r.dado.nome);
  if (!nome.ok) return nome;
  const email = conferirEmail(r.dado.email);
  if (!email.ok) return email;
  const senha = conferirSenha(r.dado.senha);
  if (!senha.ok) return senha;
  return { ok: true, dado: { nome: nome.valor, email: email.valor, senha: senha.valor } };
}

// Ao entrar, senha curta não é "pedido torto": é só uma senha errada, e conta como tentativa.
export function lerEntrar(corpo: string): Lido<EntrarDto> {
  const r = lerObjeto(corpo, ["email", "senha"]);
  if (!r.ok) return r;
  const email = conferirEmail(r.dado.email);
  if (!email.ok) return email;
  const senha = r.dado.senha;
  if (typeof senha !== "string" || senha.length > SENHA_MAX) return { ok: false, erro: "confira a senha" };
  return { ok: true, dado: { email: email.valor, senha } };
}
