"""D3a (9.1) visibilidade por TCC e D3b (9.2) consulta publica sem login.

Criterios de aceite (dicionario da EAP):
- 9.1: "So metadados" sem link ou DOI recusado; "texto completo" exige o PDF.
- 9.2: restritos ocultos; redireciona ao DOI.
"""

from datetime import date, datetime

import pytest
from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.utils import timezone

from core.models import TCC, Banca, Curso, Publicacao, StatusTCC
from core.services import banca as servico_banca
from core.services import tcc as servico_tcc
from core.services import visibilidade

pytestmark = pytest.mark.django_db

PDF = b"%PDF-1.7\n%%EOF\n"


@pytest.fixture(autouse=True)
def midia_temporaria(settings, tmp_path):
    settings.MEDIA_ROOT = tmp_path


@pytest.fixture(autouse=True)
def sem_limite(settings):
    # o limite por IP fica para o teste proprio; os outros nao devem esbarrar nele
    settings.REST_FRAMEWORK = {
        **settings.REST_FRAMEWORK,
        "DEFAULT_THROTTLE_RATES": {"consulta_publica": "10000/min"},
    }


def _url_tcc(tcc):
    return f"/api/tccs/{tcc.pk}/"


def _com_pdf(tcc):
    caminho = default_storage.save(f"tccs/{tcc.pk}/t.pdf", ContentFile(PDF))
    TCC.objects.filter(pk=tcc.pk).update(arquivo_tcc_path=caminho)
    tcc.refresh_from_db()
    return tcc


def _apresentado(tcc, orientador, outros_docentes, quando=None):
    """TCC defendido: banca no passado e status APRESENTADO."""
    banca = servico_banca.cadastrar_banca(
        tcc=tcc,
        titulares=[
            orientador.usuario,
            outros_docentes[0].usuario,
            outros_docentes[1].usuario,
        ],
        data_hora_inicio=timezone.now() + timezone.timedelta(days=40),
        tipo_local="REMOTO",
        link_remoto="https://meet.example.com/x",
        usuario=orientador.usuario,
    )
    quando = quando or timezone.make_aware(datetime(2026, 11, 10, 9))
    Banca.objects.filter(pk=banca.pk).update(data_hora_inicio=quando)
    TCC.objects.filter(pk=tcc.pk).update(status=StatusTCC.APRESENTADO)
    tcc.refresh_from_db()
    return tcc


def _publico(tcc, nivel, link=None):
    TCC.objects.filter(pk=tcc.pk).update(visibilidade=nivel, link_externo=link)
    tcc.refresh_from_db()
    return tcc


# ================================================================ D3a (9.1)
def test_doi_reconhecido_em_varios_formatos():
    assert visibilidade.doi_de("10.1234/abc.5") == "10.1234/abc.5"
    assert visibilidade.doi_de("https://doi.org/10.1234/abc") == "10.1234/abc"
    assert visibilidade.doi_de("doi: 10.5555/x-y") == "10.5555/x-y"
    assert visibilidade.doi_de("2317-0000") is None  # ISSN nao e DOI
    assert visibilidade.doi_de(None) is None


def test_metadados_sem_link_nem_doi_e_recusado(api_como, orientador, tcc):
    resposta = api_como(orientador.usuario).patch(
        _url_tcc(tcc), {"visibilidade": "PUBLICO_METADADOS"}, format="json"
    )
    assert resposta.status_code == 400
    assert "link" in str(resposta.data["visibilidade"]).lower()
    tcc.refresh_from_db()
    assert tcc.visibilidade == "RESTRITO"


def test_metadados_com_link_externo_e_aceito(api_como, orientador, tcc):
    resposta = api_como(orientador.usuario).patch(
        _url_tcc(tcc),
        {"visibilidade": "PUBLICO_METADADOS", "link_externo": "https://repo.uea.edu.br/123"},
        format="json",
    )
    assert resposta.status_code == 200, resposta.data
    assert resposta.data["link_externo"] == "https://repo.uea.edu.br/123"


