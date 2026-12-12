"""Indicadores do dashboard: C8 (8.1) e D1 (8.2 filtros, 8.5 defesas por dia).

Sem filtros, os numeros seguem o C8: situacao atual dos TCCs ativos
(RBN20-RBN23, RD17, RD19).

Com filtros (RBN24: curso, periodo e area), todos os graficos usam o mesmo
recorte. A contagem por periodo segue a RD33:
- um TCC conta como "em desenvolvimento" num periodo se foi cadastrado ate o
  fim dele e nao estava concluido nesse fim (assim conta em todos os semestres
  entre o cadastro e a conclusao);
- um TCC concluido conta no periodo em que foi concluido: data da banca
  (apresentado), data da publicacao (aprovado por publicacao) ou data da
  mudanca de situacao (nao apresentado).
"""

from collections import defaultdict
from datetime import date, datetime, time

from django.db.models import (
    Case,
    Count,
    DateField,
    DateTimeField,
    F,
    OuterRef,
    Q,
    Subquery,
    Value,
    When,
)
from django.db.models.functions import Coalesce, TruncDate
from django.utils import timezone

from core.models import (
    TCC,
    Banca,
    Docente,
    HistoricoStatus,
    StatusTCC,
    TipoMembroBanca,
)
from core.services import periodo as p

CONCLUIDOS = {
    StatusTCC.APRESENTADO: "apresentados",
    StatusTCC.NAO_APRESENTADO: "nao_apresentados",
    StatusTCC.APROVADO_POR_PUBLICACAO: "aprovados_publicacao",
}


# ---------------------------------------------------------------- Filtros
def ler_filtros(params):
    """Le e valida ?curso=, ?area=, ?periodo=, ?data_inicio= e ?data_fim=."""
    return {
        "curso": p.ler_uuid(params, "curso", "Curso inválido."),
        "area": p.ler_uuid(params, "area", "Área de conhecimento inválida."),
        "intervalo": p.intervalo_do_dashboard(params),
        "periodo": (params.get("periodo") or "").strip(),
    }


def _tccs(filtros):
    qs = TCC.objects.filter(ativo=True)  # RD17: inativado nao entra
    if filtros.get("curso"):
        qs = qs.filter(curso_id=filtros["curso"])
    if filtros.get("area"):
        qs = qs.filter(area_conhecimento_id=filtros["area"])
    return qs


def com_datas(qs):
    """Anota data_inicio (cadastro) e data_conclusao (None se em desenvolvimento)."""
    mudanca = (
        HistoricoStatus.objects.filter(tcc=OuterRef("pk"), status=OuterRef("status"))
        .order_by("-data_alteracao")
        .values("data_alteracao")[:1]
    )
    propria = Case(
        When(status=StatusTCC.APRESENTADO, then=TruncDate("banca__data_hora_inicio")),
        When(
            status=StatusTCC.APROVADO_POR_PUBLICACAO,
            then=F("publicacao__data_publicacao"),
        ),
        default=Value(None),
        output_field=DateField(),
    )
    return qs.annotate(
        data_inicio=TruncDate("data_cadastro"),
        data_conclusao=Case(
            When(status=StatusTCC.EM_DESENVOLVIMENTO, then=Value(None)),
            default=Coalesce(
                propria,
                TruncDate(Subquery(mudanca, output_field=DateTimeField())),
                TruncDate("data_cadastro"),
            ),
            output_field=DateField(),
        ),
    )


def _q_em_desenvolvimento(intervalo):
    return Q(data_inicio__lte=intervalo.fim) & (
        Q(data_conclusao__isnull=True) | Q(data_conclusao__gt=intervalo.fim)
    )


def _q_concluido(status, intervalo):
    return Q(
        status=status,
        data_conclusao__gte=intervalo.inicio,
        data_conclusao__lte=intervalo.fim,
    )


def _contagens(qs, intervalo):
    """Os 4 indicadores de RBN20, RBN21 e RD19 numa unica consulta."""
    if intervalo is None:
        agregados = {
            "em_desenvolvimento": Count(
                "pk", filter=Q(status=StatusTCC.EM_DESENVOLVIMENTO)
            ),
            **{
                chave: Count("pk", filter=Q(status=s))
                for s, chave in CONCLUIDOS.items()
            },
        }
    else:
        agregados = {
            "em_desenvolvimento": Count("pk", filter=_q_em_desenvolvimento(intervalo)),
            **{
                chave: Count("pk", filter=_q_concluido(s, intervalo))
                for s, chave in CONCLUIDOS.items()
            },
        }
    return com_datas(qs).aggregate(**agregados)


# ------------------------------------------------------------ Carga docente
def _orientacoes_por_docente(qs, intervalo):
    """RBN22: TCCs em desenvolvimento por orientador, dentro do recorte."""
    if intervalo is None:
        em_dev = qs.filter(status=StatusTCC.EM_DESENVOLVIMENTO)
    else:
        em_dev = com_datas(qs).filter(_q_em_desenvolvimento(intervalo))
    por_docente = dict(
        em_dev.values("orientador_id")
        .annotate(n=Count("pk"))
        .values_list("orientador_id", "n")
    )
    return [
        {
            "id": str(d["usuario_id"]),
            "nome": d["usuario__nome_completo"],
            "qtd_orientacoes": por_docente.get(d["usuario_id"], 0),
        }
        for d in Docente.objects.values("usuario_id", "usuario__nome_completo")
    ]


