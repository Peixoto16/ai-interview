// TELA · conta: Entrar ou Criar conta (VC-53). Os campos não passam pelo estado: são lidos só na hora de
// enviar. Assim a senha não fica guardada na loja. O `preventDefault` impede o navegador de mandar o
// formulário do jeito antigo (os campos no endereço da página).

import { Cabecalho } from "../componentes/cabecalho.jsx";
import { Aviso } from "../componentes/aviso.jsx";
import { AVISO_DADOS, NOME_MAX, EMAIL_MAX, SENHA_MIN, SENHA_MAX } from "../dominio/conta.js";

/** @typedef {import("../estado/loja.js").Estado} Estado */

/**
 * @param {{
 *   estado: Estado,
 *   aoEntrar: (dados: { email: string, senha: string }) => void,
 *   aoCriar: (dados: { nome: string, email: string, senha: string }) => void,
 *   aoTrocarModo: () => void,
 *   aoTrocarTema: () => void,
 * }} props
 */
export function ContaTela({ estado, aoEntrar, aoCriar, aoTrocarModo, aoTrocarTema }) {
  const criando = estado.modoDaConta === "criar";

  /** @param {import("react").FormEvent<HTMLFormElement>} e */
  function enviar(e) {
    e.preventDefault();
    const campos = new FormData(e.currentTarget);
    const ler = (/** @type {string} */ nome) => String(campos.get(nome) ?? "");
    const dados = { email: ler("email"), senha: ler("senha") };
    if (criando) aoCriar({ nome: ler("nome"), ...dados });
    else aoEntrar(dados);
  }

  return (
    <main className="pagina">
      <Cabecalho titulo="AI Interview" subtitulo="entrevista com IA" tema={estado.tema} aoTrocarTema={aoTrocarTema} />
      {estado.erro && <Aviso texto={estado.erro} />}
      <h2>{criando ? "Criar conta" : "Entrar"}</h2>
      <p className="sub">{criando ? "Leva menos de um minuto." : "Entre para fazer a sua entrevista."}</p>
      <form className="conta" onSubmit={enviar}>
        {criando && (
          <label className="conta__campo" key="nome">
            <span className="conta__rotulo">Nome</span>
            <input className="campo conta__entrada" name="nome" type="text" autoComplete="name" maxLength={NOME_MAX} required autoFocus />
          </label>
        )}
        <label className="conta__campo" key="email">
          <span className="conta__rotulo">E-mail</span>
          <input className="campo conta__entrada" name="email" type="email" autoComplete="email" maxLength={EMAIL_MAX} required autoFocus={!criando} />
        </label>
        <div className="conta__campo" key="senha">
          <label className="conta__rotulo" htmlFor="senha">
            Senha
          </label>
          <input
            className="campo conta__entrada"
            id="senha"
            name="senha"
            type="password"
            autoComplete={criando ? "new-password" : "current-password"}
            minLength={criando ? SENHA_MIN : undefined}
            maxLength={SENHA_MAX}
            aria-describedby={criando ? "dica-senha" : undefined}
            required
          />
          {criando && (
            <small className="conta__dica" id="dica-senha">
              {`Pelo menos ${SENHA_MIN} caracteres.`}
            </small>
          )}
        </div>
        <div className="conta__acoes">
          <button type="submit" className="botao" disabled={estado.enviando}>
            {criando ? "Criar conta" : "Entrar"}
          </button>
          <button type="button" className="botao botao--secundario" onClick={aoTrocarModo}>
            {criando ? "Já tenho conta" : "Ainda não tenho conta"}
          </button>
        </div>
        {criando && <p className="sub">{AVISO_DADOS}</p>}
      </form>
    </main>
  );
}
