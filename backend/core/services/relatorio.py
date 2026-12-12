"""D1 (8.5): relatorio das defesas realizadas e agendadas por dia (RBN52).

Filtros: periodo (mes, semestre, ano ou intervalo), curso e situacao
(REALIZADA ou AGENDADA). O mesmo recorte alimenta a exportacao (8.4, D2).

Escopo (RD29, RBN56, STK03): o relatorio traz so as defesas dos TCCs que o
usuario pode ver. Orientador ve as dos proprios orientandos; Professor de TCC,
Secretaria e Administrador veem todas. A visao geral das defesas continua no
dashboard, que e publico para a gestao.
"""

from django.utils import timezone
from rest_framework.exceptions import ValidationError

from core.models import DURACAO_DEFESA, TCC, Banca, TipoLocal
from core.services import escopo
from core.services import periodo as p
from core.services.dashboard import _momento

REALIZADA = "REALIZADA"
AGENDADA = "AGENDADA"


def ler_filtros(params):
    situacao = (params.get("situacao") or "").upper() or None
    if situacao not in (None, REALIZADA, AGENDADA):
        raise ValidationError({"situacao": "Use REALIZADA ou AGENDADA."})
    return {
        "intervalo": p.intervalo_do_relatorio(params),
        "curso": p.ler_uuid(params, "curso", "Curso inválido."),
        "situacao": situacao,
    }


def _local(banca):
    if banca.tipo_local == TipoLocal.REMOTO:
        return banca.link_remoto
    return f"Bloco {banca.bloco} · Sala {banca.sala}"


def relatorio_defesas(filtros, usuario, agora=None):
    """Defesas do periodo, so dos TCCs que `usuario` pode ver (RD29, RBN56)."""
    agora = agora or timezone.now()
    visiveis = escopo.filtrar_tccs_visiveis(usuario, TCC.objects.all())
    intervalo = filtros["intervalo"]
    bancas = (
        Banca.objects.filter(
            data_hora_inicio__gte=_momento(intervalo.inicio),
            data_hora_inicio__lte=_momento(intervalo.fim, fim_do_dia=True),
            tcc__ativo=True,
            tcc_id__in=visiveis.values("pk"),
        )
        .select_related("tcc__autor__usuario", "tcc__orientador__usuario", "tcc__curso")
        .order_by("data_hora_inicio")
    )
    if filtros.get("curso"):
        bancas = bancas.filter(tcc__curso_id=filtros["curso"])
    # o fim da defesa e calculado (inicio + 2 h), entao o corte vai pelo inicio
    limite = agora - DURACAO_DEFESA
    if filtros.get("situacao") == REALIZADA:
        bancas = bancas.filter(data_hora_inicio__lte=limite)
    elif filtros.get("situacao") == AGENDADA:
        bancas = bancas.filter(data_hora_inicio__gt=limite)

    dias = {}
    for banca in bancas:
        situacao = REALIZADA if banca.data_hora_fim <= agora else AGENDADA
        dia = timezone.localdate(banca.data_hora_inicio).isoformat()
        grupo = dias.setdefault(
            dia,
            {"data": dia, "total": 0, "realizadas": 0, "agendadas": 0, "defesas": []},
        )
        grupo["total"] += 1
        grupo["realizadas" if situacao == REALIZADA else "agendadas"] += 1
        tcc = banca.tcc
        grupo["defesas"].append(
            {
                "banca_id": str(banca.pk),
                "tcc_id": str(tcc.pk),
                "tcc_titulo": tcc.titulo,
                "autor_nome": tcc.autor.usuario.nome_completo,
                "orientador_nome": tcc.orientador.usuario.nome_completo,
                "curso_nome": tcc.curso.nome,
                "inicio": timezone.localtime(banca.data_hora_inicio).isoformat(),
                "fim": timezone.localtime(banca.data_hora_fim).isoformat(),
                "tipo_local": banca.tipo_local,
                "local": _local(banca),
                "situacao": situacao,
            }
        )
    lista = list(dias.values())
    return {
        "periodo": intervalo.como_dict(),
        "total": sum(d["total"] for d in lista),
        "realizadas": sum(d["realizadas"] for d in lista),
        "agendadas": sum(d["agendadas"] for d in lista),
        "dias": lista,
    }
