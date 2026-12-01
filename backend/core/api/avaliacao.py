"""D12 (6.4): rotas da avaliacao da banca (RBN60, RD28).

- GET  /api/bancas/{id}/avaliacao/          painel da avaliacao
- POST /api/bancas/{id}/avaliacao/          o membro logado envia nota e parecer
- POST /api/bancas/{id}/substituicao/       Professor de TCC: suplente no lugar do titular
- POST /api/bancas/{id}/correcao-nota/      Professor de TCC: corrige uma nota, com motivo
- GET/POST /api/acesso-externo/{token}/avaliacao/   o membro externo, pelo token (RD32)
"""

from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from core.api.auth import ip_da_requisicao
from core.models import Banca, TipoLocal, TipoMembroBanca, TipoUsuario
from core.services import acesso_externo as servico_acesso_externo
from core.services import avaliacao as servico

# ------------------------------------------------------------------ Entrada
ERROS_NOTA = {
    "required": "A nota vai de 0 a 10.",
    "null": "A nota vai de 0 a 10.",
    "invalid": "A nota vai de 0 a 10.",
    "min_value": "A nota vai de 0 a 10.",
    "max_value": "A nota vai de 0 a 10.",
    "max_digits": "A nota vai de 0 a 10.",
    "max_whole_digits": "A nota vai de 0 a 10.",
    "max_decimal_places": "Use até duas casas decimais, como 8,75.",
}


class NotaField(serializers.DecimalField):
    """Nota de 0 a 10 com ate 2 casas. Aceita virgula ("8,75")."""

    def __init__(self, **kwargs):
        super().__init__(
            max_digits=4,
            decimal_places=2,
            min_value=0,
            max_value=10,
            error_messages=ERROS_NOTA,
            **kwargs,
        )

    def to_internal_value(self, data):
        if isinstance(data, str):
            data = data.strip().replace(",", ".")
        return super().to_internal_value(data)


class LancarAvaliacaoSerializer(serializers.Serializer):
    nota = NotaField()
    parecer = serializers.CharField(
        allow_blank=True,
        error_messages={
            "required": "Escreva o parecer. Ele é obrigatório e vai para a ata da banca."
        },
    )
    presente = serializers.BooleanField()


class SubstituicaoSerializer(serializers.Serializer):
    titular = serializers.UUIDField(help_text="id da participacao do titular ausente")
    suplente = serializers.UUIDField(help_text="id da participacao do suplente")


class CorrecaoNotaSerializer(serializers.Serializer):
    participacao = serializers.UUIDField()
    nota = NotaField()
    motivo = serializers.CharField(allow_blank=True)


# ------------------------------------------------------------------- Saida
def _iso(valor):
    return serializers.DateTimeField().to_representation(valor) if valor else None


def _nota(valor):
    return None if valor is None else f"{valor:.2f}"


def _papel(participacao, banca):
    usuario = participacao.usuario
    externo = usuario.tipo_usuario == TipoUsuario.MEMBRO_EXTERNO
    if participacao.tipo_membro == TipoMembroBanca.SUPLENTE:
        if participacao.substituiu_titular:
            return "Suplente · substitui titular"
        return "Suplente"
    if usuario.pk == banca.tcc.orientador_id:
        return "Orientador · titular"
    return "Membro externo · titular" if externo else "Titular"


def _local(banca):
    if banca.tipo_local == TipoLocal.REMOTO:
        return banca.link_remoto
    return f"Bloco {banca.bloco} · Sala {banca.sala}"


