import { useState, type ChangeEvent, type FormEvent } from "react";
import { Navigate } from "react-router-dom";

import { ErroApi, api } from "../api/cliente";
import {
  corpoDaPessoa,
  FORM_VAZIO,
  formDaPessoa,
  GRUPOS,
  problemasDoForm,
  resumoDaPessoa,
  senhaObrigatoria,
  TIPOS_GERAIS,
  type FormPessoa,
  type Grupo,
  type Pessoa,
} from "../api/pessoasService";
import { avisosDoAluno } from "../api/cadastrosService";
import type { Aluno, Curso } from "../api/tipos";
import { useAuth } from "../auth/AuthContext";
import { Alerta } from "../componentes/Alerta";
import { FormularioSenhaAluno } from "../componentes/FormularioSenhaAluno";
import { useCarregar } from "../hooks/useCarregar";
import { DEPARTAMENTOS } from "../util/rotulos";

type Situacao = "true" | "false" | "";

type PropsFormulario = {
  grupo: Grupo;
  pessoa: Pessoa | null; // null = cadastro
  cursos: Curso[];
  aoSalvar: (mensagem: string) => void;
  aoCancelar: () => void;
};

/** Cadastro e edicao de uma pessoa do grupo escolhido. */
export function FormularioPessoa({ grupo, pessoa, cursos, aoSalvar, aoCancelar }: PropsFormulario) {
  const editando = pessoa !== null;
  const [form, setForm] = useState<FormPessoa>(pessoa ? formDaPessoa(grupo, pessoa) : FORM_VAZIO);
  const [erros, setErros] = useState<Record<string, string>>({});
  const [erroGeral, setErroGeral] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);

  function mudar<K extends keyof FormPessoa>(campo: K, valor: FormPessoa[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
    setErros((e) => {
      const { [campo]: _removido, ...resto } = e;
      return resto;
    });
  }

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const problemas = problemasDoForm(grupo, form, editando);
    setErros(problemas);
    setErroGeral([]);
    if (Object.keys(problemas).length > 0) return;
    setSalvando(true);
    try {
      const corpo = corpoDaPessoa(grupo, form, editando);
      const caminho = editando ? `${GRUPOS[grupo].caminho}${pessoa.id}/` : GRUPOS[grupo].caminho;
      await api(caminho, { metodo: editando ? "PATCH" : "POST", corpo });
      aoSalvar(editando ? `${form.nome_completo.trim()}: dados salvos.` : `${form.nome_completo.trim()} cadastrado.`);
    } catch (e) {
      if (e instanceof ErroApi) {
        const doCampo: Record<string, string> = {};
        for (const [campo, msgs] of Object.entries(e.erros.campos)) {
          const chave = campo === "matricula_institucional" ? "matricula" : campo;
          doCampo[chave] = Array.isArray(msgs) ? msgs.join(" ") : String(msgs);
        }
        setErros(doCampo);
        setErroGeral(e.erros.geral.length ? e.erros.geral : Object.keys(doCampo).length ? [] : [e.message]);
      } else {
        setErroGeral(["Não foi possível salvar."]);
      }
    } finally {
      setSalvando(false);
    }
  }

  const externo = grupo === "usuarios" && form.tipo_usuario === "MEMBRO_EXTERNO";
  const pedeSenha = !editando && !externo;
  const singular = GRUPOS[grupo].singular;

  function campoTexto(
    campo: keyof FormPessoa,
    rotulo: string,
    opcoes: { tipo?: string; ajuda?: string; obrigatorio?: boolean; autoComplete?: string } = {},
  ) {
    const id = `pessoa-${campo}`;
    const erro = erros[campo];
    return (
      <div className="campo">
        <label htmlFor={id}>
          {rotulo}
          {opcoes.obrigatorio !== false && <span className="obrigatorio"> *</span>}
        </label>
        <input
          id={id}
          type={opcoes.tipo ?? "text"}
          autoComplete={opcoes.autoComplete ?? "off"}
          value={form[campo] as string}
          aria-invalid={Boolean(erro)}
          aria-describedby={opcoes.ajuda ? `${id}-ajuda` : undefined}
          onChange={(e: ChangeEvent<HTMLInputElement>) => mudar(campo, e.target.value as never)}
        />
        {opcoes.ajuda && (
          <span id={`${id}-ajuda`} className="campo-ajuda">
            {opcoes.ajuda}
          </span>
        )}
        {erro && <span className="campo-erro">{erro}</span>}
      </div>
    );
  }

  return (
    <form className="cartao pilha" onSubmit={salvar} aria-labelledby="titulo-form-pessoa" noValidate>
      <h2 id="titulo-form-pessoa">{editando ? `Editar ${singular}: ${pessoa.nome_completo}` : `Cadastrar ${singular}`}</h2>

      {erroGeral.length > 0 && (
        <Alerta>
          {erroGeral.map((m) => (
            <div key={m}>{m}</div>
          ))}
        </Alerta>
      )}

      <div className="grade">
        {campoTexto("nome_completo", "Nome completo")}
        {campoTexto("email", "E-mail", { tipo: "email", ajuda: "É o login da pessoa." })}

        {grupo === "usuarios" && !editando && (
          <div className="campo">
            <label htmlFor="pessoa-tipo">
              Perfil<span className="obrigatorio"> *</span>
            </label>
            <select id="pessoa-tipo" value={form.tipo_usuario} onChange={(e) => mudar("tipo_usuario", e.target.value)}>
              {Object.entries(TIPOS_GERAIS).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
          </div>
        )}
        {externo && campoTexto("instituicao_origem", "Instituição de origem")}

        {grupo !== "usuarios" &&
          campoTexto("matricula", grupo === "alunos" ? "Matrícula" : "Matrícula institucional")}
        {grupo !== "usuarios" &&
          campoTexto("cpf", "CPF", {
            obrigatorio: !editando,
            ajuda: editando ? "Deixe em branco para manter o CPF atual (ele não é mostrado, pela LGPD)." : "Só números.",
          })}

        {grupo === "alunos" && (
          <div className="campo">
            <label htmlFor="pessoa-curso">
              Curso<span className="obrigatorio"> *</span>
            </label>
            <select
              id="pessoa-curso"
              value={form.curso}
              aria-invalid={Boolean(erros.curso)}
              onChange={(e) => mudar("curso", e.target.value)}
            >
              <option value="">Escolha…</option>
              {cursos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.rotulo || c.nome}
                </option>
              ))}
            </select>
            {erros.curso && <span className="campo-erro">{erros.curso}</span>}
          </div>
        )}

        {grupo === "docentes" && (
          <div className="campo">
            <label htmlFor="pessoa-departamento">
              Departamento<span className="obrigatorio"> *</span>
            </label>
            <select
              id="pessoa-departamento"
              value={form.departamento}
              aria-invalid={Boolean(erros.departamento)}
              onChange={(e) => mudar("departamento", e.target.value)}
            >
              <option value="">Escolha…</option>
              {Object.entries(DEPARTAMENTOS).map(([valor, rotulo]) => (
                <option key={valor} value={valor}>
                  {rotulo}
                </option>
              ))}
            </select>
            {erros.departamento && <span className="campo-erro">{erros.departamento}</span>}
          </div>
        )}

        {pedeSenha &&
          campoTexto("senha_inicial", "Senha inicial", {
            tipo: "password",
            autoComplete: "new-password",
            obrigatorio: senhaObrigatoria(grupo, form, editando),
            ajuda:
              grupo === "alunos"
                ? "Opcional. 8 caracteres ou mais, com maiúscula, número e símbolo. Passe à pessoa por um canal seguro."
                : "8 caracteres ou mais, com maiúscula, número e símbolo. Passe à pessoa por um canal seguro.",
          })}
      </div>

      {grupo === "docentes" && (
        <div className="pilha-pequena">
          <label className="opcao">
            <input
              type="checkbox"
              checked={form.professor_tcc}
              onChange={(e) => mudar("professor_tcc", e.target.checked)}
            />
            <span className="opcao-texto">Professor de TCC (confirma alunos, muda situação, cadastra externos)</span>
          </label>
          <label className="opcao">
            <input
              type="checkbox"
              checked={form.aceita_orientacoes}
              onChange={(e) => mudar("aceita_orientacoes", e.target.checked)}
            />
            <span className="opcao-texto">Aceita novas orientações</span>
          </label>
        </div>
      )}

      {externo && !editando && (
        <p className="campo-ajuda">O membro externo não tem senha: ele entra pelo link temporário do convite da banca.</p>
      )}

      <div className="acoes">
        <button type="submit" className="botao" disabled={salvando}>
          {salvando ? "Salvando…" : editando ? "Salvar" : "Cadastrar"}
        </button>
        <button type="button" className="botao-secundario" onClick={aoCancelar} disabled={salvando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

/** 4.4 e 4.5 (RAN03, RAN07): o administrador cadastra e mantém as pessoas do sistema. */
export function Pessoas() {
  const { usuario } = useAuth();
  const [grupo, setGrupo] = useState<Grupo>("alunos");
  const [situacao, setSituacao] = useState<Situacao>("true");
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<Pessoa | "nova" | null>(null);
  const [mensagem, setMensagem] = useState("");
  const [erroAcao, setErroAcao] = useState("");
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [definindoSenha, setDefinindoSenha] = useState<Aluno | null>(null);
  const [versao, setVersao] = useState(0);

  const { dados: cursos } = useCarregar(() => api<Curso[]>("/cursos/"), []);
  const { dados, erro, carregando } = useCarregar(
    () =>
      api<Pessoa[]>(GRUPOS[grupo].caminho, {
        params: { ativo: situacao, ...(grupo !== "usuarios" && busca.trim() ? { busca: busca.trim() } : {}) },
      }),
    [grupo, situacao, busca, versao],
  );

  if (usuario && usuario.tipo_usuario !== "ADMINISTRADOR") return <Navigate to="/" replace />;

  const termo = busca.trim().toLowerCase();
  const lista = (dados ?? []).filter(
    (p) =>
      grupo !== "usuarios" ||
      !termo ||
      p.nome_completo.toLowerCase().includes(termo) ||
      (p.email ?? "").toLowerCase().includes(termo),
  );

  function trocarGrupo(novo: Grupo) {
    setGrupo(novo);
    setEditando(null);
    setDefinindoSenha(null);
    setConfirmando(null);
    setMensagem("");
    setErroAcao("");
  }

  async function alternarAtivo(pessoa: Pessoa) {
    const acao = pessoa.ativo ? "desativar" : "reativar";
    setErroAcao("");
    setMensagem("");
    try {
      await api(`${GRUPOS[grupo].caminho}${pessoa.id}/${acao}/`, { metodo: "POST" });
      setMensagem(`${pessoa.nome_completo} ${pessoa.ativo ? "desativado" : "reativado"}.`);
      setConfirmando(null);
      setVersao((v) => v + 1);
    } catch (e) {
      setErroAcao(e instanceof ErroApi ? e.message : "Não foi possível concluir.");
    }
  }

  return (
    <div className="pilha">
      <div className="cabecalho-pagina">
        <div className="pilha-pequena">
          <h1>Pessoas</h1>
          <p className="texto-suave">
            Cadastro de alunos, docentes e das demais contas. Toda mudança fica no log de auditoria. Ninguém é apagado:
            quem sai é desativado e perde o acesso.
          </p>
        </div>
        {editando === null && (
          <button type="button" className="botao" onClick={() => {
              setDefinindoSenha(null);
              setEditando("nova");
            }}>
            Cadastrar {GRUPOS[grupo].singular}
          </button>
        )}
      </div>

      <div className="acoes" role="tablist" aria-label="Grupo de pessoas">
        {(Object.keys(GRUPOS) as Grupo[]).map((g) => (
          <button
            key={g}
            type="button"
            role="tab"
            aria-selected={grupo === g}
            className={grupo === g ? "botao" : "botao-secundario"}
            onClick={() => trocarGrupo(g)}
          >
            {GRUPOS[g].rotulo}
          </button>
        ))}
      </div>

      {mensagem && (
        <Alerta tom="sucesso">
          <span role="status">{mensagem}</span>
        </Alerta>
      )}
      {erroAcao && <Alerta>{erroAcao}</Alerta>}

      {editando !== null && (
        <FormularioPessoa
          key={`${grupo}-${editando === "nova" ? "nova" : editando.id}`}
          grupo={grupo}
          pessoa={editando === "nova" ? null : editando}
          cursos={cursos ?? []}
          aoSalvar={(m) => {
            setMensagem(m);
            setEditando(null);
            setVersao((v) => v + 1);
          }}
          aoCancelar={() => setEditando(null)}
        />
      )}

      {definindoSenha && (
        <FormularioSenhaAluno
          key={definindoSenha.id}
          aluno={definindoSenha}
          aoSalvar={(m) => {
            setMensagem(m);
            setDefinindoSenha(null);
            setVersao((v) => v + 1);
          }}
          aoCancelar={() => setDefinindoSenha(null)}
        />
      )}

      <form className="cartao filtros" role="search" aria-label="Filtrar pessoas" onSubmit={(e) => e.preventDefault()}>
        <div className="campo filtro-busca">
          <label htmlFor="pessoas-busca">{grupo === "usuarios" ? "Nome ou e-mail" : "Nome ou matrícula"}</label>
          <input id="pessoas-busca" type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="pessoas-situacao">Situação</label>
          <select
            id="pessoas-situacao"
            value={situacao}
            onChange={(e) => setSituacao(e.target.value as Situacao)}
          >
            <option value="true">Ativos</option>
            <option value="false">Desativados</option>
            <option value="">Todos</option>
          </select>
        </div>
      </form>

      {erro && <Alerta>{erro.status === 403 ? "Só o administrador gerencia pessoas." : erro.message}</Alerta>}
      {carregando && <p className="carregando">Carregando…</p>}
      {!carregando && !erro && lista.length === 0 && (
        <div className="vazio">Ninguém encontrado com esses filtros.</div>
      )}

      {!carregando && !erro && lista.length > 0 && (
        <div className="tabela-caixa">
          <table className="tabela">
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">E-mail</th>
                <th scope="col">{grupo === "usuarios" ? "Perfil" : "Matrícula"}</th>
                <th scope="col">{grupo === "alunos" ? "Curso" : grupo === "docentes" ? "Departamento" : "Instituição"}</th>
                <th scope="col">Situação</th>
                <th scope="col">
                  <span className="visualmente-oculto">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => {
                const { identificacao, vinculo } = resumoDaPessoa(grupo, p);
                const propria = p.id === usuario?.id;
                return (
                  <tr key={p.id}>
                    <td>{p.nome_completo}</td>
                    <td>{p.email ?? "—"}</td>
                    <td>{identificacao}</td>
                    <td>{vinculo}</td>
                    <td>
                      <span className={p.ativo ? "selo ok" : "selo neu"}>{p.ativo ? "Ativo" : "Desativado"}</span>
                      {grupo === "alunos" &&
                        p.ativo &&
                        avisosDoAluno(p as Aluno).map((aviso) => (
                          <span key={aviso} className="selo pend">
                            {aviso}
                          </span>
                        ))}
                    </td>
                    <td>
                      <div className="acoes">
                        <button type="button" className="link-botao" onClick={() => {
                            setDefinindoSenha(null);
                            setEditando(p);
                          }}>
                          Editar<span className="visualmente-oculto"> {p.nome_completo}</span>
                        </button>
                        {grupo === "alunos" && p.ativo && (
                          <button
                            type="button"
                            className="link-botao"
                            onClick={() => {
                              setEditando(null);
                              setMensagem("");
                              setDefinindoSenha(p as Aluno);
                            }}
                          >
                            {(p as Aluno).tem_senha ? "Redefinir senha" : "Definir senha"}
                            <span className="visualmente-oculto"> {p.nome_completo}</span>
                          </button>
                        )}
                        {confirmando === p.id ? (
                          <>
                            <button type="button" className="link-botao" onClick={() => alternarAtivo(p)}>
                              Confirmar desativação
                            </button>
                            <button type="button" className="link-botao" onClick={() => setConfirmando(null)}>
                              Manter
                            </button>
                          </>
                        ) : p.ativo ? (
                          !propria && (
                            <button type="button" className="link-botao" onClick={() => setConfirmando(p.id)}>
                              Desativar<span className="visualmente-oculto"> {p.nome_completo}</span>
                            </button>
                          )
                        ) : (
                          <button type="button" className="link-botao" onClick={() => alternarAtivo(p)}>
                            Reativar<span className="visualmente-oculto"> {p.nome_completo}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
