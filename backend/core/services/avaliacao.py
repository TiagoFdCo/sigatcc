"""D12 (6.4): avaliacao da defesa pela banca (RBN60, RD28, RD32).

Regras:
- So os 3 titulares em exercicio avaliam. Um suplente so avalia se o Professor
  de TCC registrar que ele substituiu um titular ausente (o titular fica com
  presente=False e o suplente com substituiu_titular=True).
- A avaliacao abre quando termina o horario da banca (inicio + 2 h, D5).
- Nota de 0 a 10 com ate 2 casas e parecer obrigatorio; quem avalia declara que
  esteve presente. Cada membro envia uma vez: depois disso so o Professor de
  TCC corrige a nota, com motivo registrado em LOG_AUDITORIA.
- A nota final e a media das 3 avaliacoes, com 2 casas, e so existe quando os
  3 membros em exercicio enviaram. Nesse momento o TCC passa para APRESENTADO.
- O membro externo avalia pelo token do convite (C16), que vale ate 48 h depois
  do inicio da defesa (RD32).
"""

from decimal import ROUND_HALF_UP, Decimal

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from core.models import (
    Avaliacao,
    Banca,
    ParticipacaoBanca,
    StatusTCC,
    TipoMembroBanca,
    TipoUsuario,
)
from core.services import escopo
from core.services import tcc as servico_tcc
from core.services.auditoria import registrar

MEMBROS_QUE_AVALIAM = 3
DUAS_CASAS = Decimal("0.01")

AGUARDANDO_DEFESA = "AGUARDANDO_DEFESA"
PENDENTE = "PENDENTE"
ENVIADA = "ENVIADA"


# ------------------------------------------------------------------ Consultas
def _participacoes(banca):
    return list(
        ParticipacaoBanca.objects.filter(banca=banca)
        .select_related("usuario", "avaliacao")
        .order_by("tipo_membro", "usuario__nome_completo")
    )


def _avaliacao_de(participacao):
    try:
        return participacao.avaliacao
    except Avaliacao.DoesNotExist:
        return None


def em_exercicio(participacao):
    """Titular que nao foi dado como ausente, ou suplente que substituiu um."""
    if participacao.tipo_membro == TipoMembroBanca.TITULAR:
        return participacao.presente is not False
    return participacao.substituiu_titular


def membros_em_exercicio(participacoes):
    return [p for p in participacoes if em_exercicio(p)]


def avaliacao_aberta(banca, agora=None):
    return (agora or timezone.now()) >= banca.data_hora_fim


def situacao_do_membro(participacao, banca, agora=None):
    if _avaliacao_de(participacao) is not None:
        return ENVIADA
    return PENDENTE if avaliacao_aberta(banca, agora) else AGUARDANDO_DEFESA


def calcular_nota_final(participacoes):
    """Media das 3 avaliacoes em exercicio (2 casas) ou None se faltar alguma."""
    exercicio = membros_em_exercicio(participacoes)
    avaliacoes = [_avaliacao_de(p) for p in exercicio]
    if len(exercicio) != MEMBROS_QUE_AVALIAM or any(a is None for a in avaliacoes):
        return None
    soma = sum((a.nota for a in avaliacoes), Decimal(0))
    return (soma / MEMBROS_QUE_AVALIAM).quantize(DUAS_CASAS, rounding=ROUND_HALF_UP)


def pode_gerenciar(usuario):
    """Substituicao e correcao de nota: Professor de TCC ou administrador."""
    return getattr(
        usuario, "tipo_usuario", None
    ) == TipoUsuario.ADMINISTRADOR or escopo.eh_professor_tcc(usuario)


def checar_leitura(usuario, banca, participacoes):
    """Quem ve as avaliacoes: membros da banca, Professor de TCC, administrador
    e secretaria (so leitura, RBN55). O aluno ve a nota final no TCC."""
    if any(p.usuario_id == usuario.pk for p in participacoes):
        return
    if usuario.tipo_usuario == TipoUsuario.SECRETARIA or pode_gerenciar(usuario):
        return
    escopo.registrar_acesso_negado(usuario, banca.tcc, "GET avaliacao da banca")
    raise PermissionDenied("Você não faz parte desta banca.")


def motivo_para_nao_avaliar(participacao, banca, agora=None):
    """Devolve a mensagem que explica por que o membro nao pode avaliar agora."""
    if participacao is None:
        return "Você não faz parte desta banca."
    if participacao.tipo_membro == TipoMembroBanca.SUPLENTE and not (
        participacao.substituiu_titular
    ):
        return "Você é suplente nesta banca e só avalia se substituir um titular."
    if participacao.tipo_membro == TipoMembroBanca.TITULAR and (
        participacao.presente is False
    ):
        return (
            "Você foi registrado como ausente e substituído por um suplente "
            "nesta banca."
        )
    if _avaliacao_de(participacao) is not None:
        return (
            "Você já enviou sua avaliação. Para corrigir a nota, fale com o "
            "Professor de TCC: a correção fica registrada no log."
        )
    if banca.tcc.status not in (StatusTCC.EM_DESENVOLVIMENTO, StatusTCC.APRESENTADO):
        return "Este TCC não está mais em avaliação."
    if not avaliacao_aberta(banca, agora):
        fim = timezone.localtime(banca.data_hora_fim)
        return (
            "A avaliação abre depois da defesa. Você poderá lançar sua nota a "
            f"partir de {fim:%d/%m/%Y} às {fim:%H:%M}, quando termina o horário "
            "da banca."
        )
    return None


