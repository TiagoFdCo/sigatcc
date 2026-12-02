import { api } from "./cliente";
import type { Tcc } from "./tipos";

export interface DocenteCarga {
  id: string;
  nome: string;
  qtd_orientacoes?: number;
  qtd_bancas?: number;
}

export interface SemestreMetricas {
  semestre: string;
  em_desenvolvimento: number;
  apresentados: number;
  nao_apresentados: number;
  aprovados_publicacao: number;
}

export interface DefesaPorDiaMetricas {
  data: string;
  total: number;
  realizadas: number;
  agendadas: number;
}

export interface FiltrosDashboard {
  curso?: string;
  periodo?: string;
  data_inicio?: string;
  data_fim?: string;
  area?: string;
}

export interface MetricasDashboard {
  em_desenvolvimento: number;
  apresentados: number;
  nao_apresentados: number;
  aprovados_publicacao: number;
  orientacoes_por_docente: DocenteCarga[];
  bancas_por_docente: DocenteCarga[];
  total_tccs?: number;
  por_semestre?: SemestreMetricas[];
  defesas_por_dia?: DefesaPorDiaMetricas[];
  periodo?: { inicio: string; fim: string; rotulo?: string; tipo?: string } | null;
  filtrado_no_servidor?: boolean;
}

type TccExtendido = Tcc & {
  data_conclusao?: string | null;
  data_atualizacao?: string | null;
};

/** Converte uma data ISO (ou YYYY-MM-DD) para o semestre academico (ex.: "2026.2"). */
export function semestreDeData(dataIso: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(dataIso);
  if (match) {
    const ano = Number(match[1]);
    const mes = Number(match[2]);
    return `${ano}.${mes <= 6 ? 1 : 2}`;
  }
  const d = new Date(dataIso);
  if (Number.isNaN(d.getTime())) return "2026.1";
  return `${d.getUTCFullYear()}.${d.getUTCMonth() + 1 <= 6 ? 1 : 2}`;
}

/** Gera a lista dos ultimos N semestres em ordem cronologica (terminando no semestre atual). */
export function listarUltimosSemestres(quantidade = 5, referencia = new Date()): string[] {
  let ano = referencia.getFullYear();
  let sem = referencia.getMonth() + 1 <= 6 ? 1 : 2;
  const lista: string[] = [];
  for (let i = 0; i < quantidade; i++) {
    lista.unshift(`${ano}.${sem}`);
    if (sem === 1) {
      ano -= 1;
      sem = 2;
    } else {
      sem = 1;
    }
  }
  return lista;
}

function limitesSemestre(semestre: string): { inicio: string; fim: string } | null {
  const m = /^(\d{4})\.([12])$/.exec(semestre);
  if (!m) return null;
  const ano = m[1];
  return m[2] === "1"
    ? { inicio: `${ano}-01-01`, fim: `${ano}-06-30` }
    : { inicio: `${ano}-07-01`, fim: `${ano}-12-31` };
}

function compararSemestre(a: string, b: string): number {
  const [anoA, semA] = a.split(".").map(Number);
  const [anoB, semB] = b.split(".").map(Number);
  if (anoA !== anoB) return anoA - anoB;
  return semA - semB;
}

function resolverIntervaloPeriodo(filtros: FiltrosDashboard): { inicio: string; fim: string } | null {
  const periodo = filtros.periodo ?? "";
  if (!periodo) return null;

  if (periodo === "PERSONALIZADO") {
    if (!filtros.data_inicio && !filtros.data_fim) return null;
    return {
      inicio: filtros.data_inicio || "1900-01-01",
      fim: filtros.data_fim || "2999-12-31",
    };
  }

  if (periodo === "ULTIMOS_5_SEMESTRES") {
    const sems = listarUltimosSemestres(5);
    const primeiro = limitesSemestre(sems[0]);
    const ultimo = limitesSemestre(sems[sems.length - 1]);
    if (primeiro && ultimo) {
      return { inicio: primeiro.inicio, fim: ultimo.fim };
    }
  }

  return limitesSemestre(periodo);
}

function dataCurta(dataIso: string | null | undefined): string {
  if (!dataIso) return "";
  return dataIso.slice(0, 10);
}

/** Regra RD33: em desenvolvimento conta do cadastro a conclusao; concluido conta na data de conclusao. */
function tccPertenceAoIntervalo(tcc: TccExtendido, intervalo: { inicio: string; fim: string }): boolean {
  const cadastro = dataCurta(tcc.data_cadastro);
  if (tcc.status === "EM_DESENVOLVIMENTO") {
    return !cadastro || cadastro <= intervalo.fim;
  }
  const conclusao = dataCurta(tcc.data_conclusao ?? tcc.data_atualizacao ?? tcc.data_cadastro);
  return !conclusao || (conclusao >= intervalo.inicio && conclusao <= intervalo.fim);
}

