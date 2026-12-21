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

// Etapa A: o teto de gasto do dia (de todo mundo) e o limite de cada conta.
export class LimiteDoDia extends ErroDaEntrevista {
  constructor() {
    super("as entrevistas de hoje acabaram, volte amanhã");
  }
}

export class LimiteDaConta extends ErroDaEntrevista {
  constructor() {
    super("você já fez as 3 entrevistas de hoje, volte amanhã");
  }
}

// ---- a conta (etapa A) ----

export class PrecisaEntrar extends ErroDaEntrevista {
  constructor() {
    super("entre na sua conta para continuar");
  }
}

// Uma frase só para os dois casos: não conta a quem está testando se o e-mail existe (VC-57).
export class EmailOuSenhaErrados extends ErroDaEntrevista {
  constructor() {
    super("e-mail ou senha incorretos");
  }
}

export class EmailJaUsado extends ErroDaEntrevista {
  constructor() {
    super("já existe uma conta com este e-mail");
  }
}

export class MuitasTentativas extends ErroDaEntrevista {
  constructor() {
    super("muitas tentativas, espere 15 minutos");
  }
}