def test_metadados_com_doi_da_publicacao_e_aceito(api_como, orientador, tcc):
    Publicacao.objects.create(
        tcc=tcc,
        periodico="Revista X",
        issn_doi="10.1234/rx.2026.1",
        data_publicacao=date(2026, 10, 1),
        link_artigo="https://rx.org/1",
    )
    resposta = api_como(orientador.usuario).patch(
        _url_tcc(tcc), {"visibilidade": "PUBLICO_METADADOS"}, format="json"
    )
    assert resposta.status_code == 200, resposta.data


def test_apagar_o_link_de_um_tcc_so_metadados_e_recusado(api_como, orientador, tcc):
    _publico(tcc, "PUBLICO_METADADOS", "https://repo.uea.edu.br/1")
    resposta = api_como(orientador.usuario).patch(
        _url_tcc(tcc), {"link_externo": None}, format="json"
    )
    assert resposta.status_code == 400
    tcc.refresh_from_db()
    assert tcc.link_externo == "https://repo.uea.edu.br/1"


def test_texto_completo_sem_pdf_e_recusado(api_como, orientador, tcc):
    resposta = api_como(orientador.usuario).patch(
        _url_tcc(tcc), {"visibilidade": "PUBLICO_TEXTO_COMPLETO"}, format="json"
    )
    assert resposta.status_code == 400
    assert "PDF" in str(resposta.data["visibilidade"])


def test_texto_completo_com_pdf_e_aceito(api_como, orientador, tcc):
    _com_pdf(tcc)
    resposta = api_como(orientador.usuario).patch(
        _url_tcc(tcc), {"visibilidade": "PUBLICO_TEXTO_COMPLETO"}, format="json"
    )
    assert resposta.status_code == 200, resposta.data


def test_cadastro_ja_com_texto_completo_e_recusado(dados_tcc, orientador):
    from rest_framework.exceptions import ValidationError

    with pytest.raises(ValidationError):
        servico_tcc.cadastrar_tcc(
            dados={**dados_tcc, "visibilidade": "PUBLICO_TEXTO_COMPLETO"},
            usuario=orientador.usuario,
        )


def test_cadastro_restrito_continua_igual(dados_tcc, orientador):
    tcc = servico_tcc.cadastrar_tcc(dados=dados_tcc, usuario=orientador.usuario)
    assert tcc.visibilidade == "RESTRITO"


# ================================================================ D3b (9.2)
def test_consulta_publica_sem_login_mostra_so_publicos_concluidos(
    api, criar_aluno, orientador, outros_docentes, area
):
    def novo(titulo):
        return servico_tcc.cadastrar_tcc(
            dados={
                "titulo": titulo,
                "area_conhecimento": area,
                "modalidade": "DEFESA_EM_BANCA",
                "autor": criar_aluno(),
                "orientador": orientador,
            },
            usuario=orientador.usuario,
        )

    publico = _publico(
        _apresentado(novo("Publico"), orientador, outros_docentes),
        "PUBLICO_METADADOS",
        "https://repo.uea.edu.br/9",
    )
    restrito = _apresentado(novo("Restrito"), orientador, outros_docentes)
    em_andamento = _publico(novo("Andamento"), "PUBLICO_METADADOS", "https://x.org/1")
    inativo = _publico(
        _apresentado(novo("Inativo"), orientador, outros_docentes),
        "PUBLICO_METADADOS",
        "https://x.org/2",
    )
    TCC.objects.filter(pk=inativo.pk).update(ativo=False, motivo_inativacao="teste")

    resposta = api.get("/api/publico/tccs/")

    assert resposta.status_code == 200
    ids = [t["id"] for t in resposta.data["resultados"]]
    assert ids == [str(publico.pk)]
    assert resposta.data["total"] == 1
    for oculto in (restrito, em_andamento, inativo):
        assert api.get(f"/api/publico/tccs/{oculto.pk}/").status_code == 404


def test_consulta_publica_nao_expoe_dados_pessoais(api, tcc, orientador, outros_docentes):
    _publico(_apresentado(tcc, orientador, outros_docentes), "PUBLICO_METADADOS", "https://r.org/1")
    item = api.get("/api/publico/tccs/").data["resultados"][0]
    assert set(item) == {
        "id",
        "titulo",
        "subtitulo",
        "autor_nome",
        "orientador_nome",
        "coorientador_nome",
        "curso_nome",
        "area_nome",
        "modalidade",
        "ano",
        "link",
        "texto_completo",
    }
    texto = str(item)
    assert tcc.autor.matricula not in texto
    assert tcc.autor.cpf not in texto
    assert tcc.autor.usuario.email not in texto


