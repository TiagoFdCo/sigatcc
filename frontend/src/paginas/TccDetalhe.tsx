import { useState } from "react";
import { Link, useParams } from "react-router-dom";

import { podeGerirCicloDeVida } from "../api/cicloDeVida";
import { api } from "../api/cliente";
import type { TccDetalhe as Detalhe } from "../api/tipos";
import { useAuth } from "../auth/AuthContext";
import { Alerta } from "../componentes/Alerta";
import { ArquivoTcc } from "../componentes/ArquivoTcc";
import { BaixarComprovante } from "../componentes/BaixarComprovante";
import { CartaoBanca } from "../componentes/CartaoBanca";
import { FormularioPublicacao } from "../componentes/FormularioPublicacao";
import { InativarTcc } from "../componentes/InativarTcc";
import { PainelSituacao } from "../componentes/PainelSituacao";
import { SeloSituacao } from "../componentes/SeloSituacao";
import { TrocarAutor } from "../componentes/TrocarAutor";
import { useCarregar } from "../hooks/useCarregar";
import {
  MODALIDADES,
  MOTIVOS,
  STATUS,
  VISIBILIDADES,
  formatarData,
  formatarDataHora,
  formatarDataPura,
  nomeDoCurso,
} from "../util/rotulos";

/** B9b: detalhe do TCC, historico e mudanca de situacao (B7b); B9c: banca; C1: publicacao; D11: arquivo. */
export function TccDetalhe() {
  const { id = "" } = useParams<{ id: string }>();
  const { podeEditar, usuario } = useAuth();
  const { dados: tcc, setDados, erro, carregando } = useCarregar(() => api<Detalhe>(`/tccs/${id}/`), [id]);
  const [mudando, setMudando] = useState(false);
  const [registrando, setRegistrando] = useState(false);
  const [trocandoAutor, setTrocandoAutor] = useState(false);
  const [inativando, setInativando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  if (carregando) return <p className="carregando">Carregando…</p>;
  if (erro || !tcc) {
    return (
      <div className="pilha">
        <Alerta>{erro?.status === 404 ? "TCC não encontrado." : (erro?.message ?? "Erro ao carregar.")}</Alerta>
        <div>
          <Link to="/tccs" className="botao-secundario">
            Voltar para a lista
          </Link>
        </div>
      </div>
    );
  }

  // C17: o perfil precisa poder editar e o TCC precisa estar no escopo dele
  const podeEditarEste = podeEditar && tcc.pode_editar;
  const gestor = podeGerirCicloDeVida(usuario); // RD10, RBN07, RBN08
  const podeReabrir = gestor && tcc.ativo && (tcc.status === "APRESENTADO" || tcc.status === "APROVADO_POR_PUBLICACAO");
  const podeMudar = (podeEditarEste && tcc.ativo && tcc.status === "EM_DESENVOLVIMENTO") || podeReabrir;
  const podeRegistrarPublicacao =
    podeEditarEste && tcc.ativo && tcc.status === "EM_DESENVOLVIMENTO" && tcc.modalidade === "PUBLICACAO_APROVADA";
  const publicacao = tcc.publicacao;

  // um painel aberto por vez
  function abrir(qual: "publicacao" | "situacao" | "autor" | "inativar") {
    setRegistrando(qual === "publicacao");
    setMudando(qual === "situacao");
    setTrocandoAutor(qual === "autor");
    setInativando(qual === "inativar");
  }

  const dadosTrabalho: [string, string][] = [
    ["Autor", `${tcc.autor_nome} · ${tcc.autor_matricula}`],
    ["Curso", nomeDoCurso(tcc.curso_nome)],
    ["Área de conhecimento", tcc.area_nome],
    ["Orientador", tcc.orientador_nome],
    ["Coorientador", tcc.coorientador_nome ?? "—"],
    ["Modalidade de conclusão", MODALIDADES[tcc.modalidade]],
    ["Visibilidade", VISIBILIDADES[tcc.visibilidade]],
    ["Cadastrado em", formatarData(tcc.data_cadastro)],
  ];
  if (!tcc.ativo) dadosTrabalho.push(["TCC inativo", tcc.motivo_inativacao ?? "—"]);
  if (tcc.motivo_nao_apresentacao) {
    const motivo = MOTIVOS[tcc.motivo_nao_apresentacao];
    dadosTrabalho.push(["Motivo da não apresentação", tcc.motivo_outro ? `${motivo}: ${tcc.motivo_outro}` : motivo]);
  }

  return (
    <div className="pilha">
      <nav aria-label="Trilha" className="trilha">
        <Link to="/tccs">TCCs</Link> <span aria-hidden="true">/</span> Detalhe
      </nav>

      {aviso && <Alerta tom="sucesso">{aviso}</Alerta>}

      <div className="cabecalho-pagina">
        <div className="pilha-pequena detalhe-titulo">
          <div>
            <SeloSituacao status={tcc.status} />
          </div>
          <h1>{tcc.titulo}</h1>
          {tcc.subtitulo && <p className="texto-suave subtitulo">{tcc.subtitulo}</p>}
        </div>
        {(podeEditarEste || (gestor && tcc.ativo)) && (
          <div className="acoes">
            {podeEditarEste && (
              <Link to={`/tccs/${tcc.id}/editar`} className="botao-secundario">
                Editar
              </Link>
            )}
            {podeRegistrarPublicacao && !registrando && (
              <button type="button" className="botao" onClick={() => abrir("publicacao")}>
                Registrar publicação
              </button>
            )}
            {podeMudar && !mudando && (
              <button
                type="button"
                className={podeRegistrarPublicacao ? "botao-secundario" : "botao"}
                onClick={() => abrir("situacao")}
              >
                {podeReabrir ? "Voltar situação" : "Mudar situação"}
              </button>
            )}
            {gestor && tcc.ativo && !trocandoAutor && (
              <button type="button" className="botao-secundario" onClick={() => abrir("autor")}>
                Trocar autor
              </button>
            )}
            {gestor && tcc.ativo && !inativando && (
              <button type="button" className="botao-secundario" onClick={() => abrir("inativar")}>
                Inativar TCC
              </button>
            )}
          </div>
        )}
      </div>

      {registrando && (
        <FormularioPublicacao
          tcc={tcc}
          aoCancelar={() => setRegistrando(false)}
          aoConcluir={(atualizado) => {
            setDados(atualizado);
            setRegistrando(false);
            setAviso("Publicação registrada. O TCC foi aprovado por publicação.");
          }}
        />
      )}

      {mudando && (
        <PainelSituacao
          tcc={tcc}
          podeReabrir={podeReabrir}
          aoCancelar={() => setMudando(false)}
          aoConcluir={(atualizado) => {
            setDados(atualizado);
            setMudando(false);
            setAviso(`Situação alterada para ${STATUS[atualizado.status]}.`);
          }}
        />
      )}

      {trocandoAutor && (
        <TrocarAutor
          tcc={tcc}
          aoCancelar={() => setTrocandoAutor(false)}
          aoConcluir={(atualizado) => {
            setDados(atualizado);
            setTrocandoAutor(false);
            setAviso(`Autor trocado para ${atualizado.autor_nome}.`);
          }}
        />
      )}

      {inativando && (
        <InativarTcc
          tcc={tcc}
          aoCancelar={() => setInativando(false)}
          aoConcluir={(atualizado) => {
            setDados(atualizado);
            setInativando(false);
            setAviso("TCC inativado. O histórico e a auditoria foram mantidos.");
          }}
        />
      )}

      <div className="duas-colunas">
        <div className="coluna-principal">
          <section className="cartao">
            <h2>Dados do trabalho</h2>
            <dl className="lista-dados">
              {dadosTrabalho.map(([rotulo, valor]) => (
                <div key={rotulo}>
                  <dt>{rotulo}</dt>
                  <dd>{valor}</dd>
                </div>
              ))}
            </dl>
          </section>
          {publicacao && (
            <section className="cartao" aria-labelledby="titulo-publicacao">
              <h2 id="titulo-publicacao">Publicação</h2>
              <dl className="lista-dados">
                <div>
                  <dt>Periódico ou evento</dt>
                  <dd>{publicacao.periodico}</dd>
                </div>
                <div>
                  <dt>ISSN ou DOI</dt>
                  <dd>{publicacao.issn_doi}</dd>
                </div>
                <div>
                  <dt>Data de publicação</dt>
                  <dd>{formatarDataPura(publicacao.data_publicacao)}</dd>
                </div>
                {publicacao.tem_comprovante && (
                  <div>
                    <dt>Comprovante</dt>
                    <dd>
                      <BaixarComprovante tccId={tcc.id} />
                    </dd>
                  </div>
                )}
                {publicacao.link_artigo && (
                  <div>
                    <dt>Link do artigo</dt>
                    <dd>
                      <a href={publicacao.link_artigo} target="_blank" rel="noreferrer">
                        {publicacao.link_artigo}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </section>
          )}
          <ArquivoTcc tcc={tcc} usuario={usuario} aoEnviar={setDados} />
          <CartaoBanca tcc={tcc} podeEditar={podeEditarEste} />
        </div>

        <aside className="cartao coluna-lateral">
          <h2>Histórico de situação</h2>
          <ol className="linha-do-tempo">
            {tcc.historico.map((h) => (
              <li key={`${h.status}-${h.data_alteracao}`}>
                <span className="ponto" aria-hidden="true" />
                <div className="pilha-pequena">
                  <strong>{STATUS[h.status]}</strong>
                  <span className="campo-ajuda">
                    {formatarDataHora(h.data_alteracao)} · {h.alterado_por_nome}
                  </span>
                  {h.justificativa && <span>{MOTIVOS[h.justificativa as keyof typeof MOTIVOS] ?? h.justificativa}</span>}
                </div>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </div>
  );
}
