"""C1 (aprovacao por publicacao): registra a publicacao e aprova o TCC."""

import uuid

from django.core.exceptions import ValidationError as ErroDjango
from django.core.files.storage import default_storage
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, ValidationError
from rest_framework.generics import get_object_or_404

from core.models import TCC, Banca, ModalidadeConclusao, Publicacao, StatusTCC
from core.services import arquivo_tcc
from core.services import tcc as servico_tcc
from core.services.auditoria import registrar
from core.validators import validar_issn_doi

CAMPOS_OBRIGATORIOS = {
    "periodico": "Informe o periódico ou evento.",
    "issn_doi": "Informe o ISSN ou o DOI.",
    "data_publicacao": "Informe a data de publicação.",
}
# D15 (RBN37): basta o comprovante OU o link do artigo, pelo menos um dos dois.
CAMPOS_COMPROVACAO = ("comprovante_arquivo_path", "link_artigo")
MENSAGEM_COMPROVACAO = "Informe o comprovante ou o link do artigo (pelo menos um)."
CAMPOS_PUBLICACAO = (*CAMPOS_OBRIGATORIOS, *CAMPOS_COMPROVACAO)


def _validar_comprovante(arquivo):
    """A8: o comprovante enviado e PDF (extensao e conteudo) e cabe em 20 MB."""
    if arquivo.size > arquivo_tcc.TAMANHO_MAXIMO:
        raise ValidationError({"comprovante_arquivo_path": "O arquivo passa de 20 MB."})
    nome = (arquivo.name or "").lower()
    inicio = arquivo.read(len(arquivo_tcc.ASSINATURA_PDF))
    arquivo.seek(0)
    if not nome.endswith(".pdf") or inicio != arquivo_tcc.ASSINATURA_PDF:
        raise ValidationError(
            {"comprovante_arquivo_path": "Envie o comprovante em PDF."}
        )


def _limpar(dados, tem_arquivo=False):
    """Fica so com os campos da publicacao, sem espacos nas bordas, e exige os obrigatorios."""
    limpos = {}
    for campo in CAMPOS_PUBLICACAO:
        valor = dados.get(campo)
        limpos[campo] = valor.strip() if isinstance(valor, str) else valor
    for campo, mensagem in CAMPOS_OBRIGATORIOS.items():
        if not limpos[campo]:
            raise ValidationError({campo: mensagem})
    try:
        limpos["issn_doi"] = validar_issn_doi(limpos["issn_doi"])
    except ErroDjango as erro:
        raise ValidationError({"issn_doi": erro.messages[0]}) from erro
    for campo in CAMPOS_COMPROVACAO:
        limpos[campo] = limpos[campo] or None
    if not tem_arquivo and not any(limpos[campo] for campo in CAMPOS_COMPROVACAO):
        raise ValidationError(dict.fromkeys(CAMPOS_COMPROVACAO, MENSAGEM_COMPROVACAO))
    return limpos


def _validar_tcc(tcc):
    """RD07 e RD08: so TCC ativo, em desenvolvimento e na modalidade publicacao."""
    if not tcc.ativo:
        raise ValidationError({"tcc": "TCC inativo não recebe publicação."})
    if tcc.modalidade != ModalidadeConclusao.PUBLICACAO_APROVADA:
        raise ValidationError(
            {"tcc": "Só TCC na modalidade Publicação aprovada recebe publicação."}
        )
    if tcc.status != StatusTCC.EM_DESENVOLVIMENTO:
        raise ValidationError(
            {"tcc": "Só TCC em desenvolvimento pode ser aprovado por publicação."}
        )
    if Publicacao.objects.filter(tcc=tcc).exists():
        raise ValidationError({"tcc": "Este TCC já tem publicação registrada."})
    if Banca.objects.filter(tcc=tcc).exists():
        raise ValidationError(
            {
                "tcc": "TCC com banca cadastrada não recebe publicação (nunca pelas duas)."
            }
        )


@transaction.atomic
def registrar_publicacao(*, tcc_id, dados, usuario, comprovante=None):
    """Grava a PUBLICACAO e muda o TCC para APROVADO_POR_PUBLICACAO, tudo ou nada.

    `comprovante` e o PDF enviado (A8). O caminho no disco nunca vem do cliente:
    o servico guarda o arquivo e grava o caminho. Se algo falhar, o arquivo sai.

    A mudanca de situacao passa por `mudar_situacao`, que grava o historico e o
    log do status. Se qualquer passo falhar, nada fica gravado (R10, R21).
    """
    tcc = get_object_or_404(TCC.objects.select_for_update(), pk=tcc_id)
    dados = _limpar(dados, tem_arquivo=comprovante is not None)
    if comprovante is not None:
        _validar_comprovante(comprovante)
    _validar_tcc(tcc)
    if dados["data_publicacao"] > timezone.localdate():
        raise ValidationError(
            {"data_publicacao": "A data de publicação não pode ser futura."}
        )

    caminho = None
    if comprovante is not None:
        caminho = default_storage.save(
            f"publicacoes/{tcc.pk}/{uuid.uuid4().hex}.pdf", comprovante
        )
        dados["comprovante_arquivo_path"] = caminho
    try:
        publicacao = Publicacao.objects.create(tcc=tcc, **dados)
        registrar(usuario, "PUBLICACAO", publicacao.id, "tcc", None, tcc)
        return servico_tcc.mudar_situacao(
            tcc_id=tcc.pk,
            status=StatusTCC.APROVADO_POR_PUBLICACAO,
            usuario=usuario,
            justificativa=f"Publicação registrada: {publicacao.periodico}",
        )
    except Exception:
        if caminho:
            default_storage.delete(caminho)
        raise


def abrir_comprovante(tcc):
    """Abre o PDF do comprovante; 404 se a publicacao nao tem arquivo."""
    publicacao = Publicacao.objects.filter(tcc=tcc).first()
    caminho = publicacao.comprovante_arquivo_path if publicacao else None
    if not caminho or not default_storage.exists(caminho):
        raise NotFound("Esta publicação não tem comprovante em arquivo.")
    return default_storage.open(caminho, "rb")