def test_link_leva_ao_doi_quando_existe(api, tcc, orientador, outros_docentes):
    _publico(
        _apresentado(tcc, orientador, outros_docentes),
        "PUBLICO_METADADOS",
        "https://doi.org/10.1234/abc",
    )
    item = api.get(f"/api/publico/tccs/{tcc.pk}/").data
    assert item["link"] == "https://doi.org/10.1234/abc"
    assert item["ano"] == 2026
    assert item["texto_completo"] is False


def test_pdf_publico_so_com_texto_completo(api, tcc, orientador, outros_docentes):
    _apresentado(tcc, orientador, outros_docentes)
    _com_pdf(tcc)
    _publico(tcc, "PUBLICO_METADADOS", "https://r.org/1")
    assert api.get(f"/api/publico/tccs/{tcc.pk}/arquivo/").status_code == 404

    _publico(tcc, "PUBLICO_TEXTO_COMPLETO")
    resposta = api.get(f"/api/publico/tccs/{tcc.pk}/arquivo/")
    assert resposta.status_code == 200
    assert resposta["Content-Type"] == "application/pdf"
    assert tcc.autor.matricula not in resposta["Content-Disposition"]
    assert b"".join(resposta.streaming_content) == PDF
    assert api.get(f"/api/publico/tccs/{tcc.pk}/").data["texto_completo"] is True


def test_filtros_busca_curso_area_e_ano(
    api, criar_aluno, orientador, outros_docentes, area
):
    outro_curso = Curso.objects.exclude(pk=Curso.objects.first().pk).first()
    aluno2 = criar_aluno()
    aluno2.curso = outro_curso
    aluno2.save(update_fields=["curso"])

    a = servico_tcc.cadastrar_tcc(
        dados={
            "titulo": "Visão computacional na Amazônia",
            "area_conhecimento": area,
            "modalidade": "DEFESA_EM_BANCA",
            "autor": criar_aluno(),
            "orientador": orientador,
        },
        usuario=orientador.usuario,
    )
    b = servico_tcc.cadastrar_tcc(
        dados={
            "titulo": "Blockchain na saúde",
            "area_conhecimento": area,
            "modalidade": "DEFESA_EM_BANCA",
            "autor": aluno2,
            "orientador": orientador,
        },
        usuario=orientador.usuario,
    )
    _publico(_apresentado(a, orientador, outros_docentes), "PUBLICO_METADADOS", "https://r.org/a")
    _publico(
        _apresentado(
            b, orientador, outros_docentes, timezone.make_aware(datetime(2025, 6, 2, 9))
        ),
        "PUBLICO_METADADOS",
        "https://r.org/b",
    )

    def ids(**params):
        return {t["id"] for t in api.get("/api/publico/tccs/", params).data["resultados"]}

    assert ids(busca="amazônia") == {str(a.pk)}
    assert ids(busca=a.autor.usuario.nome_completo) == {str(a.pk)}
    assert ids(curso=str(outro_curso.pk)) == {str(b.pk)}
    assert ids(area=str(area.pk)) == {str(a.pk), str(b.pk)}
    assert ids(ano=2025) == {str(b.pk)}
    assert api.get("/api/publico/tccs/", {"curso": "x"}).status_code == 400
    assert api.get("/api/publico/tccs/", {"ano": "dois mil"}).status_code == 400

    filtros = api.get("/api/publico/filtros/").data
    assert filtros["anos"] == [2026, 2025]
    assert len(filtros["cursos"]) == 3


def test_consulta_publica_ignora_token_e_tem_limite_por_ip(api, settings):
    from django.core.cache import cache

    cache.clear()
    settings.REST_FRAMEWORK = {
        **settings.REST_FRAMEWORK,
        "DEFAULT_THROTTLE_RATES": {"consulta_publica": "3/min"},
    }
    api.credentials(HTTP_AUTHORIZATION="Bearer token-invalido")
    codigos = [api.get("/api/publico/tccs/").status_code for _ in range(4)]
    assert codigos == [200, 200, 200, 429]
    cache.clear()
