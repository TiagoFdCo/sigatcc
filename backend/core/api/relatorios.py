"""D1 (8.5): GET /api/relatorios/defesas/ (RBN52).

Mesmo publico do dashboard (PainelDeGestao): docente, secretaria e administrador.
"""

from rest_framework.response import Response
from rest_framework.views import APIView

from core.api.permissions import PainelDeGestao
from core.services import relatorio as servico


class RelatorioDefesasView(APIView):
    """Defesas por dia. Periodo: ?mes=AAAA-MM, ?semestre=AAAA.S, ?ano=AAAA ou
    ?de=AAAA-MM-DD&ate=AAAA-MM-DD (sem nada, o semestre atual). Tambem
    ?curso=<id> e ?situacao=REALIZADA|AGENDADA."""

    permission_classes = [PainelDeGestao]

    def get(self, request):
        filtros = servico.ler_filtros(request.query_params)
        return Response(servico.relatorio_defesas(filtros))
