# ADR 0011: Publicar no Render (site) e no Neon (banco), no plano grátis

- **Status:** rascunho (escrito com apoio do Claude Code; o dono revisa e aceita)
- **Data:** 24/12/2026
- **Etapa:** C do "Ao subir para a web" (publicar)
- **Relacionado:** VC-60 a VC-62, ADR 0003 (backend em Node), ADR 0008 (Postgres e logs), ADR 0010 (login e teto)

## Contexto

O site roda no meu computador. Para outras pessoas usarem, ele precisa de um servidor Node sempre disponível que aguente um pedido de até 2 minutos (a avaliação do fim), de um Postgres e de HTTPS (o cookie de login só deve viajar protegido). Vercel e Netlify ficam de fora: cortam pedidos longos e não guardam as travas na memória entre pedidos.

## Decisão

1. **Render (grátis) para o site e Neon (grátis) para o banco**, os dois na Virgínia (EUA), para o banco ficar perto do servidor. O Render lê o `render.yaml` do repositório, monta (`npm ci --include=dev && npm run build`) e liga (`npm run servidor`). A chave da Anthropic e a URL do banco são coladas no painel, nunca no repositório.
2. **Uma chave só para publicar: `PUBLICADO=sim`.** Ela abre a porta para a internet (`0.0.0.0`), põe `Secure` no cookie e passa a ler o endereço da pessoa do `CF-Connecting-IP`. Sem a chave, tudo fica como no meu computador. Valor torto (`SIM`, `true`) não liga o servidor: um engano aqui abre ou fecha a porta.
3. **O endereço vem do `CF-Connecting-IP`, nunca do `X-Forwarded-For`.** O Render fica atrás da Cloudflare, que escreve o primeiro. O segundo o Render só completa, então quem manda o pedido pode inventar o começo. Isso vem de relatos de usuários, não da documentação do Render: por isso o log marca `semEndereco` quando o cabeçalho falta, e a primeira publicação confere.
4. **Limite por endereço na porta da rua** (no IPv6, conta o bloco da casa, os 4 primeiros grupos: quem tem IPv6 ganha bilhões de endereços e poderia trocar o fim a cada pedido): 5 contas por hora e 20 tentativas de entrar a cada 15 minutos, conferidos antes de ler o pedido. Assim um robô não chega nem na fila do cálculo da senha. Os dois limites são separados: quem já tem conta não paga pelo cadastro dos outros.
5. **Publicado, o banco é obrigatório.** Sem `DATABASE_URL`, o servidor não liga: na memória, o gasto do dia voltaria a zero cada vez que o site dorme, e o teto deixaria de valer. Ao ligar, ele tenta falar com o banco até 3 vezes, porque o Neon também pode estar acordando.
6. **Node 24 no Render** (`.node-version`), o mesmo em que o CI roda a suíte inteira a cada PR. No meu computador uso o 26; os dois passam.

## Consequência

- O harness, as rotas e a tela não mudam. O que muda fica na casca: `src/cli/ajustes.ts` (a chave), `src/api/servidor.ts` (o limite) e o cookie.
- `npm run contas` e `npm run gastos` continuam rodando no meu computador. Para olhar o banco publicado, ponho a `DATABASE_URL` do Neon só no terminal, digitada escondida (`Read-Host -AsSecureString`, para não ficar no histórico): a variável do terminal vale mais que a do `.env`.

## O que se perde (aceito)

- **O site dorme** depois de 15 minutos sem acesso, e o primeiro acesso leva perto de 1 minuto. O Neon também dorme depois de 5 minutos, e a primeira consulta demora um pouco mais.
- **0,1 de CPU e 512 MB:** o cálculo da senha (scrypt, de propósito lento) fica mais lento. A fila de 2 + 20 segura o pico.
- **O Render pode reiniciar a qualquer hora.** Uma avaliação no meio fica sem nota (vai para revisão humana); as entrevistas e as contas estão no banco e não se perdem.
- **Backup:** o plano grátis do Neon só guarda um histórico curto. Não há cópia diária.
- **Um servidor só:** as travas (clique duplo, limites, tentativas) ficam na memória (ADR 0008). Para dois servidores, elas iriam para o banco.

## Plano B

Render pago (não dorme) ou Railway. Preços conferidos na hora de trocar. **Atenção:** o `CF-Connecting-IP` só é confiável atrás da Cloudflare. Numa hospedagem sem ela, quem manda o pedido escolhe esse cabeçalho e escapa do limite: trocar de hospedagem exige rever `enderecoDe` (`src/api/servidor.ts`).

## A medir na primeira publicação

- Endereço público: _a preencher_
- Tempo do primeiro acesso (site dormindo): _a preencher_
- Tempo do login: _a preencher_
- Custo de uma entrevista real: _a preencher_
