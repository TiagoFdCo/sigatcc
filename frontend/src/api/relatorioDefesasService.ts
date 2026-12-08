import { api, baixar, type ArquivoBaixado } from "./cliente";
import type { TipoLocal } from "./tipos";
import { nomeDoCurso } from "../util/rotulos";

export type TipoPeriodoRelatorio = "MES" | "SEMESTRE" | "ANO" | "INTERVALO";
export type SituacaoDefesa = "REALIZADA" | "AGENDADA";

export interface FiltrosRelatorioDefesas {
  tipoPeriodo: TipoPeriodoRelatorio;
  mes?: string;
  semestre?: string;
  ano?: string;
  de?: string;
  ate?: string;
  curso?: string;
  situacao?: "" | SituacaoDefesa;
}

export interface PeriodoRelatorio {
  inicio: string;
  fim: string;
}

export interface DefesaRelatorioItem {
  banca_id: string;
  tcc_id: string;
  tcc_titulo: string;
  autor_nome: string;
  orientador_nome: string;
  curso_nome: string;
  inicio: string;
  fim: string;
  tipo_local: TipoLocal;
  local: string;
  situacao: SituacaoDefesa;
}

export interface DiaDefesasRelatorio {
  data: string;
  total: number;
  realizadas: number;
  agendadas: number;
  defesas: DefesaRelatorioItem[];
}

export interface RelatorioDefesas {
  periodo: PeriodoRelatorio;
  total: number;
  realizadas: number;
  agendadas: number;
  dias: DiaDefesasRelatorio[];
}

const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

const SIGLAS_CURSOS: Record<string, string> = {
  ENG_COMPUTACAO: "ECP",
  "Engenharia de Computação": "ECP",
  SISTEMAS_INFORMACAO: "SI",
  "Sistemas de Informação": "SI",
  LICENCIATURA_COMPUTACAO: "LIC",
  "Licenciatura em Computação": "LIC",
};

function doisDigitos(n: number): string {
  return String(n).padStart(2, "0");
}

export function semestreAtual(referencia = new Date()): string {
  const ano = referencia.getFullYear();
  const sem = referencia.getMonth() + 1 <= 6 ? 1 : 2;
  return `${ano}.${sem}`;
}

export function mesAtual(referencia = new Date()): string {
  return `${referencia.getFullYear()}-${doisDigitos(referencia.getMonth() + 1)}`;
}

export function anoAtual(referencia = new Date()): string {
  return String(referencia.getFullYear());
}

/** Retorna inicio e fim (AAAA-MM-DD) do mes atual, para inicializar o intervalo personalizado. */
export function intervaloMesAtual(referencia = new Date()): { de: string; ate: string } {
  const ano = referencia.getFullYear();
  const mes = referencia.getMonth() + 1;
  const ultimoDia = new Date(ano, mes, 0).getDate();
  return {
    de: `${ano}-${doisDigitos(mes)}-01`,
    ate: `${ano}-${doisDigitos(mes)}-${doisDigitos(ultimoDia)}`,
  };
}

/** Lista os ultimos semestres em ordem decrescente (mais recente primeiro). */
export function listarSemestresRelatorio(quantidade = 6, referencia = new Date()): string[] {
  let ano = referencia.getFullYear();
  let sem = referencia.getMonth() + 1 <= 6 ? 1 : 2;
  const lista: string[] = [];

  for (let i = 0; i < quantidade; i++) {
    lista.push(`${ano}.${sem}`);
    if (sem === 2) {
      sem = 1;
    } else {
      sem = 2;
      ano -= 1;
    }
  }
  return lista;
}

/** Lista os anos disponiveis (inclui o proximo ano para defesas agendadas). */
export function listarAnosRelatorio(anteriores = 3, referencia = new Date()): string[] {
  const atual = referencia.getFullYear();
  const lista: string[] = [String(atual + 1)];
  for (let i = 0; i <= anteriores; i++) {
    lista.push(String(atual - i));
  }
  return lista;
}

