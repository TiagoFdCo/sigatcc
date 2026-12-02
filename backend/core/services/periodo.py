"""Periodos dos indicadores e relatorios (D1: 8.2 e 8.5; RD33, RBN24, RBN52).

Semestre letivo: AAAA.1 vai de 01/01 a 30/06 e AAAA.2 de 01/07 a 31/12. Se o
NUCOMP adotar outro calendario, so este modulo muda.
"""

import calendar
import re
import uuid
from dataclasses import dataclass
from datetime import date

from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework.exceptions import ValidationError

RE_SEMESTRE = re.compile(r"^(\d{4})\.([12])$")
RE_MES = re.compile(r"^(\d{4})-(\d{2})$")
ULTIMOS_5_SEMESTRES = "ULTIMOS_5_SEMESTRES"
PERSONALIZADO = "PERSONALIZADO"
MSG_INTERVALO = "A data final é anterior à inicial."


@dataclass(frozen=True)
class Intervalo:
    inicio: date
    fim: date

    def como_dict(self):
        return {"inicio": self.inicio.isoformat(), "fim": self.fim.isoformat()}


def hoje():
    return timezone.localdate()


def semestre_de(dia):
    return f"{dia.year}.{1 if dia.month <= 6 else 2}"


def intervalo_do_semestre(semestre):
    m = RE_SEMESTRE.match(semestre or "")
    if not m:
        return None
    ano = int(m.group(1))
    if m.group(2) == "1":
        return Intervalo(date(ano, 1, 1), date(ano, 6, 30))
    return Intervalo(date(ano, 7, 1), date(ano, 12, 31))


def semestre_anterior(semestre):
    ano, numero = (int(x) for x in semestre.split("."))
    return f"{ano - 1}.2" if numero == 1 else f"{ano}.1"


def ultimos_semestres(quantidade=5, referencia=None):
    """Os ultimos N semestres, do mais antigo ao atual."""
    atual = semestre_de(referencia or hoje())
    lista = [atual]
    while len(lista) < quantidade:
        lista.insert(0, semestre_anterior(lista[0]))
    return lista


def semestres_no_intervalo(intervalo):
    """Semestres que tocam o intervalo, do mais antigo ao mais novo."""
    lista = [semestre_de(intervalo.fim)]
    while intervalo_do_semestre(lista[0]).inicio > intervalo.inicio:
        lista.insert(0, semestre_anterior(lista[0]))
    return lista


def _data(valor, campo):
    if not valor:
        return None
    dia = parse_date(valor)
    if dia is None:
        raise ValidationError({campo: "Use a data no formato AAAA-MM-DD."})
    return dia


def intervalo_entre(inicio, fim, campo_fim="data_fim"):
    if inicio and fim and fim < inicio:
        raise ValidationError({campo_fim: MSG_INTERVALO})
    return Intervalo(inicio or date(1900, 1, 1), fim or date(2999, 12, 31))


def ler_uuid(params, campo, mensagem):
    valor = params.get(campo)
    if not valor:
        return None
    try:
        return uuid.UUID(str(valor))
    except ValueError:
        raise ValidationError({campo: mensagem}) from None


def intervalo_do_dashboard(params):
    """?periodo= AAAA.S | ULTIMOS_5_SEMESTRES | PERSONALIZADO (com
    ?data_inicio= e/ou ?data_fim=). Sem periodo: None (todos os periodos)."""
    periodo = (params.get("periodo") or "").strip()
    if not periodo:
        return None
    if periodo == ULTIMOS_5_SEMESTRES:
        semestres = ultimos_semestres(5)
        return Intervalo(
            intervalo_do_semestre(semestres[0]).inicio,
            intervalo_do_semestre(semestres[-1]).fim,
        )
    if periodo == PERSONALIZADO:
        inicio = _data(params.get("data_inicio"), "data_inicio")
        fim = _data(params.get("data_fim"), "data_fim")
        if not (inicio or fim):
            raise ValidationError(
                {"data_inicio": "Informe a data inicial, a final ou as duas."}
            )
        return intervalo_entre(inicio, fim)
    intervalo = intervalo_do_semestre(periodo)
    if intervalo is None:
        raise ValidationError(
            {
                "periodo": "Use um semestre (AAAA.1 ou AAAA.2), os últimos 5 semestres "
                "ou um intervalo personalizado."
            }
        )
    return intervalo


def intervalo_do_relatorio(params):
    """RBN52: ?mes=AAAA-MM | ?semestre=AAAA.S | ?ano=AAAA | ?de= e ?ate=.

    Sem nada, o semestre atual."""
    if params.get("mes"):
        m = RE_MES.match(params["mes"])
        if not m or not 1 <= int(m.group(2)) <= 12:
            raise ValidationError({"mes": "Use o mês no formato AAAA-MM."})
        ano, mes = int(m.group(1)), int(m.group(2))
        return Intervalo(
            date(ano, mes, 1), date(ano, mes, calendar.monthrange(ano, mes)[1])
        )
    if params.get("semestre"):
        intervalo = intervalo_do_semestre(params["semestre"])
        if intervalo is None:
            raise ValidationError(
                {"semestre": "Use o semestre no formato AAAA.1 ou AAAA.2."}
            )
        return intervalo
    if params.get("ano"):
        if not re.fullmatch(r"\d{4}", params["ano"]):
            raise ValidationError({"ano": "Use o ano com 4 dígitos."})
        ano = int(params["ano"])
        return Intervalo(date(ano, 1, 1), date(ano, 12, 31))
    if params.get("de") or params.get("ate"):
        inicio = _data(params.get("de"), "de")
        fim = _data(params.get("ate"), "ate")
        if not (inicio and fim):
            raise ValidationError({"ate": "Informe as duas datas do intervalo."})
        return intervalo_entre(inicio, fim, campo_fim="ate")
    return intervalo_do_semestre(semestre_de(hoje()))
