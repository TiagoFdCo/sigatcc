"""D2 (8.4): exportacao do relatorio de defesas em .xlsx e PDF.

Criterio de aceite: o arquivo sai com os filtros ativos, em ate 10 s (RNF04),
e usa os mesmos filtros e a mesma permissao do relatorio (8.5, RBN52).
"""

import io
import time
from datetime import UTC, datetime, timedelta
from unittest import mock

import pytest
from django.utils import timezone
from openpyxl import load_workbook

from core.models import TCC, Banca, Curso, TipoUsuario
from core.services import banca as servico_banca
from core.services import exportacao, exportacao_arquivos
from core.services import tcc as servico_tcc

URL = "/api/relatorios/defesas/exportar/"
URL_RELATORIO = "/api/relatorios/defesas/"
XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


def _quando(ano, mes, dia, hora=14):
    return datetime(ano, mes, dia, hora, 0, tzinfo=timezone.get_current_timezone())


@pytest.fixture
def admin(criar_usuario):
    return criar_usuario(TipoUsuario.ADMINISTRADOR)


@pytest.fixture
def novo_tcc(criar_aluno, orientador, area):
    def _novo(curso=None):
        aluno = criar_aluno()
        if curso is not None:
            aluno.curso = curso
            aluno.save(update_fields=["curso"])
        tcc = servico_tcc.cadastrar_tcc(
            dados={
                "titulo": "TCC",
                "area_conhecimento": area,
                "modalidade": "DEFESA_EM_BANCA",
                "autor": aluno,
                "orientador": orientador,
            },
            usuario=orientador.usuario,
        )
        TCC.objects.filter(pk=tcc.pk).update(data_cadastro=_quando(2026, 1, 3))
        tcc.refresh_from_db()
        return tcc

    return _novo


