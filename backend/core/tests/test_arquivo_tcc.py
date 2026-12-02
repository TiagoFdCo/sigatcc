"""D11 (5.4): arquivo do TCC em PDF (RBN59).

Criterio de aceite: PDF aceito, disponivel a banca e, se a visibilidade
permitir, ao publico; outro formato recusado.
"""

import re

import pytest
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile

from core.models import TCC, LogAuditoria
from core.services import arquivo_tcc
from core.services import banca as servico_banca
from core.services import convites as servico_convites

pytestmark = pytest.mark.django_db

PDF = b"%PDF-1.7\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


@pytest.fixture(autouse=True)
def midia_temporaria(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


def _pdf(nome="tcc.pdf", conteudo=PDF, tipo="application/pdf"):
    return SimpleUploadedFile(nome, conteudo, content_type=tipo)


def _enviar(cliente, tcc, arquivo):
    return cliente.post(f"/api/tccs/{tcc.pk}/arquivo/", {"arquivo": arquivo})


def _conteudo(resposta):
    return b"".join(resposta.streaming_content)


def test_orientador_envia_pdf_e_baixa_de_volta(api_como, tcc, orientador):
    resposta = _enviar(api_como(orientador.usuario), tcc, _pdf())

    assert resposta.status_code == 201, resposta.data
    assert resposta.data["tem_arquivo"] is True
    tcc.refresh_from_db()
    assert tcc.arquivo_tcc_path.endswith(".pdf")
    assert LogAuditoria.objects.filter(campo="arquivo_tcc_path").exists()

    baixado = api_como(orientador.usuario).get(f"/api/tccs/{tcc.pk}/arquivo/")
    assert baixado.status_code == 200
    assert baixado["Content-Type"] == "application/pdf"
    assert _conteudo(baixado) == PDF


@pytest.mark.parametrize(
    ("nome", "conteudo"),
    [
        ("tcc.docx", b"PK\x03\x04 conteudo de docx"),
        ("tcc.pdf", b"PK\x03\x04 docx renomeado"),
        ("tcc.txt", PDF),
    ],
)
def test_outro_formato_e_recusado(api_como, tcc, orientador, nome, conteudo):
    resposta = _enviar(api_como(orientador.usuario), tcc, _pdf(nome, conteudo))

    assert resposta.status_code == 400
    assert "PDF" in str(resposta.data["arquivo"])
    tcc.refresh_from_db()
    assert tcc.arquivo_tcc_path is None


def test_sem_arquivo_e_recusado(api_como, tcc, orientador):
    resposta = api_como(orientador.usuario).post(f"/api/tccs/{tcc.pk}/arquivo/", {})
    assert resposta.status_code == 400


def test_arquivo_grande_demais_e_recusado(api_como, tcc, orientador, monkeypatch):
    monkeypatch.setattr(arquivo_tcc, "TAMANHO_MAXIMO", 10)
    resposta = _enviar(api_como(orientador.usuario), tcc, _pdf())
    assert resposta.status_code == 400
    assert "20 MB" in str(resposta.data["arquivo"])


def test_novo_envio_substitui_o_anterior(
    api_como, tcc, orientador, django_capture_on_commit_callbacks, tmp_path
):
    cliente = api_como(orientador.usuario)
    _enviar(cliente, tcc, _pdf())
    tcc.refresh_from_db()
    primeiro = tcc.arquivo_tcc_path

    with django_capture_on_commit_callbacks(execute=True):
        _enviar(cliente, tcc, _pdf(conteudo=PDF + b"v2"))
    tcc.refresh_from_db()
    assert tcc.arquivo_tcc_path != primeiro
    assert not (tmp_path / primeiro).exists()


def test_so_o_orientador_ou_professor_de_tcc_envia(
    api_como, tcc, criar_docente, professor_tcc, criar_usuario
):
    from core.models import TipoUsuario

    outro = criar_docente().usuario
    assert _enviar(api_como(outro), tcc, _pdf()).status_code == 403
    aluno = tcc.autor.usuario
    assert _enviar(api_como(aluno), tcc, _pdf()).status_code == 403
    secretaria = criar_usuario(TipoUsuario.SECRETARIA)
    assert _enviar(api_como(secretaria), tcc, _pdf()).status_code == 403
    assert _enviar(api_como(professor_tcc.usuario), tcc, _pdf()).status_code == 201


def test_tcc_inativo_nao_recebe_arquivo(api_como, tcc, orientador):
    TCC.objects.filter(pk=tcc.pk).update(ativo=False, motivo_inativacao="duplicado")
    assert _enviar(api_como(orientador.usuario), tcc, _pdf()).status_code == 400


def test_membro_da_banca_baixa_e_estranho_nao(
    api_como,
    tcc,
    orientador,
    dados_banca,
    criar_docente,
    django_capture_on_commit_callbacks,
):
    _enviar(api_como(orientador.usuario), tcc, _pdf())
    with django_capture_on_commit_callbacks(execute=True):
        servico_banca.cadastrar_banca(**dados_banca, usuario=orientador.usuario)

    membro = dados_banca["titulares"][1]
    assert api_como(membro).get(f"/api/tccs/{tcc.pk}/arquivo/").status_code == 200
    estranho = criar_docente().usuario
    assert api_como(estranho).get(f"/api/tccs/{tcc.pk}/arquivo/").status_code == 403


def test_tcc_sem_arquivo_devolve_404(api_como, tcc, orientador):
    assert (
        api_como(orientador.usuario).get(f"/api/tccs/{tcc.pk}/arquivo/").status_code
        == 404
    )


def test_externo_baixa_pelo_token(
    api,
    api_como,
    tcc,
    orientador,
    outros_docentes,
    membro_externo,
    dados_banca,
    django_capture_on_commit_callbacks,
):
    _enviar(api_como(orientador.usuario), tcc, _pdf())
    api.force_authenticate(user=None)
    dados = {
        **dados_banca,
        "titulares": [
            orientador.usuario,
            membro_externo.usuario,
            outros_docentes[0].usuario,
        ],
    }
    with django_capture_on_commit_callbacks(execute=True):
        banca = servico_banca.cadastrar_banca(**dados, usuario=orientador.usuario)
    convite = banca.convites.get(usuario=membro_externo.usuario)
    mail.outbox.clear()
    with django_capture_on_commit_callbacks(execute=True):
        servico_convites.responder_convite(convite_id=convite.pk, resposta="ACEITO")
    bruto = re.search(r"/acesso-externo/([\w-]+)", mail.outbox[-1].body).group(1)

    resposta = api.get(f"/api/acesso-externo/{bruto}/arquivo/")
    assert resposta.status_code == 200
    assert _conteudo(resposta) == PDF
    assert api.get("/api/acesso-externo/token-falso/arquivo/").status_code == 404
