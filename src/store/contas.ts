// AS CONTAS (etapa A, VC-48/49/56/58): quem se cadastrou, quem está dentro e quantas entrevistas começou hoje.
// Duas implementações da mesma tomada, como o store das sessões: memória (some ao desligar) e Postgres.
// Aqui só chegam a senha já transformada em hash e a impressão do token, nunca os originais.

import type { Pool } from "pg";
import { BancoIndisponivel } from "./sessoes.ts";

export interface Conta {
  id: number; // só do servidor: nunca sai pela API
  nome: string;
  email: string;
}

export interface Contas {
  criar(nome: string, email: string, senhaGuardada: string): Promise<Conta | null>; // null = o e-mail já tem conta
  porEmail(email: string): Promise<(Conta & { senhaGuardada: string }) | undefined>;
  // Só grava se `senhaConferida` (o hash que acabou de ser conferido) ainda for a senha da conta: uma troca de
  // senha no meio derruba a entrada. Obrigatória: sem ela, não grava. false = não gravou.
  abrirEntrada(contaId: number, impressao: string, venceEm: number, senhaConferida: string): Promise<boolean>;
  contaDaEntrada(impressao: string): Promise<Conta | undefined>; // vencida ou fechada = undefined
  fecharEntrada(impressao: string): Promise<void>;
  usarVez(contaId: number, dia: string, limite: number): Promise<boolean>; // false = já usou todas de hoje
  devolverVez(contaId: number, dia: string): Promise<void>;
  apagarEntradasVencidas(): Promise<number>;
}

export interface ContaListada {
  nome: string;
  email: string;
  criadaEm: number;
  entrevistas: number;
}

// O que o dono faz pelo terminal (VC-49).
export interface ContasDoDono extends Contas {
  listar(): Promise<ContaListada[]>;
  trocarSenha(email: string, senhaGuardada: string): Promise<boolean>; // e derruba quem estava dentro
  apagar(email: string): Promise<boolean>; // a conta, as entradas e as entrevistas dela
}

export function contasNaMemoria(op: { agora?: () => number } = {}): Contas {
  const agora = op.agora ?? Date.now;
  const porEmail = new Map<string, Conta & { senhaGuardada: string }>();
  const porId = new Map<number, Conta>();
  const entradas = new Map<string, { contaId: number; venceEm: number }>();
  const vezes = new Map<number, { dia: string; usadas: number }>();

  return {
    async criar(nome, email, senhaGuardada) {
      if (porEmail.has(email)) return null;
      const conta = { id: porId.size + 1, nome, email };
      porEmail.set(email, { ...conta, senhaGuardada });
      porId.set(conta.id, conta);
      return { ...conta };
    },
    porEmail: async (email) => porEmail.get(email),
    async abrirEntrada(contaId, impressao, venceEm, senhaConferida) {
      const conta = porId.get(contaId);
      if (!conta || typeof senhaConferida !== "string" || senhaConferida === "" || porEmail.get(conta.email)?.senhaGuardada !== senhaConferida) return false;
      entradas.set(impressao, { contaId, venceEm });
      return true;
    },
    async contaDaEntrada(impressao) {
      const e = entradas.get(impressao);
      return e && e.venceEm > agora() ? porId.get(e.contaId) : undefined;
    },
    fecharEntrada: async (impressao) => void entradas.delete(impressao),
    async usarVez(contaId, dia, limite) {
      const v = vezes.get(contaId);
      const usadas = v?.dia === dia ? v.usadas : 0;
      if (usadas >= limite) return false;
      vezes.set(contaId, { dia, usadas: usadas + 1 });
      return true;
    },
    async devolverVez(contaId, dia) {
      const v = vezes.get(contaId);
      if (v?.dia === dia && v.usadas > 0) v.usadas--;
    },
    async apagarEntradasVencidas() {
      let n = 0;
      for (const [k, e] of entradas) if (e.venceEm <= agora()) n += Number(entradas.delete(k));
      return n;
    },
  };
}

