# ADR 0009: Usar a voz do próprio navegador na entrevista

- **Status:** rascunho, medido no Chrome; o dono decidiu seguir (escrito com apoio do Claude Code; o dono revisa e aceita)
- **Data:** 18/12/2026
- **Relacionado:** VC-08, VC-15, VC-28, VC-30, ADR 0005 (tela em React)
- **Como medir:** [`docs/probe-voz/index.html`](../probe-voz/index.html)

## Contexto

A entrevista hoje é só por texto. A ideia é virar conversa: a IA fala a pergunta, a pessoa responde falando. Para isso faltam duas peças, uma que transforma texto em fala e outra que transforma fala em texto.

## Decisão

1. Usar as duas peças que já vêm no navegador (`speechSynthesis` e `SpeechRecognition`). Sem dependência, chave ou custo novo.
2. A voz é opcional e começa desligada. Digitar continua sempre funcionando.
3. O que a pessoa fala vira texto no campo de resposta e segue o mesmo caminho do texto digitado. A transcrição é dado não confiável, como qualquer resposta.
4. O nosso site não grava nem recebe o áudio.
5. No Chrome, a voz é a "Microsoft Daniel". No Edge, as vozes "Natural" vêm antes.
6. Se a rede cair no meio da fala, a tela guarda o que já foi dito e reabre o microfone sozinha.
7. A tela lembra de conferir os termos técnicos antes de enviar, porque a escuta erra alguns.

## Evidência

Teste de 18/12/2026 no Chrome 159 (Windows), lendo duas vezes a mesma frase. O Edge não foi testado.

| Pergunta | Resultado no Chrome |
|---|---|
| A IA fala? | Sim. O dono ouviu as vozes e preferiu a "Microsoft Daniel": não é das melhores, mas serve |
| "Kafka" | Certo em 2 de 2 |
| "deploy" | Certo em 1 de 2 (na outra, "deploide") |
| "PostgreSQL" | Errado em 2 de 2 ("post-ger SQL", "portgras SQL") |
| "cache" | Errado em 2 de 2 ("Cash") |
| O texto aparece enquanto a pessoa fala? | Sim, palavra por palavra |
| Parar funciona? | Sim, a escuta fechou em 0,1 s. Nesse caso o texto final já tinha chegado, então não prova que nunca chega texto atrasado |
| Depois de quanto silêncio a escuta encerra sozinha? | Não medido: na segunda vez ela caiu antes, com `error network`, 12 s depois de abrir e no meio da fala |

São só duas leituras, de uma pessoa, num microfone. Serve para mostrar os problemas que existem, não para dizer a taxa de acerto.

## Consequência

- O navegador pode mandar o áudio para a empresa dele (como Google ou Microsoft). A tela precisa avisar antes de a pessoa ligar a voz.
- A qualidade depende do navegador. Onde não houver escuta (o Firefox, por exemplo), a pessoa digita.
- Se a qualidade não servir, o plano B é um serviço pago de voz, chamado pelo nosso servidor, com a chave só lá.
- Ainda não testado: Edge com microfone, Chrome no celular (pode repetir palavras no modo contínuo) e leitor de tela (NVDA), que pode falar por cima da entrevistadora. Melhorias de teclado e leitor de tela ficam para depois.
