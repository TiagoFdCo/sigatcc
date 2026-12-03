import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useSearchParams } from "react-router-dom";

import { api } from "../api/cliente";
import {
  getMetricasDashboard,
  listarUltimosSemestres,
  type FiltrosDashboard,
  type MetricasDashboard,
} from "../api/dashboardService";
import type { Area, Curso } from "../api/tipos";
import { Alerta } from "../componentes/Alerta";
import { DashboardCards } from "../componentes/DashboardCards";
import { nomeDoCurso } from "../util/rotulos";

type ChaveFiltro = "curso" | "periodo" | "data_inicio" | "data_fim" | "area";

function formatarDataBr(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function DashboardIndicadoresView() {
  const [params, setParams] = useSearchParams();
  const botaoAbrirGavetaRef = useRef<HTMLButtonElement | null>(null);
  const botaoFecharGavetaRef = useRef<HTMLButtonElement | null>(null);

  const filtros: FiltrosDashboard = useMemo(
    () => ({
      curso: params.get("curso") ?? "",
      periodo: params.get("periodo") ?? "",
      data_inicio: params.get("data_inicio") ?? "",
      data_fim: params.get("data_fim") ?? "",
      area: params.get("area") ?? "",
    }),
    [params],
  );

  const [cursos, setCursos] = useState<Curso[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [metricas, setMetricas] = useState<MetricasDashboard | null>(null);
  const [carregando, setCarregando] = useState<boolean>(true);
  const [erro, setErro] = useState<string>("");
  const [avisoExportacao, setAvisoExportacao] = useState<boolean>(false);
  const [gavetaAberta, setGavetaAberta] = useState<boolean>(false);

  const semestresDisponiveis = useMemo(() => [...listarUltimosSemestres(5)].reverse(), []);

  // D5 (10.5): acessibilidade do dialogo mobile (Escape fecha e foco e gerenciado)
  useEffect(() => {
    if (!gavetaAberta) return;
    botaoFecharGavetaRef.current?.focus();

    function aoPressionarTecla(evento: KeyboardEvent) {
      if (evento.key === "Escape") {
        setGavetaAberta(false);
        botaoAbrirGavetaRef.current?.focus();
      }
    }
    window.addEventListener("keydown", aoPressionarTecla);
    return () => window.removeEventListener("keydown", aoPressionarTecla);
  }, [gavetaAberta]);

  function fecharGaveta() {
    setGavetaAberta(false);
    botaoAbrirGavetaRef.current?.focus();
  }

  useEffect(() => {
    let ativo = true;
    Promise.allSettled([api<Curso[]>("/cursos/"), api<Area[]>("/areas/")]).then(([resCursos, resAreas]) => {
      if (!ativo) return;
      if (resCursos.status === "fulfilled") setCursos(resCursos.value);
      if (resAreas.status === "fulfilled") setAreas(resAreas.value);
    });
    return () => {
      ativo = false;
    };
  }, []);

  const intervaloInvalido = Boolean(
    filtros.periodo === "PERSONALIZADO" &&
      filtros.data_inicio &&
      filtros.data_fim &&
      filtros.data_fim < filtros.data_inicio,
  );

  const chaveFiltros = params.toString();

  useEffect(() => {
    if (intervaloInvalido) {
      setCarregando(false);
      return;
    }

    let ativo = true;
    setCarregando(true);
    setErro("");

    getMetricasDashboard(filtros)
      .then((dados) => {
        if (ativo) setMetricas(dados);
      })
      .catch((err: unknown) => {
        if (!ativo) return;
        const mensagem = err instanceof Error ? err.message : "Erro ao carregar indicadores.";
        setErro(mensagem);
      })
      .finally(() => {
        if (ativo) setCarregando(false);
      });

    return () => {
      ativo = false;
    };
  }, [chaveFiltros, intervaloInvalido, filtros]);

  function atualizarFiltros(alteracoes: Partial<Record<ChaveFiltro, string>>) {
    const novos = new URLSearchParams(params);
    for (const [chave, valor] of Object.entries(alteracoes)) {
      if (valor) novos.set(chave, valor);
      else novos.delete(chave);
    }
    if (alteracoes.periodo !== undefined && alteracoes.periodo !== "PERSONALIZADO") {
      novos.delete("data_inicio");
      novos.delete("data_fim");
    }
    setParams(novos, { replace: true });
  }

  function limparFiltros() {
    setParams(new URLSearchParams(), { replace: true });
  }

  const cursoSelecionado = cursos.find((c) => c.id === filtros.curso);
  const areaSelecionada = areas.find((a) => a.id === filtros.area);

  const rotuloCurso = cursoSelecionado ? nomeDoCurso(cursoSelecionado.nome) : filtros.curso || "";
  const rotuloArea = areaSelecionada ? areaSelecionada.nome : filtros.area || "";

  let rotuloPeriodo = "";
  if (filtros.periodo === "ULTIMOS_5_SEMESTRES") {
    rotuloPeriodo = "Últimos 5 semestres";
  } else if (filtros.periodo === "PERSONALIZADO") {
    if (filtros.data_inicio && filtros.data_fim) {
      rotuloPeriodo = `${formatarDataBr(filtros.data_inicio)} a ${formatarDataBr(filtros.data_fim)}`;
    } else if (filtros.data_inicio) {
      rotuloPeriodo = `A partir de ${formatarDataBr(filtros.data_inicio)}`;
    } else if (filtros.data_fim) {
      rotuloPeriodo = `Até ${formatarDataBr(filtros.data_fim)}`;
    } else {
      rotuloPeriodo = "Intervalo personalizado";
    }
  } else if (filtros.periodo) {
    rotuloPeriodo = filtros.periodo;
  }

  const chipsAtivos: { id: string; texto: string; aoRemover: () => void }[] = [];
  if (filtros.curso) {
    chipsAtivos.push({
      id: "curso",
      texto: rotuloCurso,
      aoRemover: () => atualizarFiltros({ curso: "" }),
    });
  }
  if (filtros.periodo) {
    chipsAtivos.push({
      id: "periodo",
      texto: rotuloPeriodo,
      aoRemover: () => atualizarFiltros({ periodo: "", data_inicio: "", data_fim: "" }),
    });
  }
  if (filtros.area) {
    chipsAtivos.push({
      id: "area",
      texto: rotuloArea,
      aoRemover: () => atualizarFiltros({ area: "" }),
    });
  }

  const totalTccs = metricas
    ? metricas.total_tccs ??
      metricas.em_desenvolvimento +
        metricas.apresentados +
        metricas.nao_apresentados +
        metricas.aprovados_publicacao
    : 0;

  const semDados = Boolean(
    !carregando &&
      !erro &&
      !intervaloInvalido &&
      metricas &&
      metricas.em_desenvolvimento === 0 &&
      metricas.apresentados === 0 &&
      metricas.nao_apresentados === 0 &&
      metricas.aprovados_publicacao === 0,
  );

  const camposFiltro = (prefixo: string) => (
    <>
      <div className="campo">
        <label htmlFor={`${prefixo}-curso`}>Curso</label>
        <select
          id={`${prefixo}-curso`}
          value={filtros.curso ?? ""}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => atualizarFiltros({ curso: e.target.value })}
        >
          <option value="">Todos os cursos</option>
          {cursos.map((c) => (
            <option key={c.id} value={c.id}>
              {nomeDoCurso(c.nome)}
            </option>
          ))}
        </select>
      </div>

      <div className="campo">
        <label htmlFor={`${prefixo}-periodo`}>Período</label>
        <select
          id={`${prefixo}-periodo`}
          value={filtros.periodo ?? ""}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => atualizarFiltros({ periodo: e.target.value })}
        >
          <option value="">Todos os períodos</option>
          <option value="ULTIMOS_5_SEMESTRES">Últimos 5 semestres</option>
          {semestresDisponiveis.map((sem) => (
            <option key={sem} value={sem}>
              Semestre {sem}
            </option>
          ))}
          <option value="PERSONALIZADO">Intervalo personalizado</option>
        </select>
      </div>

      {filtros.periodo === "PERSONALIZADO" && (
        <>
          <div className="campo">
            <label htmlFor={`${prefixo}-data-inicio`}>De</label>
            <input
              id={`${prefixo}-data-inicio`}
              type="date"
              value={filtros.data_inicio ?? ""}
              aria-invalid={intervaloInvalido ? "true" : undefined}
              onChange={(e: ChangeEvent<HTMLInputElement>) => atualizarFiltros({ data_inicio: e.target.value })}
            />
          </div>
          <div className="campo">
            <label htmlFor={`${prefixo}-data-fim`}>Até</label>
            <input
              id={`${prefixo}-data-fim`}
              type="date"
              value={filtros.data_fim ?? ""}
              aria-invalid={intervaloInvalido ? "true" : undefined}
              onChange={(e: ChangeEvent<HTMLInputElement>) => atualizarFiltros({ data_fim: e.target.value })}
            />
          </div>
        </>
      )}

      <div className="campo">
        <label htmlFor={`${prefixo}-area`}>Área de conhecimento</label>
        <select
          id={`${prefixo}-area`}
          value={filtros.area ?? ""}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => atualizarFiltros({ area: e.target.value })}
        >
          <option value="">Todas</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </select>
      </div>
    </>
  );

  return (
    <div className="pilha">
      <header className="cabecalho-pagina">
        <div className="pilha-pequena">
          <h1>Dashboard</h1>
          <p className="texto-suave">
            Indicadores do NUCOMP — filtre por curso, período e área de conhecimento (RBN24 / RBN38).
          </p>
        </div>

        <button
          type="button"
          className="botao-secundario"
          disabled={semDados || carregando || intervaloInvalido}
          onClick={() => setAvisoExportacao(true)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path
              d="M12 4v11M7 10l5 5 5-5M5 20h14"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          Exportar PDF ou planilha
        </button>
      </header>

      {avisoExportacao && (
        <Alerta tom="info">
          A exportação em PDF ou planilha com os filtros ativos será conectada ao endpoint do pacote 8.4 (D2).
        </Alerta>
      )}

      {/* Barra compacta de filtros no celular (360-390 px) */}
      <div className="filtros-mobile-barra">
        <button
          ref={botaoAbrirGavetaRef}
          type="button"
          className="botao-secundario filtros-mobile-botao"
          aria-expanded={gavetaAberta}
          aria-controls="gaveta-filtros-dashboard"
          onClick={() => setGavetaAberta(true)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          {chipsAtivos.length > 0 ? `Filtros · ${chipsAtivos.length} ativos` : "Filtros"}
        </button>
      </div>

      {/* Painel de filtros Desktop/Tablet */}
      <section className="cartao filtros-painel-desktop" aria-label="Filtros">
        <div className="filtros-grade">{camposFiltro("filtro")}</div>

        {chipsAtivos.length > 0 && (
          <div className="filtros-ativos">
            <span className="campo-ajuda">Filtros ativos:</span>
            {chipsAtivos.map((chip) => (
              <span key={chip.id} className="chip">
                {chip.texto}
                <button
                  type="button"
                  aria-label={`Remover filtro ${chip.texto}`}
                  onClick={chip.aoRemover}
                >
                  ×
                </button>
              </span>
            ))}
            <button type="button" className="link-botao" onClick={limparFiltros}>
              Limpar filtros
            </button>
          </div>
        )}
      </section>

      {/* Chips visiveis tambem no mobile quando a gaveta esta fechada */}
      {chipsAtivos.length > 0 && (
        <div className="filtros-mobile-chips">
          {chipsAtivos.map((chip) => (
            <span key={chip.id} className="chip">
              {chip.texto}
              <button type="button" aria-label={`Remover filtro ${chip.texto}`} onClick={chip.aoRemover}>
                ×
              </button>
            </span>
          ))}
          <button type="button" className="link-botao" onClick={limparFiltros}>
            Limpar filtros
          </button>
        </div>
      )}

      {/* Gaveta de filtros no mobile */}
      {gavetaAberta && (
        <div
          id="gaveta-filtros-dashboard"
          className="filtros-gaveta-fundo"
          role="dialog"
          aria-modal="true"
          aria-labelledby="titulo-gaveta-filtros"
          onClick={(e) => {
            if (e.target === e.currentTarget) fecharGaveta();
          }}
        >
          <div className="filtros-gaveta">
            <div className="filtros-gaveta-topo">
              <h2 id="titulo-gaveta-filtros">Filtros</h2>
              <button
                ref={botaoFecharGavetaRef}
                type="button"
                className="botao-icone"
                aria-label="Fechar filtros"
                onClick={fecharGaveta}
              >
                ×
              </button>
            </div>
            <div className="pilha-media">{camposFiltro("mobile")}</div>
            <div className="filtros-gaveta-acoes">
              <button
                type="button"
                className="botao-secundario"
                onClick={() => {
                  limparFiltros();
                  fecharGaveta();
                }}
              >
                Limpar
              </button>
              <button type="button" className="botao" onClick={fecharGaveta}>
                {`Ver ${totalTccs} ${totalTccs === 1 ? "TCC" : "TCCs"}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {intervaloInvalido && (
        <Alerta tom="erro">A data final deve ser igual ou posterior à data inicial.</Alerta>
      )}

      {erro && <Alerta tom="erro">{erro}</Alerta>}

      {carregando && (
        <div className="carregando" role="status" aria-live="polite">
          Carregando painel de indicadores...
        </div>
      )}

      {!carregando && !erro && !intervaloInvalido && semDados && (
        <>
          <section className="cartao estado-vazio">
            <div className="estado-vazio-icone" aria-hidden="true">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" strokeLinecap="round" />
              </svg>
            </div>
            <h2>Sem dados para esta combinação de filtros</h2>
            <p className="texto-suave estado-vazio-texto">
              Nenhum TCC{rotuloCurso ? ` de ${rotuloCurso}` : ""}
              {rotuloArea ? ` em ${rotuloArea}` : ""} teve atividade
              {rotuloPeriodo ? ` em ${rotuloPeriodo}` : ""}. Tente outro período ou remova um dos filtros.
            </p>
            <div className="estado-vazio-acoes">
              {filtros.area && (
                <button
                  type="button"
                  className="botao-secundario"
                  onClick={() => atualizarFiltros({ area: "" })}
                >
                  Remover a área
                </button>
              )}
              {!filtros.area && filtros.curso && (
                <button
                  type="button"
                  className="botao-secundario"
                  onClick={() => atualizarFiltros({ curso: "" })}
                >
                  Todos os cursos
                </button>
              )}
              {filtros.periodo ? (
                <button
                  type="button"
                  className="botao"
                  onClick={() => atualizarFiltros({ periodo: "", data_inicio: "", data_fim: "" })}
                >
                  Ver todo o período
                </button>
              ) : (
                chipsAtivos.length > 0 && (
                  <button type="button" className="botao" onClick={limparFiltros}>
                    Limpar filtros
                  </button>
                )
              )}
            </div>
          </section>
          <p className="campo-ajuda">
            Sem dados, a exportação fica desabilitada e os gráficos não aparecem, para não mostrar barras vazias que
            parecem zero.
          </p>
        </>
      )}

      {!carregando && !erro && !intervaloInvalido && !semDados && metricas && (
        <>
          <p className="dashboard-resumo" aria-live="polite">
            <strong>
              Mostrando {totalTccs} {totalTccs === 1 ? "TCC" : "TCCs"}
            </strong>
            {rotuloCurso ? ` de ${rotuloCurso}` : ""}
            {rotuloArea ? ` em ${rotuloArea}` : ""}
            {rotuloPeriodo ? `, período: ${rotuloPeriodo}` : ""}. Um TCC em desenvolvimento conta em todos os
            semestres entre o cadastro e a conclusão.
          </p>

          <DashboardCards metricas={metricas} temPeriodoFiltrado={Boolean(filtros.periodo)} />

          <p className="campo-ajuda">
            Todos os gráficos e a exportação usam os mesmos filtros. A exportação gera o arquivo com os filtros ativos
            em até 10 segundos.
          </p>
        </>
      )}
    </div>
  );
}

export default DashboardIndicadoresView;
