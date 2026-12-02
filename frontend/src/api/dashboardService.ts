import { api } from "./cliente";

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
  total_tccs: number;
  /** RD33: em desenvolvimento e concluídos em cada semestre do recorte. */
  por_semestre: SemestreMetricas[];
  /** RBN53: defesas por dia no período (sem período, no semestre atual). */
  defesas_por_dia: DefesasDoDia[];
  /** Intervalo aplicado (AAAA-MM-DD) ou null sem filtro de período. */
  periodo: { inicio: string; fim: string } | null;
  filtrado_no_servidor: boolean;
}

export interface DefesasDoDia {
  data: string;
  total: number;
  realizadas: number;
  agendadas: number;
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
 * GET /dashboard/metricas/ com os filtros ativos (RBN24). O recorte e a
 * contagem por semestre (RD33) são feitos na API (pacote 8.2): a tela só
 * mostra o que volta, para não duplicar a regra de negócio.
 */
export const getMetricasDashboard = (filtros: FiltrosDashboard = {}): Promise<MetricasDashboard> =>
  api<MetricasDashboard>("/dashboard/metricas/", { params: construirParams(filtros) });
