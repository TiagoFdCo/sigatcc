import { useState, type FormEvent } from "react";

import { ErroApi, api } from "../api/cliente";
import { problemaDaSenha } from "../api/cadastrosService";
import type { Aluno } from "../api/tipos";
import { Alerta } from "./Alerta";

type Props = {
  aluno: Aluno;
  aoSalvar: (mensagem: string) => void;
  aoCancelar: () => void;
};

/** C2a: o administrador define (ou redefine) a senha do aluno; so assim ele consegue entrar. */
export function FormularioSenhaAluno({ aluno, aoSalvar, aoCancelar }: Props) {
  const [senha, setSenha] = useState("");
  const [repeticao, setRepeticao] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const redefinindo = aluno.tem_senha === true;

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const problema = problemaDaSenha(senha, repeticao);
    setErro(problema);
    if (problema) return;
    setSalvando(true);
    try {
      await api(`/alunos/${aluno.id}/senha/`, { metodo: "POST", corpo: { senha } });
      aoSalvar(`${aluno.nome_completo}: senha ${redefinindo ? "redefinida" : "definida"}. Passe-a à pessoa por um canal seguro.`);
    } catch (e) {
      setErro(
        e instanceof ErroApi
          ? (e.erros.campos.senha ? [e.erros.campos.senha].flat().join(" ") : e.message)
          : "Não foi possível salvar.",
      );
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form className="cartao pilha" onSubmit={salvar} aria-labelledby="titulo-form-senha" noValidate>
      <h2 id="titulo-form-senha">
        {redefinindo ? "Redefinir" : "Definir"} senha: {aluno.nome_completo}
      </h2>
      {erro && <Alerta>{erro}</Alerta>}
      <div className="grade">
        <div className="campo">
          <label htmlFor="senha-aluno">
            Nova senha<span className="obrigatorio"> *</span>
          </label>
          <input
            id="senha-aluno"
            type="password"
            autoComplete="new-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            aria-describedby="senha-aluno-ajuda"
          />
          <span id="senha-aluno-ajuda" className="campo-ajuda">
            8 caracteres ou mais, com maiúscula, número e símbolo.
          </span>
        </div>
        <div className="campo">
          <label htmlFor="senha-aluno-repeticao">
            Repita a senha<span className="obrigatorio"> *</span>
          </label>
          <input
            id="senha-aluno-repeticao"
            type="password"
            autoComplete="new-password"
            value={repeticao}
            onChange={(e) => setRepeticao(e.target.value)}
          />
        </div>
      </div>
      <div className="acoes">
        <button type="submit" className="botao" disabled={salvando}>
          {salvando ? "Salvando…" : redefinindo ? "Redefinir senha" : "Definir senha"}
        </button>
        <button type="button" className="botao-secundario" onClick={aoCancelar} disabled={salvando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
