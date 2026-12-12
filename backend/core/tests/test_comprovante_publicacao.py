"""A8: comprovante da publicacao enviado como PDF (D15, RBN37).

O caminho no disco nunca vem do cliente: o servico guarda o arquivo e a API
so devolve `tem_comprovante`. O download usa o mesmo acesso do PDF do TCC.
"""

from datetime import timedelta

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone

from core.models import TCC, LogAuditoria, Publicacao, StatusTCC, TipoUsuario
from core.services import publicacao as servico

pytestmark = pytest.mark.django_db

URL = "/api/tccs/"
PDF = b"%PDF-1.4\n% comprovante de teste\n"


@pytest.fixture(autouse=True)
def midia_temporaria(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


@pytest.fixture
def tcc_pub(tcc):
    TCC.objects.filter(pk=tcc.pk).update(modalidade="PUBLICACAO_APROVADA")
    tcc.refresh_from_db()
    return tcc


def _corpo(**extra):
    base = {
        "periodico": "Revista Brasileira de Informática na Educação",
        "issn_doi": "10.5753/rbie.2026.1234",
        "data_publicacao": (timezone.localdate() - timedelta(days=5)).isoformat(),
    }
    return {**base, **extra}


def _pdf(nome="comprovante.pdf", conteudo=PDF):
    return SimpleUploadedFile(nome, conteudo, content_type="application/pdf")


def _enviar(api_como, usuario, tcc, **extra):
    return api_como(usuario).post(
        f"{URL}{tcc.pk}/publicacao/", _corpo(**extra), format="multipart"
    )


def test_publicacao_so_com_o_pdf_do_comprovante_e_aceita(
    api_como, orientador, tcc_pub, tmp_path
):
    resp = _enviar(api_como, orientador.usuario, tcc_pub, comprovante=_pdf())

    assert resp.status_code == 201, resp.data
    assert resp.data["status"] == StatusTCC.APROVADO_POR_PUBLICACAO
    assert resp.data["publicacao"]["tem_comprovante"] is True
    assert "comprovante_arquivo_path" not in resp.data["publicacao"]
    pub = Publicacao.objects.get(tcc=tcc_pub)
    assert pub.comprovante_arquivo_path.startswith(f"publicacoes/{tcc_pub.pk}/")
    assert (tmp_path / pub.comprovante_arquivo_path).read_bytes() == PDF


def test_cliente_nao_escolhe_o_caminho_do_arquivo(api_como, orientador, tcc_pub):
    resp = api_como(orientador.usuario).post(
        f"{URL}{tcc_pub.pk}/publicacao/",
        _corpo(comprovante_arquivo_path="../../etc/passwd"),
        format="json",
    )

    assert resp.status_code == 400  # sem arquivo e sem link: nada a registrar
    assert not Publicacao.objects.filter(tcc=tcc_pub).exists()


@pytest.mark.parametrize(
    ("nome", "conteudo"),
    [
        ("comprovante.docx", PDF),
        ("comprovante.pdf", b"nao e pdf"),
    ],
)
def test_so_pdf_e_aceito(api_como, orientador, tcc_pub, tmp_path, nome, conteudo):
    resp = _enviar(
        api_como, orientador.usuario, tcc_pub, comprovante=_pdf(nome, conteudo)
    )

    assert resp.status_code == 400
    assert "comprovante_arquivo_path" in resp.data
    assert not Publicacao.objects.filter(tcc=tcc_pub).exists()
    assert not list(tmp_path.rglob("*.pdf"))


def test_arquivo_acima_de_20_mb_e_recusado(api_como, orientador, tcc_pub, monkeypatch):
    monkeypatch.setattr("core.services.arquivo_tcc.TAMANHO_MAXIMO", 10)

    resp = _enviar(api_como, orientador.usuario, tcc_pub, comprovante=_pdf())

    assert resp.status_code == 400
    assert "20 MB" in str(resp.data["comprovante_arquivo_path"])


def test_comprovante_e_link_juntos_sao_aceitos(api_como, orientador, tcc_pub):
    resp = _enviar(
        api_como,
        orientador.usuario,
        tcc_pub,
        comprovante=_pdf(),
        link_artigo="https://example.org/artigo",
    )

    assert resp.status_code == 201, resp.data
    assert resp.data["publicacao"]["link_artigo"] == "https://example.org/artigo"


def test_falha_depois_de_guardar_apaga_o_arquivo(
    api_como, orientador, tcc_pub, tmp_path, monkeypatch
):
    def quebra(**_):
        raise RuntimeError("falha ao mudar a situacao")

    monkeypatch.setattr(servico.servico_tcc, "mudar_situacao", quebra)
    cliente = api_como(orientador.usuario)
    cliente.raise_request_exception = False

    resp = _enviar(api_como, orientador.usuario, tcc_pub, comprovante=_pdf())

    assert resp.status_code == 500
    assert not Publicacao.objects.filter(tcc=tcc_pub).exists()
    assert not list(tmp_path.rglob("*.pdf"))


def test_orientador_baixa_o_comprovante(api_como, orientador, tcc_pub):
    _enviar(api_como, orientador.usuario, tcc_pub, comprovante=_pdf())

    resp = api_como(orientador.usuario).get(f"{URL}{tcc_pub.pk}/comprovante/")

    assert resp.status_code == 200
    assert resp["Content-Type"] == "application/pdf"
    assert b"".join(resp.streaming_content) == PDF


def test_publicacao_so_com_link_nao_tem_comprovante_para_baixar(
    api_como, orientador, tcc_pub
):
    api_como(orientador.usuario).post(
        f"{URL}{tcc_pub.pk}/publicacao/",
        _corpo(link_artigo="https://example.org/artigo"),
        format="json",
    )

    resp = api_como(orientador.usuario).get(f"{URL}{tcc_pub.pk}/comprovante/")

    assert resp.status_code == 404


def test_docente_de_fora_nao_baixa_e_fica_no_log(
    api_como, orientador, criar_docente, tcc_pub
):
    _enviar(api_como, orientador.usuario, tcc_pub, comprovante=_pdf())

    resp = api_como(criar_docente().usuario).get(f"{URL}{tcc_pub.pk}/comprovante/")

    assert resp.status_code == 403
    assert LogAuditoria.objects.filter(
        entidade="TCC", registro_id=tcc_pub.pk, campo="acesso_negado"
    ).exists()


def test_aluno_autor_baixa_e_anonimo_nao(api, api_como, orientador, tcc_pub):
    _enviar(api_como, orientador.usuario, tcc_pub, comprovante=_pdf())

    autor = api_como(tcc_pub.autor.usuario).get(f"{URL}{tcc_pub.pk}/comprovante/")
    assert autor.status_code == 200
    api.force_authenticate(user=None)
    assert api.get(f"{URL}{tcc_pub.pk}/comprovante/").status_code in (401, 403)


def test_cadastro_de_conta_nao_grava_o_email_no_log(api_como, criar_usuario, area):
    admin = criar_usuario(TipoUsuario.ADMINISTRADOR)
    resp = api_como(admin).post(
        "/api/docentes/",
        {
            "email": "novo.docente@uea.edu.br",
            "nome_completo": "Novo Docente",
            "matricula_institucional": "D9001",
            "cpf": "52998224725",
            "departamento": "SI",
            "senha_inicial": "Forte#2026x",
        },
        format="json",
    )

    assert resp.status_code == 201, resp.data
    log = LogAuditoria.objects.get(entidade="DOCENTE", campo="cadastro")
    assert log.valor_novo is None
    assert "novo.docente" not in "".join(
        str(v) for v in LogAuditoria.objects.values_list("valor_novo", flat=True) if v
    )


def test_alterar_cpf_e_email_nao_grava_os_valores(api_como, criar_usuario, orientador):
    admin = criar_usuario(TipoUsuario.ADMINISTRADOR)
    resp = api_como(admin).patch(
        f"/api/docentes/{orientador.pk}/",
        {"email": "outro@uea.edu.br", "cpf": "52998224725"},
        format="json",
    )

    assert resp.status_code == 200, resp.data
    for campo in ("email", "cpf"):
        log = LogAuditoria.objects.get(entidade="DOCENTE", campo=campo)
        assert log.valor_novo == "(dado pessoal omitido)"
        assert log.valor_anterior == "(dado pessoal omitido)"
