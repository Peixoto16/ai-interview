// CONSULTAS DO DONO (etapa B, VC-40): ler as entrevistas guardadas no banco, para analisar.
// Diferente do store das rotas, aqui o vencimento (VC-25) NÃO vale: a tela não vê mais a sessão
// vencida, mas o dono vê, até a retenção de 30 dias (VC-37) apagar. Só leitura; parâmetros sempre.

import type { Pool } from "pg";
import type { SessaoGuardada } from "./sessoes.ts";
import { UUID } from "./postgres.ts"; // a mesma regra de "parece um id nosso" do store

export interface ResumoSessao {
  id: string;
  vagaId: string;
  atualizadaEm: number;
  encerrada: boolean;
  perguntas: number;
  nota: number | null;
}


export async function listarSessoes(pool: Pool, limite = 20): Promise<ResumoSessao[]> {
  const r = await pool.query<{ id: string; vaga_id: string; atualizada_em: string; encerrada: boolean; perguntas: number; nota: number | null }>(
    "SELECT id, vaga_id, atualizada_em, encerrada, perguntas, nota FROM sessoes ORDER BY atualizada_em DESC, id LIMIT $1",
    [limite],
  );
  return r.rows.map((l) => ({
    id: l.id,
    vagaId: l.vaga_id,
    atualizadaEm: Number(l.atualizada_em),
    encerrada: l.encerrada,
    perguntas: l.perguntas,
    nota: l.nota,
  }));
}

export async function lerSessao(pool: Pool, id: string): Promise<SessaoGuardada | undefined> {
  if (!UUID.test(id)) return undefined;
  const r = await pool.query<{ vaga_id: string; sessao: string; registro: string }>(
    "SELECT vaga_id, sessao, registro FROM sessoes WHERE id = $1",
    [id],
  );
  const l = r.rows[0];
  return l && { id, vagaId: l.vaga_id, sessao: JSON.parse(l.sessao), registro: JSON.parse(l.registro) };
}
