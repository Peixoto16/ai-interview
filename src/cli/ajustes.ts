// AS CONFIGURAÇÕES DO DONO (etapa A): lê o que está no .env e o que foi digitado no comando.
// Funções puras. A regra é falhar fechado: valor estranho é erro com explicação, nunca "sem limite".

const PADRAO_USD = "1";
const MAXIMO_USD = 100; // um zero a mais por engano não vira uma conta de mil dólares

// VC-50/51: "0.50" → 500000 micro-dólares.
export function lerTetoMicro(texto: string | undefined): number {
  const t = texto ?? PADRAO_USD;
  const usd = /^\d{1,3}(\.\d{1,6})?$/.test(t) ? Number(t) : NaN;
  const micro = Math.round(usd * 1_000_000);
  if (!(micro >= 1 && usd <= MAXIMO_USD)) {
    throw new Error(`TETO_DIARIO_USD inválido no .env: use um valor em dólares, com ponto, acima de 0 e até ${MAXIMO_USD} (ex.: 0.50)`);
  }
  return micro;
}

// VC-47: só uma escolha escrita por extenso dispensa o convite.
export function exigeConvite(env: { SEM_CONVITE?: string; DATABASE_URL?: string }): boolean {
  if (env.SEM_CONVITE === "sim") return false;
  if (env.SEM_CONVITE) throw new Error("SEM_CONVITE só aceita o valor sim. Para exigir convite, apague a linha.");
  if (!env.DATABASE_URL) {
    throw new Error(
      "Os convites ficam no banco, e falta a DATABASE_URL no .env (veja o .env.example e suba com: docker compose up -d).\n" +
        "Para usar só no seu computador, sem banco e sem convite, ligue com SEM_CONVITE=sim.",
    );
  }
  return true;
}

export type ComandoDeConvites =
  | { acao: "listar" }
  | { acao: "criar"; nome: string; limite: number }
  | { acao: "cancelar"; id: number }
  | { acao: "ajuda" };

const inteiro = (t: string, maximo: number) => (/^\d{1,10}$/.test(t) && Number(t) >= 1 && Number(t) <= maximo ? Number(t) : null);
const MAIOR_ID = 2_147_483_647; // o maior número que a coluna do banco aceita

export function interpretarConvites(args: string[]): ComandoDeConvites {
  const [acao, ...resto] = args;
  if (acao === undefined) return { acao: "listar" };
  if (acao === "criar" && resto.length === 2) {
    const limite = inteiro(resto[1], 9999); // a faixa certa (1 a 50) é conferida ao criar, com a explicação
    if (limite !== null) return { acao: "criar", nome: resto[0], limite };
  }
  if (acao === "cancelar" && resto.length === 1) {
    const id = inteiro(resto[0], MAIOR_ID);
    if (id !== null) return { acao: "cancelar", id };
  }
  return { acao: "ajuda" };
}
