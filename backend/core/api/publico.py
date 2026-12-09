"""D3b (9.2): consulta publica dos TCCs, sem login (RAN e dicionario da EAP 9.2).

- GET /api/publico/tccs/?busca=&curso=&area=&ano=&pagina=   lista
- GET /api/publico/tccs/{id}/                               detalhe
- GET /api/publico/tccs/{id}/arquivo/                       PDF (so texto completo)
- GET /api/publico/filtros/                                 cursos, areas e anos

So entram TCCs ativos, concluidos (apresentados em banca ou aprovados por
publicacao) e com visibilidade publica (D3a). TCC restrito, em andamento ou
inativo responde 404, como se nao existisse. Sem e-mail, CPF ou matricula
(RNF12): so nomes, curso, area, ano e o link do trabalho.
"""

from django.db.models import Q
from django.db.models.functions import ExtractYear
from django.http import FileResponse
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.settings import api_settings
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from core.models import TCC, AreaConhecimento, Curso, StatusTCC, Visibilidade
from core.services import arquivo_tcc as servico_arquivo
from core.services import periodo
from core.services import visibilidade as regras

CONCLUIDOS = (StatusTCC.APRESENTADO, StatusTCC.APROVADO_POR_PUBLICACAO)
POR_PAGINA = 20


def tccs_publicos():
    return (
        TCC.objects.filter(
            ativo=True, status__in=CONCLUIDOS, visibilidade__in=regras.PUBLICAS
        )
        .select_related(
            "autor__usuario",
            "orientador__usuario",
            "coorientador__usuario",
            "curso",
            "area_conhecimento",
            "banca",
            "publicacao",
        )
        .order_by("-data_cadastro")
    )


def _relacionado(tcc, nome):
    """A banca ou a publicacao do TCC, ou None (o OneToOne reverso levanta erro)."""
    try:
        return getattr(tcc, nome)
    except AttributeError:
        return None


def ano_de_conclusao(tcc):
    publicacao = _relacionado(tcc, "publicacao")
    if tcc.status == StatusTCC.APROVADO_POR_PUBLICACAO and publicacao:
        return publicacao.data_publicacao.year
    banca = _relacionado(tcc, "banca")
    if banca:
        return timezone.localtime(banca.data_hora_inicio).year
    return timezone.localtime(tcc.data_cadastro).year


class TccPublicoSerializer(serializers.ModelSerializer):
    autor_nome = serializers.CharField(source="autor.usuario.nome_completo")
    orientador_nome = serializers.CharField(source="orientador.usuario.nome_completo")
    coorientador_nome = serializers.CharField(
        source="coorientador.usuario.nome_completo", allow_null=True, default=None
    )
    curso_nome = serializers.CharField(source="curso.nome")
    area_nome = serializers.CharField(source="area_conhecimento.nome")
    ano = serializers.SerializerMethodField()
    link = serializers.SerializerMethodField()
    texto_completo = serializers.SerializerMethodField()

    class Meta:
        model = TCC
        fields = [
            "id",
            "titulo",
            "subtitulo",
            "autor_nome",
            "orientador_nome",
            "coorientador_nome",
            "curso_nome",
            "area_nome",
            "modalidade",
            "ano",
            "link",
            "texto_completo",
        ]

    def get_ano(self, obj):
        return ano_de_conclusao(obj)

    def get_link(self, obj):
        return regras.link_do_trabalho(obj)

    def get_texto_completo(self, obj):
        return obj.visibilidade == Visibilidade.PUBLICO_TEXTO_COMPLETO and bool(
            obj.arquivo_tcc_path
        )


class LimiteConsultaPublica(ScopedRateThrottle):
    """Limite por IP; le a taxa na hora (a variavel de ambiente muda sem deploy de codigo)."""

    def get_rate(self):
        return api_settings.DEFAULT_THROTTLE_RATES.get(self.scope)


class _Publica(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [LimiteConsultaPublica]
    throttle_scope = "consulta_publica"


def _inteiro(params, nome):
    valor = params.get(nome)
    if not valor:
        return None
    try:
        return int(valor)
    except ValueError:
        raise ValidationError({nome: "Use um número."}) from None


def _uuid(params, nome):
    return periodo.ler_uuid(params, nome, f"{nome.capitalize()} inválido.")


class ConsultaPublicaView(_Publica):
    def get(self, request):
        params = request.query_params
        consulta = tccs_publicos()
        busca = (params.get("busca") or "").strip()
        if busca:
            consulta = consulta.filter(
                Q(titulo__icontains=busca)
                | Q(subtitulo__icontains=busca)
                | Q(autor__usuario__nome_completo__icontains=busca)
                | Q(orientador__usuario__nome_completo__icontains=busca)
            )
        curso = _uuid(params, "curso")
        if curso:
            consulta = consulta.filter(curso_id=curso)
        area = _uuid(params, "area")
        if area:
            consulta = consulta.filter(area_conhecimento_id=area)
        ano = _inteiro(params, "ano")
        if ano:
            consulta = consulta.filter(
                Q(status=StatusTCC.APROVADO_POR_PUBLICACAO, publicacao__data_publicacao__year=ano)
                | Q(status=StatusTCC.APRESENTADO, banca__data_hora_inicio__year=ano)
            )
        pagina = max(_inteiro(params, "pagina") or 1, 1)
        total = consulta.count()
        inicio = (pagina - 1) * POR_PAGINA
        itens = consulta[inicio : inicio + POR_PAGINA]
        return Response(
            {
                "total": total,
                "pagina": pagina,
                "por_pagina": POR_PAGINA,
                "resultados": TccPublicoSerializer(itens, many=True).data,
            }
        )


def _tcc_publico(tcc_id):
    tcc = tccs_publicos().filter(pk=tcc_id).first()
    if tcc is None:
        raise NotFound("TCC não encontrado na consulta pública.")
    return tcc


class TccPublicoView(_Publica):
    def get(self, request, tcc_id):
        return Response(TccPublicoSerializer(_tcc_publico(tcc_id)).data)


class ArquivoPublicoView(_Publica):
    def get(self, request, tcc_id):
        tcc = _tcc_publico(tcc_id)
        if tcc.visibilidade != Visibilidade.PUBLICO_TEXTO_COMPLETO:
            raise NotFound("Este TCC não tem o texto completo público.")
        return FileResponse(
            servico_arquivo.abrir_arquivo(tcc),
            content_type="application/pdf",
            # sem matricula no nome do arquivo publico (RNF12)
            filename=f"TCC-{str(tcc.pk)[:8]}.pdf",
        )


class FiltrosPublicosView(_Publica):
    def get(self, request):
        publicos = tccs_publicos()
        anos = set(
            publicos.filter(status=StatusTCC.APRESENTADO, banca__isnull=False)
            .annotate(a=ExtractYear("banca__data_hora_inicio"))
            .values_list("a", flat=True)
        ) | set(
            publicos.filter(
                status=StatusTCC.APROVADO_POR_PUBLICACAO, publicacao__isnull=False
            )
            .annotate(a=ExtractYear("publicacao__data_publicacao"))
            .values_list("a", flat=True)
        )
        return Response(
            {
                "cursos": [
                    {"id": str(c.pk), "nome": c.nome}
                    for c in Curso.objects.order_by("nome")
                ],
                "areas": [
                    {"id": str(a.pk), "nome": a.nome}
                    for a in AreaConhecimento.objects.order_by("nome")
                ],
                "anos": sorted(anos, reverse=True),
            }
        )