export function contasPostgres(pool: Pool, op: { agora?: () => number } = {}): ContasDoDono {
  const agora = op.agora ?? Date.now;
  async function consultar<T extends object>(sql: string, valores: unknown[]) {
    try {
      return await pool.query<T>(sql, valores);
    } catch (e) {
      throw new BancoIndisponivel(e);
    }
  }

  return {
    async criar(nome, email, senhaGuardada) {
      const r = await consultar<Conta>(
        `INSERT INTO contas (nome, email, senha, criada_em) VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO NOTHING RETURNING id, nome, email`,
        [nome, email, senhaGuardada, agora()],
      );
      return r.rows[0] ?? null;
    },
    async porEmail(email) {
      const r = await consultar<Conta & { senhaGuardada: string }>(
        `SELECT id, nome, email, senha AS "senhaGuardada" FROM contas WHERE email = $1`,
        [email],
      );
      return r.rows[0];
    },
    // FOR SHARE segura a linha da conta: ou a entrada é gravada antes da troca de senha (que a apaga), ou
    // espera a troca terminar, vê a senha nova e não grava.
    async abrirEntrada(contaId, impressao, venceEm, senhaConferida) {
      if (typeof senhaConferida !== "string" || senhaConferida === "") return false;
      const r = await consultar(
        `INSERT INTO entradas (impressao, conta_id, vence_em)
         SELECT $1, id, $3 FROM contas WHERE id = $2 AND senha = $4 FOR SHARE`,
        [impressao, contaId, venceEm, senhaConferida],
      );
      return r.rowCount === 1;
    },
    async contaDaEntrada(impressao) {
      const r = await consultar<Conta>(
        `SELECT c.id, c.nome, c.email FROM entradas e JOIN contas c ON c.id = e.conta_id
          WHERE e.impressao = $1 AND e.vence_em > $2`,
        [impressao, agora()],
      );
      return r.rows[0];
    },
    async fecharEntrada(impressao) {
      await consultar("DELETE FROM entradas WHERE impressao = $1", [impressao]);
    },

    // Conferir e contar numa consulta só (VC-58): separadas, 10 pedidos juntos leriam "usou 2" e passariam todos.
    async usarVez(contaId, dia, limite) {
      const r = await consultar(
        `UPDATE contas SET usadas = CASE WHEN dia = $2::date THEN usadas + 1 ELSE 1 END, dia = $2::date
          WHERE id = $1 AND (dia IS DISTINCT FROM $2::date OR usadas < $3)`,
        [contaId, dia, limite],
      );
      return r.rowCount === 1;
    },
    async devolverVez(contaId, dia) {
      await consultar("UPDATE contas SET usadas = usadas - 1 WHERE id = $1 AND dia = $2::date AND usadas > 0", [contaId, dia]);
    },
    async apagarEntradasVencidas() {
      return (await consultar("DELETE FROM entradas WHERE vence_em <= $1", [agora()])).rowCount ?? 0;
    },

    async listar() {
      const r = await consultar<{ nome: string; email: string; criada_em: string; entrevistas: number }>(
        `SELECT c.nome, c.email, c.criada_em, (SELECT count(*)::int FROM sessoes s WHERE s.conta_id = c.id) AS entrevistas
           FROM contas c ORDER BY c.id DESC`,
        [],
      );
      return r.rows.map((l) => ({ nome: l.nome, email: l.email, criadaEm: Number(l.criada_em), entrevistas: l.entrevistas }));
    },
    // Uma transação: ou as duas coisas acontecem, ou nenhuma. São dois comandos, e não um, porque o segundo
    // precisa enxergar uma entrada gravada enquanto o primeiro esperava a linha da conta.
    async trocarSenha(email, senhaGuardada) {
      let cliente;
      try {
        cliente = await pool.connect();
        await cliente.query("BEGIN");
        const r = await cliente.query<{ id: number }>("UPDATE contas SET senha = $2 WHERE email = $1 RETURNING id", [email, senhaGuardada]);
        if (r.rows[0]) await cliente.query("DELETE FROM entradas WHERE conta_id = $1", [r.rows[0].id]);
        await cliente.query("COMMIT");
        cliente.release();
        return r.rowCount === 1;
      } catch (e) {
        cliente?.release(true); // fecha a conexão: o banco desfaz o que ficou pela metade
        throw new BancoIndisponivel(e);
      }
    },
    async apagar(email) {
      const r = await consultar(
        `WITH c AS (DELETE FROM contas WHERE email = $1 RETURNING id),
              s AS (DELETE FROM sessoes WHERE conta_id IN (SELECT id FROM c))
         SELECT id FROM c`,
        [email],
      );
      return r.rowCount === 1;
    },
  };
}