function calcularPorSemestre(tccs: TccExtendido[], filtros: FiltrosDashboard): SemestreMetricas[] {
  const periodo = filtros.periodo ?? "";
  let semestres: string[];

  if (/^\d{4}\.[12]$/.test(periodo)) {
    semestres = [periodo];
  } else if (periodo === "PERSONALIZADO" && filtros.data_inicio && filtros.data_fim) {
    const sIni = semestreDeData(filtros.data_inicio);
    const sFim = semestreDeData(filtros.data_fim);
    const todos = listarUltimosSemestres(10, new Date(`${filtros.data_fim}T12:00:00`));
    semestres = todos.filter((s) => compararSemestre(s, sIni) >= 0 && compararSemestre(s, sFim) <= 0);
    if (semestres.length === 0) semestres = [sIni];
  } else {
    semestres = listarUltimosSemestres(5);
  }

  return semestres.map((sem) => {
    let emDesenvolvimento = 0;
    let apresentados = 0;
    let naoApresentados = 0;
    let aprovadosPublicacao = 0;

    for (const tcc of tccs) {
      const semCadastro = semestreDeData(tcc.data_cadastro);
      if (tcc.status === "EM_DESENVOLVIMENTO") {
        // RD33: conta em todos os semestres desde o cadastro ate o atual
        if (compararSemestre(semCadastro, sem) <= 0) {
          emDesenvolvimento += 1;
        }
      } else {
        const semConclusao = semestreDeData(tcc.data_conclusao ?? tcc.data_atualizacao ?? tcc.data_cadastro);
        if (semConclusao === sem) {
          if (tcc.status === "APRESENTADO") apresentados += 1;
          else if (tcc.status === "NAO_APRESENTADO") naoApresentados += 1;
          else if (tcc.status === "APROVADO_POR_PUBLICACAO") aprovadosPublicacao += 1;
        }
      }
    }

    return {
      semestre: sem,
      em_desenvolvimento: emDesenvolvimento,
      apresentados,
      nao_apresentados: naoApresentados,
      aprovados_publicacao: aprovadosPublicacao,
    };
  });
}

function construirParams(filtros: FiltrosDashboard): Record<string, string> {
  const params: Record<string, string> = {};
  if (filtros.curso) params.curso = filtros.curso;
  if (filtros.area) params.area = filtros.area;
  if (filtros.periodo) params.periodo = filtros.periodo;
  if (filtros.periodo === "PERSONALIZADO") {
    if (filtros.data_inicio) params.data_inicio = filtros.data_inicio;
    if (filtros.data_fim) params.data_fim = filtros.data_fim;
  }
  return params;
}

export function possuiFiltrosAtivos(filtros: FiltrosDashboard): boolean {
  return Boolean(filtros.curso || filtros.area || filtros.periodo);
}

/**
 * Consulta /dashboard/metricas/ enviando os filtros ativos (RBN24 / RBN53).
 * Caso o endpoint ainda esteja na versao 8.1 (sem filtros no servidor),
 * aplica filtragem e calculo por semestre (RD33) a partir dos TCCs ativos.
 */
export const getMetricasDashboard = async (filtros: FiltrosDashboard = {}): Promise<MetricasDashboard> => {
  const params = construirParams(filtros);
  const temFiltros = possuiFiltrosAtivos(filtros);
  const servidor = await api<MetricasDashboard>("/dashboard/metricas/", {
    params: Object.keys(params).length > 0 ? params : undefined,
  });

  if (servidor.filtrado_no_servidor || (servidor.por_semestre && !temFiltros)) {
    return servidor;
  }

  try {
    const todosTccs = await api<TccExtendido[]>("/tccs/", { params: { ativo: "true" } });
    const intervalo = resolverIntervaloPeriodo(filtros);

    const filtrados = todosTccs.filter((t) => {
      if (filtros.curso && t.curso !== filtros.curso) return false;
      if (filtros.area && t.area_conhecimento !== filtros.area) return false;
      if (intervalo && !tccPertenceAoIntervalo(t, intervalo)) return false;
      return true;
    });

    const porSemestre = calcularPorSemestre(filtrados, filtros);

    if (!temFiltros) {
      return {
        ...servidor,
        total_tccs:
          servidor.em_desenvolvimento +
          servidor.apresentados +
          servidor.nao_apresentados +
          servidor.aprovados_publicacao,
        por_semestre: servidor.por_semestre ?? porSemestre,
      };
    }

    const em_desenvolvimento = filtrados.filter((t) => t.status === "EM_DESENVOLVIMENTO").length;
    const apresentados = filtrados.filter((t) => t.status === "APRESENTADO").length;
    const nao_apresentados = filtrados.filter((t) => t.status === "NAO_APRESENTADO").length;
    const aprovados_publicacao = filtrados.filter((t) => t.status === "APROVADO_POR_PUBLICACAO").length;

    const mapaOrientacoes = new Map<string, DocenteCarga>();
    for (const t of filtrados) {
      if (t.status !== "EM_DESENVOLVIMENTO") continue;
      const atual = mapaOrientacoes.get(t.orientador) ?? {
        id: t.orientador,
        nome: t.orientador_nome,
        qtd_orientacoes: 0,
      };
      atual.qtd_orientacoes = (atual.qtd_orientacoes ?? 0) + 1;
      mapaOrientacoes.set(t.orientador, atual);
    }

    const orientacoes_por_docente = Array.from(mapaOrientacoes.values()).sort(
      (a, b) => (b.qtd_orientacoes ?? 0) - (a.qtd_orientacoes ?? 0),
    );

    const total = filtrados.length;
    return {
      em_desenvolvimento,
      apresentados,
      nao_apresentados,
      aprovados_publicacao,
      orientacoes_por_docente,
      bancas_por_docente: total === 0 ? [] : servidor.bancas_por_docente,
      total_tccs: total,
      por_semestre: porSemestre,
      defesas_por_dia: servidor.defesas_por_dia ?? [],
    };
  } catch {
    return servidor;
  }
};
