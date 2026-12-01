"""D11 (5.4): rotas do arquivo do TCC (RBN59).

- POST /api/tccs/{id}/arquivo/                multipart, campo "arquivo" (PDF)
- GET  /api/tccs/{id}/arquivo/                baixa o PDF (quem ve o TCC ou a banca)
- GET  /api/acesso-externo/{token}/arquivo/   o membro externo, pelo token
"""

from django.http import FileResponse
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import get_object_or_404
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.api.auth import ip_da_requisicao
from core.api.serializers import TCCDetalheSerializer
from core.models import TCC
from core.services import acesso_externo as servico_acesso_externo
from core.services import arquivo_tcc as servico
from core.services import escopo


def _pdf(tcc):
    return FileResponse(
        servico.abrir_arquivo(tcc),
        content_type="application/pdf",
        filename=servico.nome_para_download(tcc),
    )


class ArquivoTccView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser]

    def get(self, request, tcc_id):
        tcc = get_object_or_404(TCC.objects.select_related("autor"), pk=tcc_id)
        if not servico.pode_baixar(request.user, tcc):
            escopo.registrar_acesso_negado(request.user, tcc, "GET arquivo do TCC")
            raise PermissionDenied("Você não tem acesso a este TCC.")
        return _pdf(tcc)

    def post(self, request, tcc_id):
        tcc = servico.enviar_arquivo(
            tcc_id=tcc_id, arquivo=request.FILES.get("arquivo"), usuario=request.user
        )
        tcc = TCC.objects.get(pk=tcc.pk)
        return Response(
            TCCDetalheSerializer(tcc, context={"request": request}).data, status=201
        )


class ArquivoExternoView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, token):
        acesso = servico_acesso_externo.validar_token(token)
        servico_acesso_externo.registrar_acesso(acesso, ip_da_requisicao(request))
        return _pdf(acesso.banca.tcc)
