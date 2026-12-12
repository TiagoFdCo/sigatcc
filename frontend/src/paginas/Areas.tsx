import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";

import { ErroApi, api } from "../api/cliente";
import { problemaDaArea } from "../api/cadastrosService";
import type { Area } from "../api/tipos";
import { useAuth } from "../auth/AuthContext";
import { Alerta } from "../componentes/Alerta";
import { useCarregar } from "../hooks/useCarregar";

/** RBN57: o administrador cadastra as áreas de conhecimento usadas nos perfis e nos TCCs. */
export function Areas() {
  const { usuario } = useAuth();
  const [nome, setNome] = useState("");
  const [erroNome, setErroNome] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [salvando, setSalvando] = useState(false);
  const { dados, erro, carregando, recarregar } = useCarregar(() => api<Area[]>("/areas/"), []);

  if (usuario && usuario.tipo_usuario !== "ADMINISTRADOR") return <Navigate to="/" replace />;

  async function adicionar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const problema = problemaDaArea(nome);
    setErroNome(problema);
    setMensagem("");
    if (problema) return;
    setSalvando(true);
    try {
      await api("/areas/", { metodo: "POST", corpo: { nome: nome.trim() } });
      setMensagem(`Área "${nome.trim()}" cadastrada.`);
      setNome("");
      recarregar();
    } catch (e) {
      setErroNome(e instanceof ErroApi ? (e.erros.campos.nome ? [e.erros.campos.nome].flat().join(" ") : e.message) : "Não foi possível salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="pilha">
      <div className="pilha-pequena">
        <h1>Áreas de conhecimento</h1>
        <p className="texto-suave">As áreas aparecem na escolha de interesses dos docentes e alunos e no cadastro do TCC.</p>
      </div>

      {mensagem && (
        <Alerta tom="sucesso">
          <span role="status">{mensagem}</span>
        </Alerta>
      )}

      <form className="cartao pilha" onSubmit={adicionar} aria-labelledby="titulo-nova-area" noValidate>
        <h2 id="titulo-nova-area">Nova área</h2>
        <div className="campo">
          <label htmlFor="area-nome">
            Nome<span className="obrigatorio"> *</span>
          </label>
          <input
            id="area-nome"
            type="text"
            value={nome}
            aria-invalid={Boolean(erroNome)}
            onChange={(e) => {
              setNome(e.target.value);
              setErroNome("");
            }}
          />
          {erroNome && <span className="campo-erro">{erroNome}</span>}
        </div>
        <div className="acoes">
          <button type="submit" className="botao" disabled={salvando}>
            {salvando ? "Salvando…" : "Cadastrar área"}
          </button>
        </div>
      </form>

      {erro && <Alerta>{erro.message}</Alerta>}
      {carregando && <p className="carregando">Carregando…</p>}
      {!carregando && !erro && (dados ?? []).length === 0 && <div className="vazio">Nenhuma área cadastrada.</div>}
      {!carregando && !erro && (dados ?? []).length > 0 && (
        <ul className="cartao pilha-pequena">
          {(dados ?? []).map((a) => (
            <li key={a.id}>{a.nome}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