def painel(banca, usuario, agora=None):
    """O que a tela de avaliacao mostra para quem consulta."""
    agora = agora or timezone.now()
    participacoes = servico._participacoes(banca)
    minha = next((p for p in participacoes if p.usuario_id == usuario.pk), None)
    gerencia = servico.pode_gerenciar(usuario)
    nota_final = servico.calcular_nota_final(participacoes)

    membros = []
    for p in participacoes:
        avaliacao = servico._avaliacao_de(p)
        ver_detalhe = gerencia or p is minha
        membros.append(
            {
                "participacao_id": str(p.pk),
                "usuario_id": str(p.usuario_id),
                "nome": p.usuario.nome_completo,
                "tipo_membro": p.tipo_membro,
                "membro_externo": p.usuario.tipo_usuario == TipoUsuario.MEMBRO_EXTERNO,
                "papel": _papel(p, banca),
                "em_exercicio": servico.em_exercicio(p),
                "presente": p.presente,
                "substituiu_titular": p.substituiu_titular,
                "situacao": servico.situacao_do_membro(p, banca, agora),
                "nota": _nota(avaliacao.nota) if avaliacao else None,
                "enviada_em": _iso(avaliacao.lancada_em) if avaliacao else None,
                "parecer": avaliacao.parecer if (avaliacao and ver_detalhe) else None,
                "voce": p is minha,
            }
        )

    minha_avaliacao = servico._avaliacao_de(minha) if minha else None
    motivo = servico.motivo_para_nao_avaliar(minha, banca, agora)
    enviadas = [
        servico._avaliacao_de(p) for p in servico.membros_em_exercicio(participacoes)
    ]
    calculada_em = (
        max(a.lancada_em for a in enviadas) if nota_final is not None else None
    )
    tcc = banca.tcc
    return {
        "banca_id": str(banca.pk),
        "tcc_id": str(tcc.pk),
        "tcc_titulo": tcc.titulo,
        "tcc_status": tcc.status,
        "autor_nome": tcc.autor.usuario.nome_completo,
        "orientador_nome": tcc.orientador.usuario.nome_completo,
        "curso_nome": tcc.curso.nome,
        "data_hora_inicio": _iso(banca.data_hora_inicio),
        "data_hora_fim": _iso(banca.data_hora_fim),
        "tipo_local": banca.tipo_local,
        "local": _local(banca),
        "avaliacao_aberta": servico.avaliacao_aberta(banca, agora),
        "membros": membros,
        "voce": {
            "participacao_id": str(minha.pk) if minha else None,
            "tipo_membro": minha.tipo_membro if minha else None,
            "pode_avaliar": motivo is None,
            "motivo": motivo,
            "avaliacao": (
                {
                    "nota": _nota(minha_avaliacao.nota),
                    "parecer": minha_avaliacao.parecer,
                    "presente": True,
                    "enviada_em": _iso(minha_avaliacao.lancada_em),
                }
                if minha_avaliacao
                else None
            ),
            "pode_gerenciar": gerencia,
        },
        "nota_final": _nota(nota_final),
        "nota_final_calculada_em": _iso(calculada_em),
    }


def _banca(banca_id):
    consulta = Banca.objects.select_related(
        "tcc__autor__usuario", "tcc__orientador__usuario", "tcc__curso"
    )
    return get_object_or_404(consulta, pk=banca_id)


# ------------------------------------------------------------------- Rotas
class AvaliacaoBancaView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, banca_id):
        banca = _banca(banca_id)
        servico.checar_leitura(request.user, banca, servico._participacoes(banca))
        return Response(painel(banca, request.user))

    def post(self, request, banca_id):
        banca = _banca(banca_id)
        entrada = LancarAvaliacaoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        servico.lancar_avaliacao(
            banca=banca, usuario=request.user, **entrada.validated_data
        )
        banca = _banca(banca_id)
        return Response(painel(banca, request.user), status=status.HTTP_201_CREATED)


class _GestaoDaBanca(APIView):
    permission_classes = [IsAuthenticated]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if not servico.pode_gerenciar(request.user):
            raise PermissionDenied("Só o Professor de TCC ou o administrador faz isto.")


class SubstituicaoView(_GestaoDaBanca):
    def post(self, request, banca_id):
        banca = _banca(banca_id)
        entrada = SubstituicaoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        servico.registrar_substituicao(
            banca=banca,
            titular_id=entrada.validated_data["titular"],
            suplente_id=entrada.validated_data["suplente"],
            usuario=request.user,
        )
        return Response(painel(_banca(banca_id), request.user))


class CorrecaoNotaView(_GestaoDaBanca):
    def post(self, request, banca_id):
        banca = _banca(banca_id)
        entrada = CorrecaoNotaSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        servico.corrigir_nota(
            banca=banca,
            participacao_id=entrada.validated_data["participacao"],
            nota=entrada.validated_data["nota"],
            motivo=entrada.validated_data["motivo"],
            usuario=request.user,
        )
        return Response(painel(_banca(banca_id), request.user))


class AvaliacaoExternoView(APIView):
    """O membro externo ve e envia a avaliacao pelo token do convite (RD32)."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def _acesso(self, request, token):
        acesso = servico_acesso_externo.validar_token(token)
        servico_acesso_externo.registrar_acesso(acesso, ip_da_requisicao(request))
        return acesso

    def get(self, request, token):
        acesso = self._acesso(request, token)
        banca = _banca(acesso.banca_id)
        return Response(painel(banca, acesso.membro_externo.usuario))

    def post(self, request, token):
        acesso = self._acesso(request, token)
        entrada = LancarAvaliacaoSerializer(data=request.data)
        entrada.is_valid(raise_exception=True)
        usuario = acesso.membro_externo.usuario
        servico.lancar_avaliacao(
            banca=_banca(acesso.banca_id), usuario=usuario, **entrada.validated_data
        )
        return Response(
            painel(_banca(acesso.banca_id), usuario), status=status.HTTP_201_CREATED
        )
