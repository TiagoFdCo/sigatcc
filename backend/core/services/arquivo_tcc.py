"""D11 (5.4): arquivo completo do TCC em PDF, enviado pelo orientador (RBN59).

- Quem envia: o orientador do TCC (ou o Professor de TCC, que edita qualquer
  TCC pela RD29). Um novo envio substitui o anterior.
- So PDF: extensao .pdf e conteudo comecando por "%PDF-". Outro formato e
  recusado. Limite de 20 MB.
- O arquivo fica no armazenamento de midia (MEDIA_ROOT), fora da pasta
  publica; quem baixa passa pela API, que confere o acesso:
  quem ve o TCC (C17), os membros da banca e o membro externo pelo token.
  A leitura publica, quando a visibilidade permitir, e do pacote 9.2 (D3b).
- O caminho fica em TCC.arquivo_tcc_path e a troca vai para LOG_AUDITORIA.
"""

import uuid

from django.core.files.storage import default_storage
from django.db import transaction
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from core.models import TCC, ParticipacaoBanca
from core.services import escopo
from core.services.auditoria import registrar

TAMANHO_MAXIMO = 20 * 1024 * 1024  # 20 MB
ASSINATURA_PDF = b"%PDF-"


def pode_enviar(usuario, tcc):
    """RBN59: o orientador envia; o Professor de TCC tambem (RD29)."""
    return usuario.pk == tcc.orientador_id or escopo.eh_professor_tcc(usuario)


def pode_baixar(usuario, tcc):
    if escopo.pode_ver_tcc(usuario, tcc):
        return True
    # membros da banca leem o trabalho antes da defesa
    return ParticipacaoBanca.objects.filter(
        banca__tcc=tcc, usuario_id=usuario.pk
    ).exists()


def _validar(arquivo):
    if arquivo is None:
        raise ValidationError({"arquivo": "Escolha o arquivo do TCC em PDF."})
    if arquivo.size > TAMANHO_MAXIMO:
        raise ValidationError({"arquivo": "O arquivo passa de 20 MB."})
    nome = (arquivo.name or "").lower()
    inicio = arquivo.read(len(ASSINATURA_PDF))
    arquivo.seek(0)
    if not nome.endswith(".pdf") or inicio != ASSINATURA_PDF:
        raise ValidationError(
            {"arquivo": "Envie o TCC em PDF. Outro formato não é aceito."}
        )


@transaction.atomic
def enviar_arquivo(*, tcc_id, arquivo, usuario):
    tcc = TCC.objects.select_for_update().filter(pk=tcc_id).first()
    if tcc is None:
        raise NotFound("TCC não encontrado.")
    if not pode_enviar(usuario, tcc):
        escopo.registrar_acesso_negado(usuario, tcc, "POST arquivo do TCC")
        raise PermissionDenied("Só o orientador do TCC envia o arquivo.")
    if not tcc.ativo:
        raise ValidationError({"arquivo": "TCC inativo não recebe arquivo."})
    _validar(arquivo)

    anterior = tcc.arquivo_tcc_path
    caminho = default_storage.save(f"tccs/{tcc.pk}/{uuid.uuid4().hex}.pdf", arquivo)
    tcc.arquivo_tcc_path = caminho
    tcc.save(update_fields=["arquivo_tcc_path"])
    registrar(usuario, "TCC", tcc.pk, "arquivo_tcc_path", anterior, caminho)
    if anterior:
        # o antigo so sai do disco depois do commit; se algo falhar, ele fica
        transaction.on_commit(lambda: default_storage.delete(anterior))
    return tcc


def abrir_arquivo(tcc):
    if not tcc.arquivo_tcc_path or not default_storage.exists(tcc.arquivo_tcc_path):
        raise NotFound("Este TCC ainda não tem arquivo.")
    return default_storage.open(tcc.arquivo_tcc_path, "rb")


def nome_para_download(tcc):
    return f"TCC-{tcc.autor.matricula}.pdf"
