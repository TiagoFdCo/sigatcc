"""C2b (4.3): perfil de interesse do docente (RAN18, RBN45, RD03).

Criterio de aceite: pelo menos 1 area da lista, visivel na busca de orientador.
"""

import pytest

from core.models import AreaConhecimento, LogAuditoria, TipoUsuario

pytestmark = pytest.mark.django_db

URL = "/api/docentes/meu-perfil/"


@pytest.fixture
def areas(db):
    return [
        AreaConhecimento.objects.create(nome=nome)
        for nome in ("Engenharia de Software", "Banco de Dados", "Redes")
    ]


def test_docente_ve_o_proprio_perfil_sem_cpf(api_como, orientador):
    dados = api_como(orientador.usuario).get(URL).data
    assert dados["id"] == str(orientador.pk)
    assert dados["areas_interesse"] == []
    assert "cpf" not in dados


def test_docente_escolhe_areas_e_elas_aparecem_na_busca_de_orientador(
    api_como, orientador, areas, aluno
):
    resposta = api_como(orientador.usuario).patch(
        URL, {"areas_interesse": [str(areas[0].pk), str(areas[1].pk)]}, format="json"
    )
    assert resposta.status_code == 200, resposta.data
    assert {a["nome"] for a in resposta.data["areas_interesse"]} == {
        "Engenharia de Software",
        "Banco de Dados",
    }
    log = LogAuditoria.objects.get(entidade="DOCENTE", campo="areas_interesse")
    assert log.responsavel == orientador.usuario

    busca = api_como(aluno.usuario).get(
        "/api/orientadores/", {"area": str(areas[1].pk)}
    )
    assert [d["id"] for d in busca.data] == [str(orientador.pk)]


def test_precisa_de_pelo_menos_uma_area(api_como, orientador, areas):
    orientador.areas_interesse.set([areas[0]])
    resposta = api_como(orientador.usuario).patch(
        URL, {"areas_interesse": []}, format="json"
    )
    assert resposta.status_code == 400
    assert "ao menos uma" in str(resposta.data["areas_interesse"])
    assert list(orientador.areas_interesse.all()) == [areas[0]]


def test_area_fora_da_lista_e_recusada(api_como, orientador):
    resposta = api_como(orientador.usuario).patch(
        URL,
        {"areas_interesse": ["00000000-0000-0000-0000-000000000000"]},
        format="json",
    )
    assert resposta.status_code == 400


def test_sem_mudanca_nao_grava_log(api_como, orientador, areas):
    orientador.areas_interesse.set([areas[0]])
    api_como(orientador.usuario).patch(
        URL, {"areas_interesse": [str(areas[0].pk)]}, format="json"
    )
    assert not LogAuditoria.objects.filter(campo="areas_interesse").exists()


def test_docente_marca_que_nao_aceita_novas_orientacoes(api_como, orientador):
    resposta = api_como(orientador.usuario).patch(
        URL, {"aceita_orientacoes": False}, format="json"
    )
    assert resposta.status_code == 200
    orientador.refresh_from_db()
    assert orientador.aceita_orientacoes is False


@pytest.mark.parametrize(
    "tipo",
    [TipoUsuario.ALUNO, TipoUsuario.SECRETARIA, TipoUsuario.ADMINISTRADOR],
)
def test_so_docente_usa_a_rota(api_como, criar_usuario, tipo):
    usuario = criar_usuario(tipo)
    assert api_como(usuario).get(URL).status_code == 403
    assert api_como(usuario).patch(URL, {}, format="json").status_code == 403


def test_docente_nao_edita_outro_docente_pela_rota_de_admin(
    api_como, orientador, criar_docente, areas
):
    outro = criar_docente()
    resposta = api_como(orientador.usuario).patch(
        f"/api/docentes/{outro.pk}/",
        {"areas_interesse": [str(areas[0].pk)]},
        format="json",
    )
    assert resposta.status_code == 403
