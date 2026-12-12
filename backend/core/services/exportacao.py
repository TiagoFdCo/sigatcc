"""D2 (8.4): exportacao do relatorio de defesas em planilha (.xlsx) ou PDF.

Usa exatamente os filtros e a consulta do relatorio da tela (8.5, RBN52):
mes, semestre, ano, de/ate, curso e situacao. A unica coisa nova e `formato`.
Meta (RNF04): o arquivo sai em ate 10 s.
"""

from dataclasses import dataclass

from django.utils import timezone
from rest_framework.exceptions import ValidationError

from core.models import Curso
from core.services import exportacao_arquivos as arquivos
from core.services import relatorio

CURSOS = {
    "ENG_COMPUTACAO": "Engenharia de Computação",
    "SISTEMAS_INFORMACAO": "Sistemas de Informação",
    "LICENCIATURA_COMPUTACAO": "Licenciatura em Computação",
}
SITUACOES = {
    None: "Todas",
    relatorio.REALIZADA: "Realizadas",
    relatorio.AGENDADA: "Agendadas",
}
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PDF = "application/pdf"


@dataclass(frozen=True)
class Arquivo:
    conteudo: bytes
    tipo: str
    nome: str


def nome_do_curso(codigo):
    return CURSOS.get(codigo, codigo)


def ler_formato(params):
    formato = (params.get("formato") or "").lower()
    if formato not in ("xlsx", "pdf"):
        raise ValidationError({"formato": "Use xlsx ou pdf."})
    return formato


def _data(dia):
    return dia.strftime("%d/%m/%Y")


def descrever_filtros(filtros):
    """Os filtros ativos, no topo do arquivo, na linguagem da tela."""
    intervalo = filtros["intervalo"]
    curso = "Todos"
    if filtros.get("curso"):
        encontrado = Curso.objects.filter(pk=filtros["curso"]).first()
        curso = nome_do_curso(encontrado.nome) if encontrado else "Curso não encontrado"
    return [
        ("Período", f"{_data(intervalo.inicio)} a {_data(intervalo.fim)}"),
        ("Curso", curso),
        ("Situação", SITUACOES[filtros.get("situacao")]),
    ]


def nome_do_arquivo(filtros, formato):
    intervalo = filtros["intervalo"]
    return f"relatorio-defesas_{intervalo.inicio.isoformat()}_a_{intervalo.fim.isoformat()}.{formato}"


def exportar(params, usuario, agora=None):
    """Valida os filtros, consulta como o relatorio (mesmo escopo) e gera o arquivo."""
    formato = ler_formato(params)
    filtros = relatorio.ler_filtros(params)
    agora = agora or timezone.now()
    dados = relatorio.relatorio_defesas(filtros, usuario, agora)
    gerar = arquivos.gerar_xlsx if formato == "xlsx" else arquivos.gerar_pdf
    conteudo = gerar(
        dados,
        descrever_filtros(filtros),
        timezone.localtime(agora),
        usuario.nome_completo,
        nome_do_curso,
    )
    return Arquivo(
        conteudo=conteudo,
        tipo=XLSX if formato == "xlsx" else PDF,
        nome=nome_do_arquivo(filtros, formato),
    )
