// MODEL: o formato de um pedido e de uma resposta, do jeito que a API enxerga.
// Sem rede aqui: quem transforma HTTP de verdade nisto é `servidor.ts`.

export interface Pedido {
  metodo: string; // "GET", "POST"...
  caminho: string; // "/sessoes/<id>/respostas"
  corpo: string; // o texto que veio (JSON ou não: quem confere é o model de pedidos)
  cookie?: string; // o cabeçalho Cookie, do jeito que veio (quem lê é o controller)
}

export interface Resposta {
  status: number; // 200, 201, 400, 401, 404, 409, 429, 500, 503
  corpo: Record<string, unknown>;
  cookie?: string; // o Set-Cookie, quando a pessoa entra ou sai
}
