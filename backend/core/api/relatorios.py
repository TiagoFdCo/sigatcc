"""D1 (8.5): GET /api/relatorios/defesas/ (RBN52).

Mesmo publico do dashboard (PainelDeGestao): docente, secretaria e administrador.
Cada um ve so as defesas dos TCCs do seu escopo (RD29, RBN56): o orientador, as
dos proprios orientandos.
"""

from django.http import HttpResponse
from rest_framework.response import Response
from rest_framework.views import APIView

from core.api.permissions import PainelDeGestao
from core.services import exportacao as servico_exportacao
from core.services import relatorio as servico


class RelatorioDefesasView(APIView):
    """Defesas por dia. Periodo: ?mes=AAAA-MM, ?semestre=AAAA.S, ?ano=AAAA ou
    ?de=AAAA-MM-DD&ate=AAAA-MM-DD (sem nada, o semestre atual). Tambem
    ?curso=<id> e ?situacao=REALIZADA|AGENDADA."""

    permission_classes = [PainelDeGestao]

    def get(self, request):
        filtros = servico.ler_filtros(request.query_params)
        return Response(servico.relatorio_defesas(filtros, request.user))


class ExportarRelatorioDefesasView(APIView):
    """D2 (8.4): GET /api/relatorios/defesas/exportar/?formato=xlsx|pdf.

    Aceita os mesmos filtros do relatorio (mes, semestre, ano, de/ate, curso e
    situacao) e o mesmo publico. Devolve o arquivo para baixar.
    """

    permission_classes = [PainelDeGestao]

    def get(self, request):
        arquivo = servico_exportacao.exportar(request.query_params, request.user)
        resposta = HttpResponse(arquivo.conteudo, content_type=arquivo.tipo)
        resposta["Content-Disposition"] = f'attachment; filename="{arquivo.nome}"'
        resposta["Cache-Control"] = "no-store"
        return resposta
