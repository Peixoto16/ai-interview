---
paths:
  - "src/policy/**"
  - "src/judge/**"
  - "src/orientador/**"
---
# Regra: llm-integration

**Obrigatório:** sim

- Policy, judge e orientador (Fase 10, ADR 0007) são os ÚNICOS lugares que chamam o LLM. Todo o resto é determinístico. O orientador só roda no fim, com nota e sem bandeira, e a saída dele passa pelo verificador em código (VC-34).
- Exceção (ADR 0006): o probe (`src/probe/`, `npm run probe`) também chama o LLM, mas só para MEDIR a API, só com dados de mentira, nunca durante uma entrevista, e a chave nunca vai para a evidência (VC-33).
- Saída do modelo entra como `unknown` e é validada antes de uso. Inválida ou erro de rede → plano B (`fallbackProposal`), nunca erro para o usuário.
- A policy propõe `{nextQuestion, isFollowUp, signals, done}`; esses campos são auto-relato.
- O judge devolve só notas por dimensão (1 a 5) com evidência citada; a nota final é calculada em código.
- Grave as saídas BRUTAS do modelo (propostas e notas) e `modelVersion`/`promptVersion` em cada sessão, para o replay.
- Não mande `temperature`: o modelo recusa com erro 400 (probe de 30/11/2026, ADR 0006). Para reprodutibilidade, grave as saídas brutas (o replay usa elas).
- Janela do entrevistador: papel + vaga + regra de encerramento (sempre); transcrição (por turno, marcada como não confiável). Contadores e regras de nota ficam FORA da janela.
- Antes de usar um recurso novo da API, rode um probe (medir, não supor) e registre em ADR.
- Quem decide algo a partir de uma falha da IA olha o `FalhaDaIA.tipo` (nome fixo), nunca o texto da mensagem.
