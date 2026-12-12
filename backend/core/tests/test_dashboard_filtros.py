"""D1 (8.2 e 8.5): filtros do dashboard e relatorio de defesas por dia.

Criterio de aceite do D1: todos os graficos reagem aos filtros; semestre pela
RD33; relatorio de defesas bate com a consulta direta.
"""

from datetime import date, datetime, timedelta

import pytest
from django.utils import timezone

from core.models import (
    TCC,
    AreaConhecimento,
    Banca,
    Curso,
    HistoricoStatus,
    ParticipacaoBanca,
    Publicacao,
    TipoUsuario,
)
from core.services import banca as servico_banca
from core.services import periodo
from core.services import tcc as servico_tcc

pytestmark = pytest.mark.django_db

URL = "/api/dashboard/metricas/"
URL_RELATORIO = "/api/relatorios/defesas/"


def _quando(ano, mes, dia, hora=14):
    return timezone.make_aware(datetime(ano, mes, dia, hora, 0))


@pytest.fixture
def admin(criar_usuario):
    return criar_usuario(TipoUsuario.ADMINISTRADOR)


@pytest.fixture
def outra_area(db):
    return AreaConhecimento.objects.create(nome="Visão Computacional")


@pytest.fixture
def novo_tcc(criar_aluno, orientador, area):
    def _novo(cadastro, area_tcc=None, curso=None, modalidade="DEFESA_EM_BANCA"):
        aluno = criar_aluno()
        if curso is not None:
            aluno.curso = curso
            aluno.save(update_fields=["curso"])
        tcc = servico_tcc.cadastrar_tcc(
            dados={
                "titulo": "TCC",
                "area_conhecimento": area_tcc or area,
                "modalidade": modalidade,
                "autor": aluno,
                "orientador": orientador,
            },
            usuario=orientador.usuario,
        )
        TCC.objects.filter(pk=tcc.pk).update(data_cadastro=cadastro)
        tcc.refresh_from_db()
        return tcc

    return _novo


@pytest.fixture
def com_banca(orientador, outros_docentes):
    dias = iter(range(30, 300, 3))  # cada banca nasce num dia livre (B8 exige futuro)

    def _banca(tcc, inicio, membros=None):
        banca = servico_banca.cadastrar_banca(
            tcc=tcc,
            titulares=membros
            or [
                orientador.usuario,
                outros_docentes[0].usuario,
                outros_docentes[1].usuario,
            ],
            data_hora_inicio=timezone.now() + timedelta(days=next(dias)),
            tipo_local="REMOTO",
            link_remoto=f"https://meet.example.com/{tcc.pk}",
            usuario=orientador.usuario,
        )
        Banca.objects.filter(pk=banca.pk).update(data_hora_inicio=inicio)
        banca.refresh_from_db()
        return banca

    return _banca


def _concluir(tcc, status, **extras):
    TCC.objects.filter(pk=tcc.pk).update(status=status, **extras)


# ---------------------------------------------------------------- RD33
def test_tcc_em_desenvolvimento_conta_em_todos_os_semestres_ate_a_conclusao(
    api_como, admin, novo_tcc, com_banca
):
    """Cadastrado em 2025.1 e apresentado em 2026.1: em desenvolvimento em
    2025.1 e 2025.2; apresentado em 2026.1; fora de 2024.2."""
    tcc = novo_tcc(_quando(2025, 3, 10))
    com_banca(tcc, _quando(2026, 4, 20))
    _concluir(tcc, "APRESENTADO")
    cliente = api_como(admin)

    def em(semestre):
        return cliente.get(URL, {"periodo": semestre}).data

    assert em("2024.2")["em_desenvolvimento"] == 0
    assert em("2025.1")["em_desenvolvimento"] == 1
    assert em("2025.2")["em_desenvolvimento"] == 1
    assert em("2026.1")["em_desenvolvimento"] == 0
    assert em("2026.1")["apresentados"] == 1
    assert em("2025.2")["apresentados"] == 0


