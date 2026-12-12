"""B7a (cadastro de TCC), B7b (situacao do TCC) e o ciclo de vida do TCC:
voltar a situacao (RD10), trocar o autor (RBN07) e inativar (RBN08, RD13)."""

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.generics import get_object_or_404

from core.models import (
    TCC,
    Banca,
    HistoricoStatus,
    ModalidadeConclusao,
    MotivoNaoApresentacao,
    Publicacao,
    StatusTCC,
)
from core.services import escopo
from core.services import visibilidade as regras_visibilidade
from core.services.auditoria import registrar

# Para onde cada status pode ir. Status fora do dicionario sao finais.
TRANSICOES = {
    StatusTCC.EM_DESENVOLVIMENTO: {
        StatusTCC.APRESENTADO,
        StatusTCC.NAO_APRESENTADO,
        StatusTCC.APROVADO_POR_PUBLICACAO,
    },
    # RD10: engano de marcacao se corrige voltando; so o Professor de TCC, com
    # justificativa (conferido em mudar_situacao). NAO_APRESENTADO segue final.
    StatusTCC.APRESENTADO: {StatusTCC.EM_DESENVOLVIMENTO},
    StatusTCC.APROVADO_POR_PUBLICACAO: {StatusTCC.EM_DESENVOLVIMENTO},
}

# Status que so fazem sentido para uma modalidade de conclusao.
MODALIDADE_EXIGIDA = {
    StatusTCC.APRESENTADO: ModalidadeConclusao.DEFESA_EM_BANCA,
    StatusTCC.APROVADO_POR_PUBLICACAO: ModalidadeConclusao.PUBLICACAO_APROVADA,
}

# Campos que o PATCH pode alterar. Autor, curso e status ficam de fora.
CAMPOS_EDITAVEIS = (
    "titulo",
    "subtitulo",
    "area_conhecimento",
    "modalidade",
    "visibilidade",
    "link_externo",
    "orientador",
    "coorientador",
)


def _exigir_docente_ativo(docente, papel):
    if not docente.usuario.ativo:
        raise ValidationError({papel: f"O {papel} está inativo."})


def _validar_orientacao(orientador, coorientador):
    """RD04: coorientador diferente do orientador; os dois ativos."""
    _exigir_docente_ativo(orientador, "orientador")
    if coorientador is not None:
        if coorientador == orientador:
            raise ValidationError(
                {"coorientador": "O coorientador deve ser diferente do orientador."}
            )
        _exigir_docente_ativo(coorientador, "coorientador")


@transaction.atomic
def cadastrar_tcc(*, dados, usuario):
    """Cria o TCC, a primeira linha de HISTORICO_STATUS e o log, tudo ou nada."""
    autor = dados["autor"]
    _validar_orientacao(dados["orientador"], dados.get("coorientador"))
    # RD05: um TCC ativo por aluno e curso (o banco tambem garante)
    if TCC.objects.filter(autor=autor, curso=autor.curso, ativo=True).exists():
        raise ValidationError({"autor": "O aluno já tem um TCC ativo neste curso."})
    # D3a (9.1): no cadastro ainda nao ha PDF; texto completo so depois do envio
    regras_visibilidade.validar(
        TCC(link_externo=dados.get("link_externo")),
        visibilidade=dados.get("visibilidade"),
    )

    tcc = TCC.objects.create(
        **dados, curso=autor.curso, status=StatusTCC.EM_DESENVOLVIMENTO
    )
    HistoricoStatus.objects.create(
        tcc=tcc,
        status=tcc.status,
        alterado_por=usuario,
        justificativa="Cadastro do TCC",
    )
    registrar(usuario, "TCC", tcc.id, "status", None, tcc.status)
    return tcc


