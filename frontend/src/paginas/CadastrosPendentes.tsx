import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";

import { ErroApi, api } from "../api/cliente";
import { avisosDoAluno, ehProfessorTcc, FILA_PENDENTES, problemaDoMotivo } from "../api/cadastrosService";
import type { Aluno } from "../api/tipos";
import { useAuth } from "../auth/AuthContext";
import { Alerta } from "../componentes/Alerta";
import { useCarregar } from "../hooks/useCarregar";

/** C2a (RBN61): o Professor de TCC confirma ou recusa o cadastro dos alunos novos. */
export function CadastrosPendentes() {
  const { usuario } = useAuth();
  const [recusando, setRecusando] = useState<Aluno | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erroMotivo, setErroMotivo] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);

  const { dados, erro, carregando, recarregar } = useCarregar(
    () => api<Aluno[]>("/alunos/", { params: FILA_PENDENTES }),
    [],
  );

  if (usuario && !ehProfessorTcc(usuario)) return <Navigate to="/" replace />;

  async function decidir(aluno: Aluno, acao: "confirmar" | "recusar", corpo?: Record<string, unknown>) {
    setOcupado(aluno.id);
    setErroAcao("");
    setMensagem("");
    try {
      await api(`/alunos/${aluno.id}/${acao}/`, { metodo: "POST", corpo });
      setMensagem(
        acao === "confirmar"
          ? `${aluno.nome_completo}: cadastro confirmado.${aluno.tem_senha === false ? " O aluno ainda não tem senha: peça ao administrador para defini-la." : ""}`
          : `${aluno.nome_completo}: cadastro recusado e conta desativada. O motivo ficou na auditoria.`,
      );
      setRecusando(null);
      setMotivo("");
      recarregar();
    } catch (e) {
      setErroAcao(e instanceof ErroApi ? e.message : "Não foi possível concluir.");
    } finally {
      setOcupado(null);
    }
  }

  function enviarRecusa(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const problema = problemaDoMotivo(motivo);
    setErroMotivo(problema);
    if (problema || !recusando) return;
    void decidir(recusando, "recusar", { motivo: motivo.trim() });
  }

  const fila = dados ?? [];

  return (
    <div className="pilha">
      <div className="pilha-pequena">
        <h1>Cadastros aguardando confirmação</h1>
        <p className="texto-suave">
          O aluno só consegue entrar depois que você confirma o cadastro e o administrador define a senha. Recusar
          desativa a conta; o motivo fica no log de auditoria.
        </p>
      </div>

      {mensagem && (
        <Alerta tom="sucesso">
          <span role="status">{mensagem}</span>
        </Alerta>
      )}
      {erroAcao && <Alerta>{erroAcao}</Alerta>}

      {recusando && (
        <form className="cartao pilha" onSubmit={enviarRecusa} aria-labelledby="titulo-recusa" noValidate>
          <h2 id="titulo-recusa">Recusar cadastro: {recusando.nome_completo}</h2>
          <div className="campo">
            <label htmlFor="motivo-recusa">
              Motivo<span className="obrigatorio"> *</span>
            </label>
            <textarea
              id="motivo-recusa"
              rows={3}
              value={motivo}
              aria-invalid={Boolean(erroMotivo)}
              onChange={(e) => {
                setMotivo(e.target.value);
                setErroMotivo("");
              }}
            />
            {erroMotivo && <span className="campo-erro">{erroMotivo}</span>}
          </div>
          <div className="acoes">
            <button type="submit" className="botao" disabled={ocupado !== null}>
              Recusar cadastro
            </button>
            <button
              type="button"
              className="botao-secundario"
              onClick={() => {
                setRecusando(null);
                setMotivo("");
                setErroMotivo("");
              }}
              disabled={ocupado !== null}
            >
              Cancelar
            </button>
          </div>
        </form>
      )}

      {erro && <Alerta>{erro.status === 403 ? "Só o Professor de TCC vê esta fila." : erro.message}</Alerta>}
      {carregando && <p className="carregando">Carregando…</p>}
      {!carregando && !erro && fila.length === 0 && <div className="vazio">Nenhum cadastro aguardando confirmação.</div>}

      {!carregando && !erro && fila.length > 0 && (
        <div className="tabela-caixa">
          <table className="tabela">
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">E-mail</th>
                <th scope="col">Matrícula</th>
                <th scope="col">Curso</th>
                <th scope="col">Situação</th>
                <th scope="col">
                  <span className="visualmente-oculto">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {fila.map((a) => (
                <tr key={a.id}>
                  <td>{a.nome_completo}</td>
                  <td>{a.email ?? "—"}</td>
                  <td>{a.matricula}</td>
                  <td>{a.curso_nome}</td>
                  <td>
                    {avisosDoAluno(a).map((aviso) => (
                      <span key={aviso} className="selo pend">
                        {aviso}
                      </span>
                    ))}
                  </td>
                  <td>
                    <div className="acoes">
                      <button
                        type="button"
                        className="link-botao"
                        disabled={ocupado !== null}
                        onClick={() => void decidir(a, "confirmar")}
                      >
                        Confirmar<span className="visualmente-oculto"> {a.nome_completo}</span>
                      </button>
                      <button
                        type="button"
                        className="link-botao"
                        disabled={ocupado !== null}
                        onClick={() => {
                          setRecusando(a);
                          setMotivo("");
                          setErroMotivo("");
                        }}
                      >
                        Recusar<span className="visualmente-oculto"> {a.nome_completo}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
