// O CONTRATO de uma chamada à IA: o que vai (o pedido) e o que volta.
// O resto do sistema só conhece este tipo, nunca o SDK. Assim os testes usam um "Claude falso"
// (sem rede, sem custo, sempre igual) e trocar de modelo não mexe em nada fora de `claude.ts`.

export interface LlmRequest {
  system: string; // o papel e as regras (fixo entre os turnos)
  user: string; // a vaga e a conversa até agora (muda a cada turno)
  schema: Record<string, unknown>; // o formato JSON que a resposta tem que ter
  maxTokens: number;
  signal?: AbortSignal; // o "botão de desligar": quem chama aperta quando o prazo estoura (VC-14)
}

// Quantos tokens (pedaços de palavra) a chamada usou: é por eles que a Anthropic cobra (VC-51).
export interface Uso {
  entrada: number;
  saida: number;
}

export interface LlmResposta {
  saida: unknown; // `unknown` de propósito: só passa a ter forma depois de conferido
  modelo: string; // o modelo que RESPONDEU (vem na resposta, não no pedido) (VC-17)
  uso?: Uso; // ausente = não deu para saber (nunca inventar)
}

export type LlmCall = (req: LlmRequest) => Promise<LlmResposta>;

// O TIPO da falha, com nome fixo: quem decide algo olha o tipo, nunca o texto da mensagem
// (a mensagem pode ser reescrita; o tipo não).
export type TipoFalha = "recusa" | "cortada" | "vazia" | "nao-json" | "outra";

// Falha da IA que carrega o que ela mandou de verdade (recusa, texto quebrado...), para gravar (VC-17).
export class FalhaDaIA extends Error {
  readonly bruto: string;
  readonly tipo: TipoFalha;
  readonly uso?: Uso; // resposta que não serviu também é cobrada (VC-51)
  constructor(motivo: string, bruto: string, tipo: TipoFalha = "outra", uso?: Uso) {
    super(motivo);
    this.name = "FalhaDaIA";
    this.bruto = bruto;
    this.tipo = tipo;
    this.uso = uso;
  }
}
