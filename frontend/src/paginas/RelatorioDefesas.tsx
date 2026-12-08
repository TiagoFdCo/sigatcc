import { Fragment, useEffect, useMemo, useState, type ChangeEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { api, ErroApi, salvarArquivo } from "../api/cliente";
import {
  anoAtual,
  exportarRelatorioDefesas,
  formatarDiaCabecalho,
  formatarHorarioIso,
  formatarMesRotulo,
  getRelatorioDefesas,
  intervaloMesAtual,
  listarAnosRelatorio,
  listarSemestresRelatorio,
  mesAtual,
  semestreAtual,
  siglaDoCurso,
  type FiltrosRelatorioDefesas,
  type FormatoExportacao,
  type RelatorioDefesas as DadosRelatorioDefesas,
  type SituacaoDefesa,
  type TipoPeriodoRelatorio,
} from "../api/relatorioDefesasService";
import type { Curso } from "../api/tipos";
import { useAuth } from "../auth/AuthContext";
import { Alerta } from "../componentes/Alerta";
import { rotaInicial } from "../util/rotas";
import { formatarDataPura, nomeDoCurso } from "../util/rotulos";

// Mesma regra do backend (PainelDeGestao): docente, secretaria e administrador.
const PERFIS_DO_RELATORIO: string[] = ["DOCENTE", "SECRETARIA", "ADMINISTRADOR"];

const OPCOES_PERIODO: { valor: TipoPeriodoRelatorio; rotulo: string }[] = [
  { valor: "MES", rotulo: "Mês" },
  { valor: "SEMESTRE", rotulo: "Semestre" },
  { valor: "ANO", rotulo: "Ano" },
  { valor: "INTERVALO", rotulo: "Intervalo" },
];

function lerSituacao(valor: string | null): "" | SituacaoDefesa {
  if (valor === "REALIZADA" || valor === "AGENDADA") return valor;
  return "";
}

function resolverTipoPeriodo(params: URLSearchParams): TipoPeriodoRelatorio {
  const modo = params.get("modo");
  if (modo === "INTERVALO" || params.has("de") || params.has("ate")) return "INTERVALO";
  if (modo === "MES" || params.has("mes")) return "MES";
  if (modo === "ANO" || params.has("ano")) return "ANO";
  return "SEMESTRE";
}

function IconeDownload() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 4v11M7 10l5 5 5-5M5 20h14"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** D1 (8.5) + D5 (10.5): Relatorio de defesas realizadas e agendadas por dia (RBN52 / RNF01). */
export function RelatorioDefesas() {
  const { usuario } = useAuth();
  const [params, setParams] = useSearchParams();

  const podeAcessar = Boolean(usuario && PERFIS_DO_RELATORIO.includes(usuario.tipo_usuario));

  const semestresDisponiveis = useMemo(() => listarSemestresRelatorio(6), []);
  const anosDisponiveis = useMemo(() => listarAnosRelatorio(3), []);
  const semestrePadrao = semestresDisponiveis[0] ?? semestreAtual();
  const mesPadrao = useMemo(() => mesAtual(), []);
  const anoPadrao = useMemo(() => anoAtual(), []);

  const filtros: FiltrosRelatorioDefesas = useMemo(() => {
    const tipoPeriodo = resolverTipoPeriodo(params);
    return {
      tipoPeriodo,
      mes: tipoPeriodo === "MES" ? (params.get("mes") ?? mesPadrao) : "",
      semestre: tipoPeriodo === "SEMESTRE" ? (params.get("semestre") ?? semestrePadrao) : "",
      ano: tipoPeriodo === "ANO" ? (params.get("ano") ?? anoPadrao) : "",
      de: tipoPeriodo === "INTERVALO" ? (params.get("de") ?? "") : "",
      ate: tipoPeriodo === "INTERVALO" ? (params.get("ate") ?? "") : "",
      curso: params.get("curso") ?? "",
      situacao: lerSituacao(params.get("situacao")),
    };
  }, [params, mesPadrao, semestrePadrao, anoPadrao]);

  const [cursos, setCursos] = useState<Curso[]>([]);
  const [relatorio, setRelatorio] = useState<DadosRelatorioDefesas | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [erro, setErro] = useState<string>("");
  const [exportando, setExportando] = useState<FormatoExportacao | null>(null);
  const [erroExportacao, setErroExportacao] = useState<string>("");

  const intervaloInvalido = Boolean(
    filtros.tipoPeriodo === "INTERVALO" &&
      filtros.de &&
      filtros.ate &&
      filtros.ate < filtros.de,
  );

  const intervaloIncompleto = Boolean(
    filtros.tipoPeriodo === "INTERVALO" && (!filtros.de || !filtros.ate),
  );

  useEffect(() => {
    if (!podeAcessar) return;
    let ativo = true;
    api<Curso[]>("/cursos/")
      .then((dados) => {
        if (ativo) setCursos(dados);
      })
      .catch(() => {
        // se falhar a carga auxiliar de cursos, o relatorio continua utilizavel
      });
    return () => {
      ativo = false;
    };
  }, [podeAcessar]);

  const chaveFiltros = params.toString();

  useEffect(() => {
    setErroExportacao("");
  }, [chaveFiltros]);

  async function exportar(formato: FormatoExportacao) {
    setExportando(formato);
    setErroExportacao("");
    try {
      salvarArquivo(await exportarRelatorioDefesas(filtros, formato));
    } catch (e) {
      setErroExportacao(e instanceof ErroApi ? e.message : "Não foi possível gerar o arquivo. Tente de novo.");
    } finally {
      setExportando(null);
    }
  }

  useEffect(() => {
    if (!podeAcessar) {
      setCarregando(false);
      return;
    }
    if (intervaloInvalido || intervaloIncompleto) {
      setCarregando(false);
      setErro("");
      return;
    }

    let ativo = true;
    setCarregando(true);
    setErro("");

    getRelatorioDefesas(filtros)
      .then((dados) => {
        if (ativo) setRelatorio(dados);
      })
      .catch((err: unknown) => {
        if (!ativo) return;
        const mensagem = err instanceof Error ? err.message : "Erro ao carregar o relatório de defesas.";
        setErro(mensagem);
        setRelatorio(null);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });

    return () => {
      ativo = false;
    };
  }, [podeAcessar, chaveFiltros, intervaloInvalido, intervaloIncompleto, filtros]);

  function selecionarTipoPeriodo(novoTipo: TipoPeriodoRelatorio) {
    const novos = new URLSearchParams();
    if (filtros.curso) novos.set("curso", filtros.curso);
    if (filtros.situacao) novos.set("situacao", filtros.situacao);

    if (novoTipo === "MES") {
      novos.set("mes", mesPadrao);
    } else if (novoTipo === "SEMESTRE") {
      novos.set("semestre", semestrePadrao);
    } else if (novoTipo === "ANO") {
      novos.set("ano", anoPadrao);
    } else if (novoTipo === "INTERVALO") {
      const padrao = intervaloMesAtual();
      novos.set("modo", "INTERVALO");
      novos.set("de", filtros.de || padrao.de);
      novos.set("ate", filtros.ate || padrao.ate);
    }

    setParams(novos, { replace: true });
  }

  function atualizarParametro(chave: string, valor: string) {
    const novos = new URLSearchParams(params);
    if (filtros.tipoPeriodo === "INTERVALO") {
      novos.set("modo", "INTERVALO");
    }
    if (valor) novos.set(chave, valor);
    else novos.delete(chave);
    setParams(novos, { replace: true });
  }

  function voltarParaSemestreAtual() {
    const novos = new URLSearchParams();
    novos.set("semestre", semestrePadrao);
    setParams(novos, { replace: true });
  }

  if (!podeAcessar) {
    return (
      <div className="pilha">
        <Alerta tom="aviso">
          O relatório de defesas por dia está disponível apenas para docentes, secretaria de curso e administração.
        </Alerta>
        <div>
          <Link to={rotaInicial(usuario?.tipo_usuario)} className="botao-secundario">
            Voltar ao início
          </Link>
        </div>
      </div>
    );
  }

  const cursoSelecionado = cursos.find((c) => c.id === filtros.curso);
  const rotuloCurso = cursoSelecionado ? nomeDoCurso(cursoSelecionado.nome) : "todos os cursos";

  let rotuloPeriodo = semestrePadrao;
  if (filtros.tipoPeriodo === "MES" && filtros.mes) {
    rotuloPeriodo = formatarMesRotulo(filtros.mes);
  } else if (filtros.tipoPeriodo === "SEMESTRE" && filtros.semestre) {
    rotuloPeriodo = filtros.semestre;
  } else if (filtros.tipoPeriodo === "ANO" && filtros.ano) {
    rotuloPeriodo = filtros.ano;
  } else if (filtros.tipoPeriodo === "INTERVALO" && filtros.de && filtros.ate) {
    rotuloPeriodo = `${formatarDataPura(filtros.de)} a ${formatarDataPura(filtros.ate)}`;
  }

  const semDefesas = Boolean(
    !carregando && !erro && !intervaloInvalido && !intervaloIncompleto && relatorio && relatorio.total === 0,
  );

  const exportacaoDesabilitada =
    exportando !== null ||
    carregando || intervaloInvalido || intervaloIncompleto || Boolean(erro) || !relatorio || relatorio.total === 0;

  const qtdDias = relatorio?.dias.length ?? 0;

  return (
    <div className="pilha">
      <header className="cabecalho-pagina">
        <div className="pilha-pequena">
          <h1>Defesas por dia</h1>
          <p className="texto-suave">Defesas realizadas e agendadas do período, agrupadas por dia.</p>
        </div>

        <div className="acoes">
          <button
            type="button"
            className="botao-secundario"
            disabled={exportacaoDesabilitada}
            aria-busy={exportando === "xlsx"}
            onClick={() => exportar("xlsx")}
          >
            <IconeDownload />
            {exportando === "xlsx" ? "Gerando planilha…" : "Planilha (.xlsx)"}
          </button>
          <button
            type="button"
            className="botao"
            disabled={exportacaoDesabilitada}
            aria-busy={exportando === "pdf"}
            onClick={() => exportar("pdf")}
          >
            <IconeDownload />
            {exportando === "pdf" ? "Gerando PDF…" : "PDF"}
          </button>
        </div>
      </header>

      {erroExportacao && <Alerta tom="erro">{erroExportacao}</Alerta>}

      <section className="cartao relatorio-filtros" aria-label="Filtros do relatório">
        <div className="campo relatorio-campo-periodo">
          <span id="rotulo-periodo-relatorio" className="rotulo">
            Período
          </span>
          <div className="segmentado" role="group" aria-labelledby="rotulo-periodo-relatorio">
            {OPCOES_PERIODO.map((opcao) => {
              const ativo = filtros.tipoPeriodo === opcao.valor;
              return (
                <button
                  key={opcao.valor}
                  type="button"
                  aria-pressed={ativo}
                  className={ativo ? "ativo" : undefined}
                  onClick={() => selecionarTipoPeriodo(opcao.valor)}
                >
                  {opcao.rotulo}
                </button>
              );
            })}
          </div>
        </div>

        {filtros.tipoPeriodo === "MES" && (
          <div className="campo relatorio-campo-curto">
            <label htmlFor="relatorio-mes">Mês</label>
            <input
              id="relatorio-mes"
              type="month"
              value={filtros.mes ?? mesPadrao}
              onChange={(e: ChangeEvent<HTMLInputElement>) =>
                atualizarParametro("mes", e.target.value || mesPadrao)
              }
            />
          </div>
        )}

        {filtros.tipoPeriodo === "SEMESTRE" && (
          <div className="campo relatorio-campo-curto">
            <label htmlFor="relatorio-semestre">Semestre</label>
            <select
              id="relatorio-semestre"
              value={filtros.semestre ?? semestrePadrao}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => atualizarParametro("semestre", e.target.value)}
            >
              {semestresDisponiveis.map((sem) => (
                <option key={sem} value={sem}>
                  {sem}
                </option>
              ))}
            </select>
          </div>
        )}

        {filtros.tipoPeriodo === "ANO" && (
          <div className="campo relatorio-campo-curto">
            <label htmlFor="relatorio-ano">Ano</label>
            <select
              id="relatorio-ano"
              value={filtros.ano ?? anoPadrao}
              onChange={(e: ChangeEvent<HTMLSelectElement>) => atualizarParametro("ano", e.target.value)}
            >
              {anosDisponiveis.map((ano) => (
                <option key={ano} value={ano}>
                  {ano}
                </option>
              ))}
            </select>
          </div>
        )}

        {filtros.tipoPeriodo === "INTERVALO" && (
          <>
            <div className="campo relatorio-campo-data">
              <label htmlFor="relatorio-de">De</label>
              <input
                id="relatorio-de"
                type="date"
                value={filtros.de ?? ""}
                onChange={(e: ChangeEvent<HTMLInputElement>) => atualizarParametro("de", e.target.value)}
              />
            </div>
            <div className="campo relatorio-campo-data">
              <label htmlFor="relatorio-ate">Até</label>
              <input
                id="relatorio-ate"
                type="date"
                value={filtros.ate ?? ""}
                aria-invalid={intervaloInvalido ? "true" : undefined}
                aria-describedby={intervaloInvalido ? "erro-intervalo-defesas" : undefined}
                onChange={(e: ChangeEvent<HTMLInputElement>) => atualizarParametro("ate", e.target.value)}
              />
            </div>
          </>
        )}

        <div className="campo relatorio-campo-select">
          <label htmlFor="relatorio-curso">Curso</label>
          <select
            id="relatorio-curso"
            value={filtros.curso ?? ""}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => atualizarParametro("curso", e.target.value)}
          >
            <option value="">Todos</option>
            {cursos.map((c) => (
              <option key={c.id} value={c.id}>
                {nomeDoCurso(c.nome)}
              </option>
            ))}
          </select>
        </div>

        <div className="campo relatorio-campo-select">
          <label htmlFor="relatorio-situacao">Situação</label>
          <select
            id="relatorio-situacao"
            value={filtros.situacao ?? ""}
            onChange={(e: ChangeEvent<HTMLSelectElement>) => atualizarParametro("situacao", e.target.value)}
          >
            <option value="">Todas</option>
            <option value="REALIZADA">Realizadas</option>
            <option value="AGENDADA">Agendadas</option>
          </select>
        </div>
      </section>

      {intervaloInvalido && (
        <div id="erro-intervalo-defesas" role="alert" className="alerta alerta-erro alerta-com-icone">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
            <path d="M12 8v5M12 16.5v.01" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          <div>
            <strong>A data final é anterior à inicial.</strong> Ajuste o intervalo: “Até” precisa ser igual ou depois de{" "}
            {formatarDataPura(filtros.de)}. A exportação volta a ficar disponível quando o intervalo estiver certo.
          </div>
        </div>
      )}

      {!intervaloInvalido && intervaloIncompleto && (
        <Alerta tom="info">Preencha as datas “De” e “Até” para consultar o intervalo personalizado.</Alerta>
      )}

      {erro && <Alerta tom="erro">{erro}</Alerta>}

      {carregando && (
        <p className="carregando" role="status" aria-live="polite">
          Carregando relatório de defesas…
        </p>
      )}

      {semDefesas && (
        <section className="cartao estado-vazio estado-vazio-tracejado">
          <h2>Sem defesas no período</h2>
          <p className="texto-suave estado-vazio-texto">
            Nenhuma defesa encontrada para {rotuloPeriodo} ({rotuloCurso}
            {filtros.situacao === "REALIZADA"
              ? ", somente realizadas"
              : filtros.situacao === "AGENDADA"
                ? ", somente agendadas"
                : ""}
            ). Ajuste o período ou os filtros para consultar outras datas.
          </p>
          <div className="estado-vazio-acoes">
            {filtros.situacao && (
              <button
                type="button"
                className="botao-secundario"
                onClick={() => atualizarParametro("situacao", "")}
              >
                Ver todas as situações
              </button>
            )}
            {filtros.curso && (
              <button
                type="button"
                className="botao-secundario"
                onClick={() => atualizarParametro("curso", "")}
              >
                Ver todos os cursos
              </button>
            )}
            {(filtros.tipoPeriodo !== "SEMESTRE" || filtros.semestre !== semestrePadrao) && (
              <button type="button" className="botao" onClick={voltarParaSemestreAtual}>
                Ver semestre {semestrePadrao}
              </button>
            )}
          </div>
        </section>
      )}

      {!carregando && !erro && !intervaloInvalido && !intervaloIncompleto && relatorio && relatorio.total > 0 && (
        <>
          <p className="dashboard-resumo" aria-live="polite">
            <strong>
              {relatorio.total} {relatorio.total === 1 ? "defesa" : "defesas"}
            </strong>{" "}
            em {qtdDias} {qtdDias === 1 ? "dia" : "dias"} · {rotuloPeriodo} · {rotuloCurso}
            {filtros.situacao === "" && (
              <>
                {" "}
                · {relatorio.realizadas} {relatorio.realizadas === 1 ? "realizada" : "realizadas"},{" "}
                {relatorio.agendadas} {relatorio.agendadas === 1 ? "agendada" : "agendadas"}
              </>
            )}
            {filtros.situacao === "REALIZADA" && " · somente realizadas"}
            {filtros.situacao === "AGENDADA" && " · somente agendadas"}
          </p>

          <div className="tabela-caixa" role="region" tabIndex={0} aria-label="Tabela de defesas por dia">
            <table className="tabela">
              <thead>
                <tr>
                  <th scope="col">Horário</th>
                  <th scope="col">TCC</th>
                  <th scope="col">Autor</th>
                  <th scope="col">Curso</th>
                  <th scope="col">Orientador</th>
                  <th scope="col">Local</th>
                  <th scope="col">Situação</th>
                </tr>
              </thead>
              <tbody>
                {relatorio.dias.map((dia) => (
                  <Fragment key={dia.data}>
                    <tr className="linha-dia">
                      <td colSpan={7}>
                        {formatarDiaCabecalho(dia.data)} · {dia.total} {dia.total === 1 ? "defesa" : "defesas"}
                      </td>
                    </tr>
                    {dia.defesas.map((defesa) => {
                      const horarioInicio = formatarHorarioIso(defesa.inicio);
                      const horarioFim = formatarHorarioIso(defesa.fim);
                      const ehLinkRemoto =
                        defesa.tipo_local === "REMOTO" && Boolean(defesa.local && /^https?:\/\//i.test(defesa.local));

                      return (
                        <tr key={defesa.banca_id}>
                          <td className="tabela-horario" title={`${horarioInicio} – ${horarioFim}`}>
                            {horarioInicio}
                          </td>
                          <td className="tabela-titulo">
                            <Link to={`/tccs/${defesa.tcc_id}`}>{defesa.tcc_titulo}</Link>
                          </td>
                          <td>{defesa.autor_nome}</td>
                          <td>
                            <span title={nomeDoCurso(defesa.curso_nome)}>{siglaDoCurso(defesa.curso_nome)}</span>
                          </td>
                          <td>{defesa.orientador_nome}</td>
                          <td>
                            {defesa.tipo_local === "REMOTO" ? (
                              ehLinkRemoto ? (
                                <a href={defesa.local} target="_blank" rel="noopener noreferrer" title={defesa.local}>
                                  Remota
                                </a>
                              ) : (
                                defesa.local || "Remota"
                              )
                            ) : (
                              defesa.local || "Presencial"
                            )}
                          </td>
                          <td>
                            <span
                              className={
                                defesa.situacao === "REALIZADA"
                                  ? "selo selo-defesa-realizada"
                                  : "selo selo-defesa-agendada"
                              }
                            >
                              {defesa.situacao === "REALIZADA" ? "Realizada" : "Agendada"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="campo-ajuda">
        A exportação (planilha ou PDF) está disponível para docentes, Secretaria de Curso e administração e leva os
        mesmos filtros da tela.
      </p>
    </div>
  );
}

export default RelatorioDefesas;