/** Formata data pura (AAAA-MM-DD) para cabecalho de agrupamento: "Quarta, 25/11/2026". */
export function formatarDiaCabecalho(dataIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  if (!match) return dataIso;
  const ano = Number(match[1]);
  const mes = Number(match[2]);
  const dia = Number(match[3]);
  const dataLocal = new Date(ano, mes - 1, dia);
  const diaSemana = DIAS_SEMANA[dataLocal.getDay()] ?? "";
  return `${diaSemana}, ${match[3]}/${match[2]}/${match[1]}`;
}

/** Extrai o horario HH:MM direto da string ISO local enviada pela API (evita deslocamento de fuso). */
export function formatarHorarioIso(iso: string | null | undefined): string {
  if (!iso) return "—";
  const match = /T(\d{2}:\d{2})/.exec(iso);
  if (match) return match[1];
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** Formata AAAA-MM para rotulo legivel (ex.: "Novembro/2026"). */
export function formatarMesRotulo(mesIso: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(mesIso);
  if (!match) return mesIso;
  const indice = Number(match[2]) - 1;
  const nome = MESES[indice] ?? match[2];
  return `${nome}/${match[1]}`;
}

/** Retorna sigla curta do curso para a tabela (ECP, SI, LIC), com fallback para nomeDoCurso. */
export function siglaDoCurso(curso: string | null | undefined): string {
  if (!curso) return "—";
  return SIGLAS_CURSOS[curso] ?? nomeDoCurso(curso);
}

export function construirParams(filtros: FiltrosRelatorioDefesas): Record<string, string> {
  const params: Record<string, string> = {};

  if (filtros.tipoPeriodo === "MES" && filtros.mes) {
    params.mes = filtros.mes;
  } else if (filtros.tipoPeriodo === "SEMESTRE" && filtros.semestre) {
    params.semestre = filtros.semestre;
  } else if (filtros.tipoPeriodo === "ANO" && filtros.ano) {
    params.ano = filtros.ano;
  } else if (filtros.tipoPeriodo === "INTERVALO") {
    if (filtros.de) params.de = filtros.de;
    if (filtros.ate) params.ate = filtros.ate;
  }

  if (filtros.curso) params.curso = filtros.curso;
  if (filtros.situacao) params.situacao = filtros.situacao;

  return params;
}

/** Consulta GET /api/relatorios/defesas/ (D1 8.5 · RBN52). */
export async function getRelatorioDefesas(filtros: FiltrosRelatorioDefesas): Promise<RelatorioDefesas> {
  const params = construirParams(filtros);
  return api<RelatorioDefesas>("/relatorios/defesas/", {
    params: Object.keys(params).length > 0 ? params : undefined,
  });
}

export type FormatoExportacao = "xlsx" | "pdf";

/** Consulta GET /api/relatorios/defesas/exportar/ (D2 8.4): o arquivo com os filtros ativos. */
export async function exportarRelatorioDefesas(
  filtros: FiltrosRelatorioDefesas,
  formato: FormatoExportacao,
): Promise<ArquivoBaixado> {
  return baixar(
    "/relatorios/defesas/exportar/",
    { ...construirParams(filtros), formato },
    `relatorio-defesas.${formato}`,
  );
}

/**
 * D2 (8.4): leva os filtros do dashboard para o relatório de defesas, onde fica a
 * exportação. Semestre e intervalo passam iguais; "últimos 5 semestres" e "sem
 * período" caem no semestre atual do relatório. A área não existe no relatório.
 */
export function buscaDoRelatorioPeloDashboard(filtros: {
  curso?: string;
  periodo?: string;
  data_inicio?: string;
  data_fim?: string;
}): string {
  const busca = new URLSearchParams();
  if (filtros.periodo === "PERSONALIZADO" && filtros.data_inicio && filtros.data_fim) {
    busca.set("de", filtros.data_inicio);
    busca.set("ate", filtros.data_fim);
  } else if (filtros.periodo && /^\d{4}\.[12]$/.test(filtros.periodo)) {
    busca.set("semestre", filtros.periodo);
  }
  if (filtros.curso) busca.set("curso", filtros.curso);
  const texto = busca.toString();
  return texto ? `?${texto}` : "";
}