def test_aprovado_por_publicacao_conta_no_semestre_da_publicacao(
    api_como, admin, novo_tcc
):
    tcc = novo_tcc(_quando(2025, 2, 1), modalidade="PUBLICACAO_APROVADA")
    Publicacao.objects.create(
        tcc=tcc,
        periodico="Revista",
        issn_doi="10.1000/x",
        data_publicacao=date(2025, 9, 15),
        link_artigo="https://doi.org/10.1000/x",
    )
    _concluir(tcc, "APROVADO_POR_PUBLICACAO")

    dados = api_como(admin).get(URL, {"periodo": "2025.2"}).data
    assert dados["aprovados_publicacao"] == 1
    assert (
        api_como(admin).get(URL, {"periodo": "2025.1"}).data["aprovados_publicacao"]
        == 0
    )


def test_nao_apresentado_conta_na_data_da_mudanca_de_situacao(
    api_como, admin, novo_tcc
):
    tcc = novo_tcc(_quando(2025, 2, 1))
    _concluir(tcc, "NAO_APRESENTADO", motivo_nao_apresentacao="DESISTENCIA")
    mudanca = HistoricoStatus.objects.create(
        tcc=tcc, status="NAO_APRESENTADO", alterado_por=admin
    )
    HistoricoStatus.objects.filter(pk=mudanca.pk).update(
        data_alteracao=_quando(2025, 11, 5)
    )

    assert api_como(admin).get(URL, {"periodo": "2025.2"}).data["nao_apresentados"] == 1
    assert api_como(admin).get(URL, {"periodo": "2025.1"}).data["nao_apresentados"] == 0


# ---------------------------------------------------- curso, area e graficos
def test_filtros_de_curso_e_area_valem_para_todos_os_graficos(
    api_como, admin, novo_tcc, com_banca, outra_area, orientador, outros_docentes
):
    si, lic = Curso.objects.order_by("nome")[:2]
    alvo = novo_tcc(_quando(2026, 3, 1), curso=si)
    novo_tcc(_quando(2026, 3, 1), curso=lic)
    fora_da_area = novo_tcc(_quando(2026, 3, 1), curso=si, area_tcc=outra_area)
    com_banca(alvo, _quando(2026, 5, 10))
    com_banca(
        fora_da_area,
        _quando(2026, 5, 11),
        membros=[
            orientador.usuario,
            outros_docentes[2].usuario,
            outros_docentes[3].usuario,
        ],
    )

    dados = (
        api_como(admin)
        .get(URL, {"curso": str(si.pk), "area": str(alvo.area_conhecimento_id)})
        .data
    )

    assert dados["em_desenvolvimento"] == 1
    assert dados["total_tccs"] == 1
    orientacoes = {
        d["id"]: d["qtd_orientacoes"] for d in dados["orientacoes_por_docente"]
    }
    assert orientacoes[str(orientador.pk)] == 1
    bancas = {d["id"]: d["qtd_bancas"] for d in dados["bancas_por_docente"]}
    assert bancas[str(outros_docentes[0].pk)] == 1
    assert bancas[str(outros_docentes[2].pk)] == 0  # banca de outra area
    assert dados["filtrado_no_servidor"] is True


def test_carga_de_bancas_respeita_o_periodo(
    api_como, admin, novo_tcc, com_banca, outros_docentes
):
    com_banca(novo_tcc(_quando(2025, 3, 1)), _quando(2025, 5, 10))
    com_banca(novo_tcc(_quando(2026, 3, 1)), _quando(2026, 5, 10))

    dados = api_como(admin).get(URL, {"periodo": "2026.1"}).data
    bancas = {d["id"]: d["qtd_bancas"] for d in dados["bancas_por_docente"]}
    assert bancas[str(outros_docentes[0].pk)] == 1

    sem_filtro = api_como(admin).get(URL).data
    bancas = {d["id"]: d["qtd_bancas"] for d in sem_filtro["bancas_por_docente"]}
    assert (
        bancas[str(outros_docentes[0].pk)]
        == ParticipacaoBanca.objects.filter(usuario=outros_docentes[0].usuario).count()
        == 2
    )