# --------------------------------------------------------------- Lancamento
def _travar_banca(banca_id):
    try:
        return Banca.objects.select_for_update().select_related("tcc").get(pk=banca_id)
    except Banca.DoesNotExist:
        raise NotFound("Banca não encontrada.") from None


@transaction.atomic
def lancar_avaliacao(*, banca, usuario, nota, parecer, presente):
    """Grava a avaliacao do membro logado (ou do externo pelo token).

    A banca fica travada ate o fim da transacao: duas avaliacoes ao mesmo
    tempo nao calculam a nota final duas vezes.
    """
    banca = _travar_banca(banca.pk)
    participacoes = _participacoes(banca)
    minha = next((p for p in participacoes if p.usuario_id == usuario.pk), None)

    motivo = motivo_para_nao_avaliar(minha, banca)
    if motivo:
        if (
            minha is None
            or minha.tipo_membro == TipoMembroBanca.SUPLENTE
            or (minha.presente is False)
        ):
            raise PermissionDenied(motivo)
        raise ValidationError({"detail": motivo})
    if not presente:
        raise ValidationError(
            {
                "presente": (
                    "Só quem esteve na defesa avalia. Se você faltou, avise o "
                    "Professor de TCC para registrar o suplente."
                )
            }
        )
    parecer = (parecer or "").strip()
    if not parecer:
        raise ValidationError(
            {
                "parecer": "Escreva o parecer. Ele é obrigatório e vai para a ata da banca."
            }
        )

    avaliacao = Avaliacao.objects.create(participacao=minha, nota=nota, parecer=parecer)
    if minha.presente is not True:
        minha.presente = True
        minha.save(update_fields=["presente"])
    registrar(usuario, "AVALIACAO", avaliacao.pk, "nota", None, nota)

    participacoes = _participacoes(banca)
    nota_final = calcular_nota_final(participacoes)
    if nota_final is not None and banca.tcc.status == StatusTCC.EM_DESENVOLVIMENTO:
        servico_tcc.mudar_situacao(
            tcc_id=banca.tcc_id,
            status=StatusTCC.APRESENTADO,
            usuario=usuario,
            justificativa=f"Nota final da banca: {nota_final}",
        )
    return avaliacao


# ------------------------------------------- Gestao pelo Professor de TCC
def _participacao_da_banca(banca, participacao_id, campo):
    try:
        return (
            ParticipacaoBanca.objects.select_for_update()
            .select_related("usuario")
            .get(pk=participacao_id, banca=banca)
        )
    except (ParticipacaoBanca.DoesNotExist, ValueError, TypeError):
        raise ValidationError({campo: "Membro não encontrado nesta banca."}) from None


@transaction.atomic
def registrar_substituicao(*, banca, titular_id, suplente_id, usuario):
    """RD28: o suplente passa a avaliar no lugar do titular ausente."""
    banca = _travar_banca(banca.pk)
    titular = _participacao_da_banca(banca, titular_id, "titular")
    suplente = _participacao_da_banca(banca, suplente_id, "suplente")

    if titular.tipo_membro != TipoMembroBanca.TITULAR:
        raise ValidationError({"titular": "Escolha um titular desta banca."})
    if titular.presente is False:
        raise ValidationError({"titular": "Este titular já foi substituído."})
    if _avaliacao_de(titular) is not None:
        raise ValidationError(
            {"titular": "Este titular já avaliou e não pode ser substituído."}
        )
    if suplente.tipo_membro != TipoMembroBanca.SUPLENTE:
        raise ValidationError({"suplente": "Só suplentes desta banca substituem."})
    if suplente.substituiu_titular:
        raise ValidationError({"suplente": "Este suplente já substitui um titular."})

    titular_antes = titular.presente
    titular.presente = False
    titular.save(update_fields=["presente"])
    suplente.substituiu_titular = True
    suplente.save(update_fields=["substituiu_titular"])

    registrar(
        usuario, "PARTICIPACAO_BANCA", titular.pk, "presente", titular_antes, False
    )
    registrar(
        usuario,
        "PARTICIPACAO_BANCA",
        suplente.pk,
        "substituiu_titular",
        titular.usuario.nome_completo,
        suplente.usuario.nome_completo,
    )
    return suplente


@transaction.atomic
def corrigir_nota(*, banca, participacao_id, nota, motivo, usuario):
    """So o Professor de TCC corrige; o log guarda os dois valores e o motivo."""
    banca = _travar_banca(banca.pk)
    participacao = _participacao_da_banca(banca, participacao_id, "participacao")
    avaliacao = _avaliacao_de(participacao)
    if avaliacao is None:
        raise ValidationError(
            {"participacao": "Este membro ainda não enviou a avaliação."}
        )
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValidationError({"motivo": "Informe o motivo da correção."})
    anterior = avaliacao.nota
    if anterior == nota:
        raise ValidationError({"nota": "A nota corrigida é igual à nota enviada."})

    avaliacao.nota = nota
    avaliacao.save(update_fields=["nota"])
    registrar(usuario, "AVALIACAO", avaliacao.pk, "nota", anterior, nota)
    registrar(usuario, "AVALIACAO", avaliacao.pk, "motivo_correcao", None, motivo)
    return avaliacao