@transaction.atomic
def atualizar_tcc(*, tcc_id, dados, usuario):
    """Edita os dados do TCC, com as mesmas regras do cadastro e um log por campo."""
    tcc = get_object_or_404(TCC.objects.select_for_update(), pk=tcc_id)
    if "autor" in dados and dados["autor"] != tcc.autor:
        raise ValidationError({"autor": "O autor do TCC não pode ser trocado."})
    if "orientador" in dados or "coorientador" in dados:
        _validar_orientacao(
            dados.get("orientador", tcc.orientador),
            dados.get("coorientador", tcc.coorientador),
        )
    # RD07 e RD08: banca e publicacao nunca coexistem; trocar de modalidade
    # com uma delas ja registrada abriria essa brecha (C1)
    if "modalidade" in dados and dados["modalidade"] != tcc.modalidade:
        if Publicacao.objects.filter(tcc=tcc).exists():
            raise ValidationError(
                {"modalidade": "TCC com publicação registrada não muda de modalidade."}
            )
        if Banca.objects.filter(tcc=tcc).exists():
            raise ValidationError(
                {"modalidade": "TCC com banca cadastrada não muda de modalidade."}
            )

    # D3a (9.1): visibilidade publica exige link/DOI (metadados) ou o PDF
    if "visibilidade" in dados or "link_externo" in dados:
        regras_visibilidade.validar(
            TCC(
                pk=tcc.pk,
                visibilidade=tcc.visibilidade,
                link_externo=tcc.link_externo,
                arquivo_tcc_path=tcc.arquivo_tcc_path,
            ),
            visibilidade=dados.get("visibilidade"),
            link_externo=dados.get("link_externo", ...),
        )

    alterados = []
    for campo in CAMPOS_EDITAVEIS:
        if campo not in dados:
            continue
        anterior, novo = getattr(tcc, campo), dados[campo]
        if anterior == novo:
            continue
        setattr(tcc, campo, novo)
        alterados.append(campo)
        registrar(usuario, "TCC", tcc.id, campo, anterior, novo)
    if alterados:
        tcc.save(update_fields=alterados)
    return tcc


@transaction.atomic
def mudar_situacao(
    *,
    tcc_id,
    status,
    usuario,
    motivo_nao_apresentacao=None,
    motivo_outro=None,
    justificativa=None,
):
    """Muda o status do TCC se a transicao for permitida; grava historico e log."""
    tcc = get_object_or_404(TCC.objects.select_for_update(), pk=tcc_id)
    anterior = tcc.status

    if not tcc.ativo:
        raise ValidationError("TCC inativo não muda de situação.")
    if status not in TRANSICOES.get(anterior, set()):
        raise ValidationError(
            {"status": f"Transição {anterior} → {status} não permitida."}
        )
    exigida = MODALIDADE_EXIGIDA.get(status)
    if exigida and tcc.modalidade != exigida:
        raise ValidationError(
            {"status": f"{status} só vale para TCC na modalidade {exigida}."}
        )
    if (
        status == StatusTCC.APRESENTADO and not Banca.objects.filter(tcc=tcc).exists()
    ):  # D-04: a data da defesa vem da banca (dashboard e relatorio de defesas)
        raise ValidationError(
            {"status": "Cadastre a banca do TCC antes de marcá-lo como apresentado."}
        )
    if (
        status == StatusTCC.APROVADO_POR_PUBLICACAO
        and not Publicacao.objects.filter(tcc=tcc).exists()
    ):  # C1: a aprovacao exige a publicacao registrada
        raise ValidationError(
            {
                "status": "Registre a publicação (periódico, ISSN/DOI, data e "
                "comprovante) para aprovar o TCC por publicação."
            }
        )
    if (
        status == StatusTCC.EM_DESENVOLVIMENTO
    ):  # RD10: voltar exige perfil e justificativa
        if not escopo.pode_gerir_ciclo_de_vida(usuario):
            # a API ja barra e registra antes (fora da transacao); aqui e so a rede
            raise PermissionDenied("Só o Professor de TCC volta a situação do TCC.")
        if not (justificativa or "").strip():
            raise ValidationError(
                {"justificativa": "Informe a justificativa para voltar a situação."}
            )
        justificativa = justificativa.strip()
    if status == StatusTCC.NAO_APRESENTADO:  # RD11
        if not motivo_nao_apresentacao:
            raise ValidationError(
                {"motivo_nao_apresentacao": "Obrigatório para NAO_APRESENTADO."}
            )
        if motivo_nao_apresentacao == MotivoNaoApresentacao.OUTRO and not motivo_outro:
            raise ValidationError(
                {"motivo_outro": "Descreva o motivo quando for OUTRO."}
            )
        tcc.motivo_nao_apresentacao = motivo_nao_apresentacao
        tcc.motivo_outro = motivo_outro or None

    tcc.status = status
    tcc.save(update_fields=["status", "motivo_nao_apresentacao", "motivo_outro"])
    HistoricoStatus.objects.create(
        tcc=tcc,
        status=status,
        alterado_por=usuario,
        justificativa=justificativa or motivo_outro or motivo_nao_apresentacao,
    )
    registrar(usuario, "TCC", tcc.id, "status", anterior, status)
    return tcc