def test_carga_de_bancas_separa_titular_e_suplente(
    api_como, admin, novo_tcc, orientador, outros_docentes
):
    """RBN23 (opcao C): titular e suplente contados a parte; qtd_bancas e a soma."""
    banca = servico_banca.cadastrar_banca(
        tcc=novo_tcc(_quando(2026, 3, 1)),
        titulares=[
            orientador.usuario,
            outros_docentes[0].usuario,
            outros_docentes[1].usuario,
        ],
        suplentes=[outros_docentes[2].usuario],
        data_hora_inicio=timezone.now() + timedelta(days=30),
        tipo_local="REMOTO",
        link_remoto="https://meet.example.com/separa",
        usuario=orientador.usuario,
    )
    Banca.objects.filter(pk=banca.pk).update(data_hora_inicio=_quando(2026, 5, 10))

    for params in ({}, {"periodo": "2026.1"}):
        dados = api_como(admin).get(URL, params).data
        por_docente = {d["id"]: d for d in dados["bancas_por_docente"]}

        def contagem(docente, por_docente=por_docente):
            d = por_docente[str(docente.pk)]
            return d["qtd_titular"], d["qtd_suplente"], d["qtd_bancas"]

        assert contagem(outros_docentes[0]) == (1, 0, 1)
        assert contagem(outros_docentes[2]) == (0, 1, 1)
        assert contagem(outros_docentes[3]) == (0, 0, 0)

    fora = api_como(admin).get(URL, {"periodo": "2025.1"}).data["bancas_por_docente"]
    assert {(d["qtd_titular"], d["qtd_suplente"], d["qtd_bancas"]) for d in fora} == {
        (0, 0, 0)
    }


def test_grafico_por_semestre_segue_o_periodo(api_como, admin, novo_tcc):
    novo_tcc(_quando(2025, 8, 1))

    um = api_como(admin).get(URL, {"periodo": "2025.2"}).data["por_semestre"]
    assert [s["semestre"] for s in um] == ["2025.2"]
    assert um[0]["em_desenvolvimento"] == 1

    intervalo = (
        api_como(admin)
        .get(
            URL,
            {
                "periodo": "PERSONALIZADO",
                "data_inicio": "2025-03-01",
                "data_fim": "2026-05-30",
            },
        )
        .data
    )
    assert [s["semestre"] for s in intervalo["por_semestre"]] == [
        "2025.1",
        "2025.2",
        "2026.1",
    ]
    assert intervalo["periodo"] == {"inicio": "2025-03-01", "fim": "2026-05-30"}

    padrao = api_como(admin).get(URL).data["por_semestre"]
    assert len(padrao) == 5
    assert padrao[-1]["semestre"] == periodo.semestre_de(periodo.hoje())


def test_sem_filtros_mantem_os_numeros_do_c8(api_como, admin, novo_tcc):
    novo_tcc(_quando(2020, 1, 1))
    dados = api_como(admin).get(URL).data
    assert dados["em_desenvolvimento"] == 1
    assert dados["periodo"] is None


@pytest.mark.parametrize(
    ("params", "campo"),
    [
        ({"curso": "nao-e-uuid"}, "curso"),
        ({"area": "x"}, "area"),
        ({"periodo": "2026.3"}, "periodo"),
        ({"periodo": "PERSONALIZADO"}, "data_inicio"),
        (
            {
                "periodo": "PERSONALIZADO",
                "data_inicio": "2026-11-30",
                "data_fim": "2026-11-01",
            },
            "data_fim",
        ),
        ({"periodo": "PERSONALIZADO", "data_inicio": "30/11/2026"}, "data_inicio"),
    ],
)
def test_filtro_invalido_devolve_400_com_o_campo(api_como, admin, params, campo):
    resposta = api_como(admin).get(URL, params)
    assert resposta.status_code == 400
    assert campo in resposta.data


def test_defesas_por_dia_no_dashboard(api_como, admin, novo_tcc, com_banca):
    com_banca(novo_tcc(_quando(2026, 3, 1)), _quando(2026, 5, 10, 9))
    dados = api_como(admin).get(URL, {"periodo": "2026.1"}).data
    assert dados["defesas_por_dia"] == [
        {"data": "2026-05-10", "total": 1, "realizadas": 1, "agendadas": 0}
    ]


