"""RD29, RBN56, STK03: o relatorio de defesas e a exportacao respeitam o escopo.

O orientador so ve as defesas dos proprios orientandos. Professor de TCC,
Secretaria e Administrador veem todas. A mesma regra vale para a tela e para
os arquivos .xlsx e PDF.
"""

import io
from datetime import timedelta
from unittest import mock

import pytest
from django.utils import timezone
from openpyxl import load_workbook

from core.models import Banca, TipoUsuario
from core.services import banca as servico_banca
from core.services import exportacao_arquivos
from core.services import tcc as servico_tcc

URL = "/api/relatorios/defesas/"
URL_EXPORTAR = "/api/relatorios/defesas/exportar/"


@pytest.fixture
def defesa_de(criar_aluno, area, outros_docentes):
    """Cria um TCC do orientador dado, com uma banca daqui a 30 dias."""
    banca_com = iter(range(30, 300, 3))

    def _criar(orientador, titulo):
        tcc = servico_tcc.cadastrar_tcc(
            dados={
                "titulo": titulo,
                "area_conhecimento": area,
                "modalidade": "DEFESA_EM_BANCA",
                "autor": criar_aluno(),
                "orientador": orientador,
            },
            usuario=orientador.usuario,
        )
        banca = servico_banca.cadastrar_banca(
            tcc=tcc,
            titulares=[
                orientador.usuario,
                outros_docentes[0].usuario,
                outros_docentes[1].usuario,
            ],
            data_hora_inicio=timezone.now() + timedelta(days=next(banca_com)),
            tipo_local="REMOTO",
            link_remoto=f"https://meet.example.com/{tcc.pk}",
            usuario=orientador.usuario,
        )
        return tcc, banca

    return _criar


@pytest.fixture
def duas_defesas(criar_docente, defesa_de):
    """Dois orientadores, cada um com uma defesa, no mesmo ano."""
    ana, bruno = criar_docente(), criar_docente()
    tcc_ana, _ = defesa_de(ana, "TCC da Ana")
    tcc_bruno, _ = defesa_de(bruno, "TCC do Bruno")
    return ana, bruno, tcc_ana, tcc_bruno


def _titulos(resposta):
    return sorted(
        defesa["tcc_titulo"]
        for dia in resposta.data["dias"]
        for defesa in dia["defesas"]
    )


def _titulos_da_planilha(resposta):
    aba = load_workbook(io.BytesIO(resposta.content)).active
    linhas = list(aba.iter_rows(values_only=True))
    inicio = next(i for i, linha in enumerate(linhas) if linha[0] == "Data")
    return sorted(linha[3] for linha in linhas[inicio + 1 :])


def _ano():
    return {"ano": str((timezone.now() + timedelta(days=30)).year)}


@pytest.mark.django_db
def test_orientador_ve_so_as_defesas_dos_proprios_orientandos(api_como, duas_defesas):
    ana, bruno, *_ = duas_defesas

    da_ana = api_como(ana.usuario).get(URL, _ano())
    do_bruno = api_como(bruno.usuario).get(URL, _ano())

    assert _titulos(da_ana) == ["TCC da Ana"]
    assert da_ana.data["total"] == 1
    assert _titulos(do_bruno) == ["TCC do Bruno"]


@pytest.mark.django_db
def test_coorientador_ve_as_defesas_em_que_coorienta(
    api_como, criar_docente, duas_defesas
):
    _, _, tcc_ana, _ = duas_defesas
    coorientador = criar_docente()
    tcc_ana.coorientador = coorientador
    tcc_ana.save(update_fields=["coorientador"])

    resposta = api_como(coorientador.usuario).get(URL, _ano())

    assert _titulos(resposta) == ["TCC da Ana"]


@pytest.mark.django_db
def test_docente_sem_orientandos_recebe_relatorio_vazio(
    api_como, criar_docente, duas_defesas
):
    resposta = api_como(criar_docente().usuario).get(URL, _ano())

    assert resposta.status_code == 200
    assert resposta.data["total"] == 0
    assert resposta.data["dias"] == []


@pytest.mark.django_db
def test_membro_de_banca_que_nao_orienta_nao_ve_a_defesa_no_relatorio(
    api_como, outros_docentes, duas_defesas
):
    # outros_docentes[0] e titular das duas bancas, mas nao orienta nenhum TCC
    resposta = api_como(outros_docentes[0].usuario).get(URL, _ano())

    assert resposta.data["total"] == 0


@pytest.mark.django_db
def test_totais_acompanham_o_escopo(api_como, duas_defesas):
    ana, *_ = duas_defesas

    resposta = api_como(ana.usuario).get(URL, _ano())

    assert resposta.data["total"] == 1
    assert resposta.data["agendadas"] == 1
    assert resposta.data["realizadas"] == 0
    assert Banca.objects.count() == 2


@pytest.mark.django_db
@pytest.mark.parametrize("quem", ["professor_tcc", "secretaria", "administrador"])
def test_professor_de_tcc_secretaria_e_administrador_veem_todas(
    api_como, criar_usuario, professor_tcc, duas_defesas, quem
):
    usuario = {
        "professor_tcc": professor_tcc.usuario,
        "secretaria": criar_usuario(TipoUsuario.SECRETARIA),
        "administrador": criar_usuario(TipoUsuario.ADMINISTRADOR),
    }[quem]

    resposta = api_como(usuario).get(URL, _ano())

    assert _titulos(resposta) == ["TCC da Ana", "TCC do Bruno"]


@pytest.mark.django_db
def test_exportacao_xlsx_traz_so_as_defesas_do_escopo(api_como, duas_defesas):
    ana, *_ = duas_defesas

    resposta = api_como(ana.usuario).get(URL_EXPORTAR, {**_ano(), "formato": "xlsx"})

    assert resposta.status_code == 200
    assert _titulos_da_planilha(resposta) == ["TCC da Ana"]


@pytest.mark.django_db
def test_exportacao_xlsx_do_administrador_traz_tudo(
    api_como, criar_usuario, duas_defesas
):
    admin = criar_usuario(TipoUsuario.ADMINISTRADOR)

    resposta = api_como(admin).get(URL_EXPORTAR, {**_ano(), "formato": "xlsx"})

    assert _titulos_da_planilha(resposta) == ["TCC da Ana", "TCC do Bruno"]


@pytest.mark.django_db
def test_exportacao_pdf_recebe_so_as_defesas_do_escopo(api_como, duas_defesas):
    ana, *_ = duas_defesas
    with mock.patch.object(
        exportacao_arquivos, "gerar_pdf", return_value=b"%PDF-1.4 teste"
    ) as gerar:
        resposta = api_como(ana.usuario).get(URL_EXPORTAR, {**_ano(), "formato": "pdf"})

    assert resposta.status_code == 200
    dados = gerar.call_args.args[0]
    assert [d["tcc_titulo"] for dia in dados["dias"] for d in dia["defesas"]] == [
        "TCC da Ana"
    ]
    assert dados["total"] == 1


@pytest.mark.django_db
def test_escopo_nao_aumenta_o_numero_de_consultas(
    api_como, duas_defesas, django_assert_max_num_queries
):
    ana, *_ = duas_defesas
    with django_assert_max_num_queries(5):
        resposta = api_como(ana.usuario).get(
            URL_EXPORTAR, {**_ano(), "formato": "xlsx"}
        )
    assert resposta.status_code == 200
