// MODEL: os erros que o SERVICE pode lançar, cada um com um nome.
// O service não sabe o que é "404": ele só diz "sessão não encontrada". Quem traduz o nome do erro
// em código HTTP é o controller. A mensagem é curta, em português, e pode ir para o candidato.

export class ErroDaEntrevista extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = new.target.name;
  }
}

export class VagaDesconhecida extends ErroDaEntrevista {
  constructor() {
    super("vaga desconhecida");
  }
}

export class SessaoNaoEncontrada extends ErroDaEntrevista {
  constructor() {
    super("sessão não encontrada");
  }
}

export class EntrevistaEncerrada extends ErroDaEntrevista {
  constructor() {
    super("a entrevista já terminou");
  }
}

export class SessaoOcupada extends ErroDaEntrevista {
  constructor() {
    super("a resposta anterior ainda está sendo processada");
  }
}

export class ServicoIndisponivel extends ErroDaEntrevista {
  constructor() {
    super("serviço indisponível, tente de novo");
  }
}

export class ServidorCheio extends ErroDaEntrevista {
  constructor() {
    super("servidor cheio, tente de novo mais tarde");
  }
}

// Etapa A. Inexistente e cancelado dão a MESMA frase: quem testa códigos não descobre qual já existiu (VC-48).
export class ConviteInvalido extends ErroDaEntrevista {
  constructor() {
    super("convite inválido");
  }
}

export class ConviteEsgotado extends ErroDaEntrevista {
  constructor() {
    super("este convite já foi usado em todas as entrevistas dele");
  }
}

export class LimiteDoDia extends ErroDaEntrevista {
  constructor() {
    super("as entrevistas de hoje acabaram, volte amanhã");
  }
}