# ------------------------------------------------- 8.5 relatorio de defesas
def test_relatorio_agrupa_por_dia_e_bate_com_a_consulta_direta(
    api_como, admin, novo_tcc, com_banca, orientador, outros_docentes
):
    membros_b = [
        orientador.usuario,
        outros_docentes[2].usuario,
        outros_docentes[3].usuario,
    ]
    com_banca(novo_tcc(_quando(2026, 11, 3)), _quando(2026, 11, 10, 9))
    com_banca(
        novo_tcc(_quando(2026, 11, 3)), _quando(2026, 11, 10, 14), membros=membros_b
    )
    com_banca(novo_tcc(_quando(2026, 11, 3)), _quando(2026, 10, 20, 9))
    futura = timezone.localtime(timezone.now() + timedelta(days=2)).replace(
        hour=10, minute=0, second=0, microsecond=0
    )
    com_banca(novo_tcc(_quando(2026, 11, 3)), futura)

    dados = api_como(admin).get(URL_RELATORIO, {"mes": "2026-11"}).data

    esperado = Banca.objects.filter(
        data_hora_inicio__date__gte=date(2026, 11, 1),
        data_hora_inicio__date__lte=date(2026, 11, 30),
    ).count()
    assert dados["total"] == esperado
    dia_10 = next(d for d in dados["dias"] if d["data"] == "2026-11-10")
    assert dia_10["total"] == 2
    assert dia_10["realizadas"] == 2
    assert [d["tcc_titulo"] for d in dia_10["defesas"]] == ["TCC", "TCC"]
    assert dados["periodo"] == {"inicio": "2026-11-01", "fim": "2026-11-30"}


def test_relatorio_filtra_por_situacao(api_como, admin, novo_tcc, com_banca):
    agora = timezone.now()
    com_banca(novo_tcc(_quando(2026, 1, 3)), agora - timedelta(hours=3))
    com_banca(novo_tcc(_quando(2026, 1, 3)), agora - timedelta(hours=1))  # em andamento
    de = timezone.localdate(agora - timedelta(days=1)).isoformat()
    ate = timezone.localdate(agora + timedelta(days=1)).isoformat()

    def total(situacao):
        params = {"de": de, "ate": ate, "situacao": situacao}
        return api_como(admin).get(URL_RELATORIO, params).data["total"]

    assert total("REALIZADA") == 1
    assert total("AGENDADA") == 1


@pytest.mark.parametrize(
    ("params", "campo"),
    [
        ({"de": "2026-11-30", "ate": "2026-11-01"}, "ate"),
        ({"de": "2026-11-01"}, "ate"),
        ({"mes": "2026-13"}, "mes"),
        ({"semestre": "2026"}, "semestre"),
        ({"ano": "26"}, "ano"),
        ({"situacao": "CANCELADA"}, "situacao"),
    ],
)
def test_relatorio_recusa_filtros_invalidos(api_como, admin, params, campo):
    resposta = api_como(admin).get(URL_RELATORIO, params)
    assert resposta.status_code == 400
    assert campo in resposta.data


def test_intervalo_invertido_usa_a_mensagem_do_prototipo(api_como, admin):
    resposta = api_como(admin).get(
        URL_RELATORIO, {"de": "2026-11-30", "ate": "2026-11-01"}
    )
    assert str(resposta.data["ate"]) == "A data final é anterior à inicial."


@pytest.mark.parametrize(
    ("tipo", "esperado"),
    [
        (TipoUsuario.DOCENTE, 200),
        (TipoUsuario.SECRETARIA, 200),
        (TipoUsuario.ALUNO, 403),
        (TipoUsuario.MEMBRO_EXTERNO, 403),
    ],
)
def test_relatorio_so_para_perfis_de_gestao(api_como, criar_usuario, tipo, esperado):
    assert api_como(criar_usuario(tipo)).get(URL_RELATORIO).status_code == esperado


def test_ultimos_semestres_atravessam_o_ano():
    assert periodo.ultimos_semestres(5, date(2026, 3, 1)) == [
        "2024.1",
        "2024.2",
        "2025.1",
        "2025.2",
        "2026.1",
    ]
    assert periodo.semestres_no_intervalo(
        periodo.Intervalo(date(2025, 12, 1), date(2026, 1, 31))
    ) == ["2025.2", "2026.1"]