def _exigir_gestor(usuario, mensagem):
    # a API ja barra e registra o acesso negado antes (fora da transacao, senao o
    # log seria desfeito junto); aqui e a rede de seguranca do servico
    if not escopo.pode_gerir_ciclo_de_vida(usuario):
        raise PermissionDenied(mensagem)


@transaction.atomic
def trocar_autor(*, tcc_id, autor, justificativa, usuario):
    """RBN07: o Professor de TCC troca o autor, com justificativa no log.

    O curso do TCC nao muda: o novo autor tem de ser do mesmo curso e nao pode ter
    outro TCC ativo nele (RD05). Orientador, banca e arquivo seguem como estavam.
    """
    tcc = get_object_or_404(TCC.objects.select_for_update(), pk=tcc_id)
    _exigir_gestor(usuario, "Só o Professor de TCC troca o autor.")
    justificativa = (justificativa or "").strip()
    if not justificativa:
        raise ValidationError(
            {"justificativa": "Informe a justificativa da troca de autor."}
        )
    if not tcc.ativo:
        raise ValidationError("TCC inativo não troca de autor.")
    if autor == tcc.autor:
        raise ValidationError({"autor": "Este já é o autor do TCC."})
    if not autor.usuario.ativo:
        raise ValidationError({"autor": "O aluno está inativo."})
    if autor.curso_id != tcc.curso_id:
        raise ValidationError({"autor": "O novo autor deve ser do mesmo curso do TCC."})
    if TCC.objects.filter(autor=autor, curso=tcc.curso, ativo=True).exists():
        raise ValidationError({"autor": "O aluno já tem um TCC ativo neste curso."})

    anterior = tcc.autor
    tcc.autor = autor
    tcc.save(update_fields=["autor"])
    registrar(usuario, "TCC", tcc.id, "autor", anterior.pk, autor.pk)
    registrar(usuario, "TCC", tcc.id, "autor_justificativa", None, justificativa)
    return tcc


@transaction.atomic
def inativar_tcc(*, tcc_id, motivo, usuario):
    """RBN08 e RD13: o Professor de TCC inativa o TCC com motivo; nada se apaga.

    TCC com defesa ja realizada (fim da banca no passado) nao se inativa: o
    resultado fica no historico. Inativar libera o aluno para um novo TCC (RD05).
    """
    tcc = get_object_or_404(TCC.objects.select_for_update(), pk=tcc_id)
    _exigir_gestor(usuario, "Só o Professor de TCC inativa o TCC.")
    motivo = (motivo or "").strip()
    if not motivo:
        raise ValidationError({"motivo": "Informe o motivo da inativação."})
    if not tcc.ativo:
        raise ValidationError("O TCC já está inativo.")
    banca = Banca.objects.filter(tcc=tcc).first()
    if banca and banca.data_hora_fim <= timezone.now():
        raise ValidationError("TCC com defesa realizada não pode ser inativado.")

    tcc.ativo = False
    tcc.motivo_inativacao = motivo
    tcc.save(update_fields=["ativo", "motivo_inativacao"])
    registrar(usuario, "TCC", tcc.id, "ativo", True, False)
    registrar(usuario, "TCC", tcc.id, "motivo_inativacao", None, motivo)
    return tcc
