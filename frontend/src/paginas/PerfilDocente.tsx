import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";

import { ErroApi, api } from "../api/cliente";
import type { ErrosFormulario } from "../api/erros";
import type { Area, PerfilDocente as Perfil } from "../api/tipos";
import { useAuth } from "../auth/AuthContext";
import { Alerta } from "../componentes/Alerta";
import { useCarregar } from "../hooks/useCarregar";
import { DEPARTAMENTOS } from "../util/rotulos";

type Props = {
  perfil: Perfil;
  areas: Area[];
  aoSalvar: (atualizado: Perfil) => void;
};

/** O que vai no PATCH: so o que mudou (o back-end grava um log por campo alterado). */
export function mudancasDoPerfil(
  perfil: Pick<Perfil, "areas_interesse" | "aceita_orientacoes">,
  escolhidas: string[],
  aceita: boolean,
): { areas_interesse?: string[]; aceita_orientacoes?: boolean } {
  const salvas = perfil.areas_interesse.map((a) => a.id);
  const mudouAreas = escolhidas.length !== salvas.length || escolhidas.some((id) => !salvas.includes(id));
  const mudancas: { areas_interesse?: string[]; aceita_orientacoes?: boolean } = {};
  if (mudouAreas) mudancas.areas_interesse = escolhidas;
  if (aceita !== perfil.aceita_orientacoes) mudancas.aceita_orientacoes = aceita;
  return mudancas;
}

/** C2b (4.3): areas de interesse do docente e se aceita novas orientacoes (RBN45, RD03). */
function FormularioInteresse({ perfil, areas, aoSalvar }: Props) {
  const [escolhidas, setEscolhidas] = useState<string[]>(perfil.areas_interesse.map((a) => a.id));
  const [aceita, setAceita] = useState<boolean>(perfil.aceita_orientacoes);
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erros, setErros] = useState<ErrosFormulario | null>(null);

  const mudancas = mudancasDoPerfil(perfil, escolhidas, aceita);
  const mudou = Object.keys(mudancas).length > 0;
  const semArea = escolhidas.length === 0;

  function alternar(id: string) {
    setSalvo(false);
    setEscolhidas((atuais) => (atuais.includes(id) ? atuais.filter((x) => x !== id) : [...atuais, id]));
  }

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!mudou || semArea) return;
    setSalvando(true);
    setSalvo(false);
    setErros(null);
    try {
      const atualizado = await api<Perfil>("/docentes/meu-perfil/", { metodo: "PATCH", corpo: mudancas });
      aoSalvar(atualizado);
      setSalvo(true);
    } catch (e) {
      setErros(e instanceof ErroApi ? e.erros : { geral: ["Não foi possível salvar."], campos: {} });
    } finally {
      setSalvando(false);
    }
  }

  const mensagens = erros ? [...erros.geral, ...Object.values(erros.campos)] : [];

  return (
    <form className="cartao pilha" onSubmit={salvar} aria-labelledby="titulo-interesse">
      <div className="pilha-pequena">
        <h2 id="titulo-interesse">Orientação e áreas de interesse</h2>
        <p className="texto-suave">
          As áreas marcadas aparecem para os alunos na busca de orientador. Marque ao menos uma.
        </p>
      </div>

      {mensagens.length > 0 && (
        <Alerta>
          {mensagens.map((m) => (
            <div key={m}>{m}</div>
          ))}
        </Alerta>
      )}
      {salvo && <Alerta tom="sucesso">Perfil salvo.</Alerta>}

      <label className="opcao">
        <input
          type="checkbox"
          checked={aceita}
          onChange={(e) => {
            setSalvo(false);
            setAceita(e.target.checked);
          }}
        />
        <span className="opcao-texto">Aceito novas orientações</span>
      </label>
      <span className="campo-ajuda">
        Desmarcado, você continua na busca, mas os alunos veem que não está aceitando novos orientandos.
      </span>

      {areas.length === 0 ? (
        <p className="texto-suave">Ainda não há áreas cadastradas.</p>
      ) : (
        <fieldset className="grade">
          <legend className="visualmente-oculto">Áreas de conhecimento</legend>
          {areas.map((area) => (
            <label key={area.id} className="opcao">
              <input type="checkbox" checked={escolhidas.includes(area.id)} onChange={() => alternar(area.id)} />
              <span className="opcao-texto">{area.nome}</span>
            </label>
          ))}
        </fieldset>
      )}

      {semArea && (
        <span className="campo-ajuda" role="status">
          Escolha ao menos uma área para salvar.
        </span>
      )}

      <div className="acoes">
        <button type="submit" className="botao" disabled={!mudou || semArea || salvando}>
          {salvando ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

/** C2b (4.3): "Meu perfil" do docente. */
export function PerfilDocente() {
  const { usuario } = useAuth();
  const { dados, setDados, erro, carregando } = useCarregar(async () => {
    const [perfil, areas] = await Promise.all([api<Perfil>("/docentes/meu-perfil/"), api<Area[]>("/areas/")]);
    return { perfil, areas };
  }, []);

  if (usuario && usuario.tipo_usuario !== "DOCENTE") return <Navigate to="/" replace />;
  if (carregando) return <p className="carregando">Carregando…</p>;
  if (erro || !dados) return <Alerta>{erro?.message ?? "Erro ao carregar o perfil."}</Alerta>;

  const { perfil, areas } = dados;
  const dadosDocente: [string, string][] = [
    ["Nome", perfil.nome_completo],
    ["E-mail", perfil.email],
    ["Departamento", perfil.departamento ? (DEPARTAMENTOS[perfil.departamento] ?? perfil.departamento) : "—"],
    ["Professor de TCC", perfil.professor_tcc ? "Sim" : "Não"],
  ];

  return (
    <div className="pilha">
      <div className="cabecalho-pagina">
        <div className="pilha-pequena">
          <h1>Meu perfil</h1>
          <p className="texto-suave">Seus dados e o que os alunos veem quando procuram um orientador.</p>
        </div>
      </div>

      <div className="duas-colunas">
        <div className="coluna-principal">
          <FormularioInteresse
            perfil={perfil}
            areas={areas}
            aoSalvar={(atualizado) => setDados({ perfil: atualizado, areas })}
          />
        </div>

        <aside className="cartao coluna-lateral" aria-labelledby="titulo-dados-docente">
          <h2 id="titulo-dados-docente">Meus dados</h2>
          <dl className="lista-dados">
            {dadosDocente.map(([rotulo, valor]) => (
              <div key={rotulo}>
                <dt>{rotulo}</dt>
                <dd>{valor}</dd>
              </div>
            ))}
          </dl>
          <p className="campo-ajuda">Para corrigir esses dados, procure a administração.</p>
        </aside>
      </div>
    </div>
  );
}