@pytest.fixture
def com_banca(orientador, outros_docentes):
    dias = iter(range(30, 300, 3))  # cada banca nasce num dia livre (B8 exige futuro)

    def _banca(tcc, inicio):
        banca = servico_banca.cadastrar_banca(
            tcc=tcc,
            titulares=[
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


def _linhas(resposta):
    """Linhas de defesa da planilha (abaixo do cabecalho 'Data')."""
    aba = load_workbook(io.BytesIO(resposta.content)).active
    linhas = list(aba.iter_rows(values_only=True))
    inicio = next(i for i, linha in enumerate(linhas) if linha[0] == "Data")
    return linhas[inicio + 1 :]


def _topo(resposta):
    aba = load_workbook(io.BytesIO(resposta.content)).active
    return {linha[0]: linha[1] for linha in aba.iter_rows(max_row=8, values_only=True)}


# ============================================================ planilha (.xlsx)
@pytest.mark.django_db
def test_planilha_traz_as_defesas_do_relatorio(api_como, admin, novo_tcc, com_banca):
    primeiro = novo_tcc()
    com_banca(primeiro, _quando(2026, 11, 10, 9))
    com_banca(novo_tcc(), _quando(2026, 11, 12, 14))
    com_banca(novo_tcc(), _quando(2026, 10, 20, 9))  # fora do mes
    cliente = api_como(admin)

    resposta = cliente.get(URL, {"mes": "2026-11", "formato": "xlsx"})

    assert resposta.status_code == 200
    assert resposta["Content-Type"] == XLSX
    assert (
        resposta["Content-Disposition"]
        == 'attachment; filename="relatorio-defesas_2026-11-01_a_2026-11-30.xlsx"'
    )
    linhas = _linhas(resposta)
    esperado = cliente.get(URL_RELATORIO, {"mes": "2026-11"}).data["total"]
    assert len(linhas) == esperado == 2
    primeira = linhas[0]
    assert primeira[0] == "10/11/2026"
    assert primeira[1:3] == ("09:00", "11:00")
    assert primeira[3] == "TCC"
    assert primeira[6] == exportacao.nome_do_curso(primeiro.curso.nome)
    assert primeira[7] == "Remoto"
    assert primeira[9] == "Realizada"


@pytest.mark.django_db
def test_planilha_mostra_os_filtros_ativos_no_topo(
    api_como, admin, novo_tcc, com_banca
):
    com_banca(novo_tcc(), _quando(2026, 11, 10, 9))

    topo = _topo(api_como(admin).get(URL, {"mes": "2026-11", "formato": "xlsx"}))

    assert topo["Período:"] == "01/11/2026 a 30/11/2026"
    assert topo["Curso:"] == "Todos"
    assert topo["Situação:"] == "Todas"
    assert topo["Resumo:"] == "1 defesas: 1 realizadas e 0 agendadas."


@pytest.mark.django_db
def test_planilha_respeita_curso_e_situacao_como_o_relatorio(
    api_como, admin, novo_tcc, com_banca
):
    sistemas = Curso.objects.get(nome="SISTEMAS_INFORMACAO")
    agora = timezone.now()
    com_banca(novo_tcc(), agora - timedelta(hours=5))  # realizada, engenharia
    com_banca(novo_tcc(curso=sistemas), agora - timedelta(hours=5))  # realizada
    com_banca(novo_tcc(curso=sistemas), agora + timedelta(hours=30))  # agendada
    de = timezone.localdate(agora - timedelta(days=1)).isoformat()
    ate = timezone.localdate(agora + timedelta(days=3)).isoformat()
    cliente = api_como(admin)

    for extra in (
        {},
        {"curso": str(sistemas.pk)},
        {"situacao": "REALIZADA"},
        {"situacao": "AGENDADA"},
        {"curso": str(sistemas.pk), "situacao": "AGENDADA"},
    ):
        filtros = {"de": de, "ate": ate, **extra}
        da_tela = cliente.get(URL_RELATORIO, filtros).data["total"]
        do_arquivo = cliente.get(URL, {**filtros, "formato": "xlsx"})
        assert len(_linhas(do_arquivo)) == da_tela, extra

    topo = _topo(
        cliente.get(
            URL,
            {
                "de": de,
                "ate": ate,
                "curso": str(sistemas.pk),
                "situacao": "AGENDADA",
                "formato": "xlsx",
            },
        )
    )
    assert topo["Curso:"] == "Sistemas de Informação"
    assert topo["Situação:"] == "Agendadas"


@pytest.mark.django_db
def test_sem_defesas_ainda_gera_o_arquivo_com_so_o_cabecalho(api_como, admin):
    resposta = api_como(admin).get(URL, {"mes": "2020-01", "formato": "xlsx"})

    assert resposta.status_code == 200
    assert _linhas(resposta) == []


# ======================================================================== PDF
@pytest.mark.django_db
def test_pdf_sai_com_o_tipo_e_o_nome_certos(api_como, admin, novo_tcc, com_banca):
    com_banca(novo_tcc(), _quando(2026, 11, 10, 9))

    resposta = api_como(admin).get(URL, {"ano": "2026", "formato": "PDF"})

    assert resposta.status_code == 200
    assert resposta["Content-Type"] == "application/pdf"
    assert (
        resposta["Content-Disposition"]
        == 'attachment; filename="relatorio-defesas_2026-01-01_a_2026-12-31.pdf"'
    )
    assert resposta.content.startswith(b"%PDF-")


@pytest.mark.django_db
def test_pdf_recebe_os_filtros_ativos_e_as_mesmas_defesas(
    api_como, admin, novo_tcc, com_banca
):
    com_banca(novo_tcc(), _quando(2026, 11, 10, 9))
    with mock.patch.object(
        exportacao.arquivos, "gerar_pdf", return_value=b"%PDF-fake"
    ) as gerar:
        resposta = api_como(admin).get(
            URL, {"mes": "2026-11", "situacao": "REALIZADA", "formato": "pdf"}
        )

    assert resposta.content == b"%PDF-fake"
    dados, filtros_txt, _gerado_em, gerado_por, _curso = gerar.call_args.args
    assert dados["total"] == 1
    assert filtros_txt == [
        ("Período", "01/11/2026 a 30/11/2026"),
        ("Curso", "Todos"),
        ("Situação", "Realizadas"),
    ]
    assert gerado_por == admin.nome_completo


# ================================================== validacao e permissoes
@pytest.mark.django_db
@pytest.mark.parametrize("formato", [None, "", "csv", "docx"])
def test_formato_ausente_ou_desconhecido_devolve_400(api_como, admin, formato):
    params = {"mes": "2026-11"}
    if formato is not None:
        params["formato"] = formato

    resposta = api_como(admin).get(URL, params)

    assert resposta.status_code == 400
    assert "formato" in resposta.data


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("params", "campo"),
    [
        ({"de": "2026-11-30", "ate": "2026-11-01"}, "ate"),
        ({"mes": "2026-13"}, "mes"),
        ({"semestre": "2026"}, "semestre"),
        ({"ano": "26"}, "ano"),
        ({"situacao": "CANCELADA"}, "situacao"),
        ({"curso": "nao-e-uuid"}, "curso"),
    ],
)
@pytest.mark.parametrize("formato", ["xlsx", "pdf"])
def test_filtros_invalidos_tem_a_mesma_resposta_do_relatorio(
    api_como, admin, params, campo, formato
):
    resposta = api_como(admin).get(URL, {**params, "formato": formato})

    assert resposta.status_code == 400
    assert campo in resposta.data


@pytest.mark.django_db
@pytest.mark.parametrize(
    ("tipo", "esperado"),
    [
        (TipoUsuario.ADMINISTRADOR, 200),
        (TipoUsuario.DOCENTE, 200),
        (TipoUsuario.SECRETARIA, 200),
        (TipoUsuario.ALUNO, 403),
        (TipoUsuario.MEMBRO_EXTERNO, 403),
    ],
)
def test_exportacao_tem_o_mesmo_publico_do_relatorio(
    api_como, criar_usuario, tipo, esperado
):
    resposta = api_como(criar_usuario(tipo)).get(URL, {"formato": "xlsx"})
    assert resposta.status_code == esperado


@pytest.mark.django_db
def test_anonimo_nao_exporta(api):
    assert api.get(URL, {"formato": "xlsx"}).status_code in (401, 403)


# =========================================================== desempenho (10 s)
@pytest.mark.django_db
def test_exportar_consulta_o_banco_em_poucas_consultas(
    api_como, admin, django_assert_max_num_queries
):
    with django_assert_max_num_queries(5):
        resposta = api_como(admin).get(URL, {"ano": "2026", "formato": "xlsx"})
    assert resposta.status_code == 200


def _relatorio_sintetico(defesas):
    dias = []
    for numero in range(defesas):
        inicio = datetime(2026, 1, 1, 8, tzinfo=timezone.get_current_timezone())
        inicio += timedelta(days=numero // 5, hours=(numero % 5) * 2)
        dias.append(
            {
                "defesas": [
                    {
                        "tcc_titulo": f"=Título longo de TCC número {numero} & <teste>",
                        "autor_nome": "Maria da Conceição Álvares",
                        "orientador_nome": "Prof. João Ñandú",
                        "curso_nome": "ENG_COMPUTACAO",
                        "inicio": inicio.isoformat(),
                        "fim": (inicio + timedelta(hours=2)).isoformat(),
                        "tipo_local": "PRESENCIAL",
                        "local": "Bloco 2 · Sala 5",
                        "situacao": "REALIZADA",
                    }
                ]
            }
        )
    return {"total": defesas, "realizadas": defesas, "agendadas": 0, "dias": dias}


@pytest.mark.parametrize("gerar", ["gerar_xlsx", "gerar_pdf"])
def test_gerar_2000_defesas_leva_bem_menos_que_10_segundos(gerar):
    relatorio = _relatorio_sintetico(2000)
    filtros = [("Período", "01/01/2026 a 31/12/2026")]

    inicio = time.perf_counter()
    conteudo = getattr(exportacao_arquivos, gerar)(
        relatorio,
        filtros,
        datetime(2026, 12, 8, 9, 0, tzinfo=UTC),
        "Admin",
        exportacao.nome_do_curso,
    )
    duracao = time.perf_counter() - inicio

    assert conteudo
    assert duracao < 10, f"{gerar} levou {duracao:.1f} s (limite do RNF04: 10 s)"


def test_texto_que_comeca_com_igual_fica_como_texto_na_planilha():
    conteudo = exportacao_arquivos.gerar_xlsx(
        _relatorio_sintetico(1),
        [("Período", "x")],
        datetime(2026, 12, 8, 9, 0, tzinfo=UTC),
        "Admin",
    )
    aba = load_workbook(io.BytesIO(conteudo)).active
    celula = next(
        c
        for linha in aba.iter_rows()
        for c in linha
        if str(c.value).startswith("=Título")
    )
    assert celula.data_type == "s"
