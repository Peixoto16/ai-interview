// O LOG DO SERVIDOR (etapa B, VC-39): uma câmera sem som.
//
// Mostra O QUE aconteceu (um pedido chegou, um turno foi dado, a entrevista acabou, deu erro), em uma
// linha JSON por acontecimento, e nunca O QUE o candidato escreveu. Por isso o registrador só aceita
// valores simples: texto curto (cortado em 200), número, sim/não ou vazio. Objeto e lista são
// descartados: assim não dá para "pendurar" a sessão inteira num evento sem querer.
//
// Quem chama escolhe os campos; as regras de quais campos existem estão nos testes (test/log.test.ts).

export type Valor = string | number | boolean | null;
export type Evento = { evento: "pedido" | "turno" | "fim" | "gasto" | "erro" | "aviso" } & Record<string, Valor>;
export type Registrar = (e: Evento) => void;

const LIMITE_TEXTO = 200;

export function criarRegistrador(
  escrever: (linha: string) => void = (l) => process.stdout.write(l + "\n"),
  agora: () => Date = () => new Date(),
): Registrar {
  return (e) => {
    const linha: Record<string, Valor> = { t: agora().toISOString() };
    for (const [k, v] of Object.entries(e)) {
      if (typeof v === "string") linha[k] = v.slice(0, LIMITE_TEXTO);
      else if (typeof v === "number" || typeof v === "boolean" || v === null) linha[k] = v;
      // qualquer outra coisa (objeto, lista, função) fica de fora
    }
    escrever(JSON.stringify(linha));
  };
}

// Não registra nada (o padrão quando ninguém liga o log, como nos testes antigos).
export const semRegistro: Registrar = () => {};

// Um erro vira só NOME e CÓDIGO. A mensagem pode ter endereço do banco, senha ou texto do pedido.
const codigoDe = (e: unknown): string | null =>
  e !== null && typeof e === "object" && typeof (e as { code?: unknown }).code === "string" ? (e as { code: string }).code : null;

export function eventoDeErro(onde: string, e: unknown): Evento {
  const nome = e instanceof Error ? e.name : "desconhecido";
  // O código pode estar no próprio erro ou no erro de dentro (cause): o BancoIndisponivel guarda o do `pg`.
  const codigo = codigoDe(e) ?? (e instanceof Error ? codigoDe(e.cause) : null);
  return { evento: "erro", onde, nome, codigo };
}