def _momento(dia, fim_do_dia=False):
    return timezone.make_aware(
        datetime.combine(dia, time.max if fim_do_dia else time.min)
    )


def _bancas(filtros, intervalo):
    bancas = Banca.objects.all()
    if filtros.get("curso"):
        bancas = bancas.filter(tcc__curso_id=filtros["curso"])
    if filtros.get("area"):
        bancas = bancas.filter(tcc__area_conhecimento_id=filtros["area"])
    if intervalo is not None:
        bancas = bancas.filter(
            data_hora_inicio__gte=_momento(intervalo.inicio),
            data_hora_inicio__lte=_momento(intervalo.fim, fim_do_dia=True),
        )
    return bancas


def _bancas_por_docente(filtros, intervalo):
    """RBN23: participacoes em banca dentro do recorte, separadas em titular e
    suplente. `qtd_bancas` e a soma das duas (mantida para quem ja a usa)."""
    filtrado = bool(filtros.get("curso") or filtros.get("area") or intervalo)
    condicao = Q()
    if filtrado:
        condicao = Q(
            usuario__participacoes_banca__banca__in=_bancas(filtros, intervalo)
        )
    titular = condicao & Q(
        usuario__participacoes_banca__tipo_membro=TipoMembroBanca.TITULAR
    )
    suplente = condicao & Q(
        usuario__participacoes_banca__tipo_membro=TipoMembroBanca.SUPLENTE
    )
    return [
        {
            "id": str(d["usuario_id"]),
            "nome": d["usuario__nome_completo"],
            "qtd_bancas": d["qtd_bancas"],
            "qtd_titular": d["qtd_titular"],
            "qtd_suplente": d["qtd_suplente"],
        }
        for d in Docente.objects.annotate(
            qtd_bancas=Count("usuario__participacoes_banca", filter=condicao),
            qtd_titular=Count("usuario__participacoes_banca", filter=titular),
            qtd_suplente=Count("usuario__participacoes_banca", filter=suplente),
        ).values(
            "usuario_id",
            "usuario__nome_completo",
            "qtd_bancas",
            "qtd_titular",
            "qtd_suplente",
        )
    ]


# --------------------------------------------------- Series do dashboard
def _semestres_do_grafico(filtros):
    periodo, intervalo = filtros.get("periodo"), filtros.get("intervalo")
    if intervalo is not None and p.RE_SEMESTRE.match(periodo or ""):
        return [periodo]
    if intervalo is not None and periodo == p.PERSONALIZADO:
        hoje = p.hoje()
        # o grafico mostra no maximo 10 anos e nada depois do ano corrente
        limite = p.Intervalo(
            max(intervalo.inicio, date(hoje.year - 10, 1, 1)),
            min(intervalo.fim, date(hoje.year, 12, 31)),
        )
        if limite.fim >= limite.inicio:
            return p.semestres_no_intervalo(limite)
    return p.ultimos_semestres(5)


def _por_semestre(qs, filtros):
    """RD33: grafico de TCCs por semestre (em desenvolvimento e concluidos)."""
    serie = []
    for semestre in _semestres_do_grafico(filtros):
        contagens = _contagens(qs, p.intervalo_do_semestre(semestre))
        serie.append({"semestre": semestre, **contagens})
    return serie


def defesas_por_dia(bancas, agora=None):
    """RBN52 e RBN53: defesas agrupadas por dia, realizadas e agendadas.

    Realizada: o horario da banca (inicio + 2 h) ja terminou.
    """
    agora = agora or timezone.now()
    dias = defaultdict(lambda: {"total": 0, "realizadas": 0, "agendadas": 0})
    for banca in bancas.only("data_hora_inicio").order_by("data_hora_inicio"):
        dia = timezone.localdate(banca.data_hora_inicio)
        chave = "realizadas" if banca.data_hora_fim <= agora else "agendadas"
        dias[dia]["total"] += 1
        dias[dia][chave] += 1
    return [
        {"data": dia.isoformat(), **valores} for dia, valores in sorted(dias.items())
    ]


# ------------------------------------------------------------------ Entrada
def obter_metricas_dashboard(usuario, filtros=None):
    """Indicadores do dashboard, com ou sem filtros (8.1 e 8.2)."""
    filtros = filtros or {}
    intervalo = filtros.get("intervalo")
    qs = _tccs(filtros)
    contagens = _contagens(qs, intervalo)

    intervalo_defesas = intervalo or p.intervalo_do_semestre(p.semestre_de(p.hoje()))
    return {
        **contagens,
        "total_tccs": sum(contagens.values()),
        "orientacoes_por_docente": _orientacoes_por_docente(qs, intervalo),
        "bancas_por_docente": _bancas_por_docente(filtros, intervalo),
        "por_semestre": _por_semestre(qs, filtros),
        # RBN53: defesas por dia no periodo (sem periodo, no semestre atual)
        "defesas_por_dia": defesas_por_dia(_bancas(filtros, intervalo_defesas)),
        "periodo": intervalo.como_dict() if intervalo else None,
        "filtrado_no_servidor": True,
    }
