"""RD10, RBN07, RBN08 e RD13: voltar a situacao, trocar o autor e inativar o TCC.

So o Professor de TCC faz isto; o Administrador faz o mesmo em contingencia
(decisao A3). Toda acao pede justificativa ou motivo e fica em LOG_AUDITORIA.
"""

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from core.models import (
    TCC,
    Banca,
    Curso,
    HistoricoStatus,
    LogAuditoria,
    StatusTCC,
    TipoUsuario,
)
from core.services import banca as servico_banca
from core.services import tcc as servico

pytestmark = pytest.mark.django_db

URL = "/api/tccs/"


def _logs(tcc, campo):
    return LogAuditoria.objects.filter(entidade="TCC", registro_id=tcc.pk, campo=campo)


@pytest.fixture
def admin(criar_usuario):
    return criar_usuario(TipoUsuario.ADMINISTRADOR)


@pytest.fixture
def com_banca(orientador, outros_docentes):
    def _banca(tcc, inicio):
        banca = servico_banca.cadastrar_banca(
            tcc=tcc,
            titulares=[
                orientador.usuario,
                outros_docentes[0].usuario,
                outros_docentes[1].usuario,
            ],
            data_hora_inicio=timezone.now() + timedelta(days=30),
            tipo_local="REMOTO",
            link_remoto="https://meet.example.com/x",
            usuario=orientador.usuario,
        )
        Banca.objects.filter(pk=banca.pk).update(data_hora_inicio=inicio)
        return banca

    return _banca


def _status(tcc, status):
    TCC.objects.filter(pk=tcc.pk).update(status=status)
    tcc.refresh_from_db()


def _voltar(tcc, usuario, justificativa="Marcado por engano"):
    return servico.mudar_situacao(
        tcc_id=tcc.pk,
        status=StatusTCC.EM_DESENVOLVIMENTO,
        usuario=usuario,
        justificativa=justificativa,
    )


# ============================================================ RD10: voltar
@pytest.mark.parametrize(
    "de", [StatusTCC.APRESENTADO, StatusTCC.APROVADO_POR_PUBLICACAO]
)
def test_professor_de_tcc_volta_para_em_desenvolvimento(tcc, professor_tcc, de):
    _status(tcc, de)

    _voltar(tcc, professor_tcc.usuario)

    tcc.refresh_from_db()
    assert tcc.status == StatusTCC.EM_DESENVOLVIMENTO
    ultimo = HistoricoStatus.objects.filter(tcc=tcc).order_by("-data_alteracao")[0]
    assert ultimo.status == StatusTCC.EM_DESENVOLVIMENTO
    assert ultimo.justificativa == "Marcado por engano"
    assert ultimo.alterado_por == professor_tcc.usuario
    assert _logs(tcc, "status").filter(valor_anterior=de).exists()


def test_administrador_volta_em_contingencia(tcc, admin):
    _status(tcc, StatusTCC.APRESENTADO)

    _voltar(tcc, admin)

    tcc.refresh_from_db()
    assert tcc.status == StatusTCC.EM_DESENVOLVIMENTO


@pytest.mark.parametrize("justificativa", [None, "", "   "])
def test_voltar_sem_justificativa_e_recusado(tcc, professor_tcc, justificativa):
    _status(tcc, StatusTCC.APRESENTADO)

    with pytest.raises(ValidationError) as erro:
        _voltar(tcc, professor_tcc.usuario, justificativa)

    assert "justificativa" in erro.value.detail
    tcc.refresh_from_db()
    assert tcc.status == StatusTCC.APRESENTADO


def test_orientador_nao_volta_a_situacao(tcc, orientador):
    _status(tcc, StatusTCC.APRESENTADO)

    with pytest.raises(PermissionDenied):
        _voltar(tcc, orientador.usuario)

    tcc.refresh_from_db()
    assert tcc.status == StatusTCC.APRESENTADO


def test_nao_apresentado_continua_final(tcc, professor_tcc):
    TCC.objects.filter(pk=tcc.pk).update(
        status=StatusTCC.NAO_APRESENTADO, motivo_nao_apresentacao="DESISTENCIA"
    )

    with pytest.raises(ValidationError, match="não permitida"):
        _voltar(tcc, professor_tcc.usuario)


def test_api_volta_a_situacao_para_o_professor_de_tcc(
    api_como, tcc, professor_tcc, orientador
):
    _status(tcc, StatusTCC.APRESENTADO)
    corpo = {"status": "EM_DESENVOLVIMENTO", "justificativa": "Defesa adiada"}

    negado = api_como(orientador.usuario).post(
        f"{URL}{tcc.pk}/situacao/", corpo, format="json"
    )
    ok = api_como(professor_tcc.usuario).post(
        f"{URL}{tcc.pk}/situacao/", corpo, format="json"
    )

    assert negado.status_code == 403
    assert _logs(tcc, "acesso_negado").filter(valor_novo__contains="voltar").exists()
    assert ok.status_code == 200, ok.data
    assert ok.data["status"] == "EM_DESENVOLVIMENTO"


# ========================================================= RBN07: trocar autor
@pytest.fixture
def outro_aluno(criar_aluno):
    return criar_aluno()


def _trocar(tcc, autor, usuario, justificativa="Troca autorizada pela coordenação"):
    return servico.trocar_autor(
        tcc_id=tcc.pk, autor=autor, justificativa=justificativa, usuario=usuario
    )


def test_professor_de_tcc_troca_o_autor_com_justificativa_no_log(
    tcc, professor_tcc, outro_aluno
):
    antigo = tcc.autor

    _trocar(tcc, outro_aluno, professor_tcc.usuario)

    tcc.refresh_from_db()
    assert tcc.autor == outro_aluno
    assert tcc.curso == outro_aluno.curso
    troca = _logs(tcc, "autor").get()
    assert (troca.valor_anterior, troca.valor_novo) == (
        str(antigo.pk),
        str(outro_aluno.pk),
    )
    assert troca.responsavel == professor_tcc.usuario
    assert (
        _logs(tcc, "autor_justificativa").get().valor_novo
        == "Troca autorizada pela coordenação"
    )


def test_administrador_troca_o_autor_em_contingencia(tcc, admin, outro_aluno):
    _trocar(tcc, outro_aluno, admin)

    tcc.refresh_from_db()
    assert tcc.autor == outro_aluno


@pytest.mark.parametrize("justificativa", [None, "", "  "])
def test_trocar_autor_sem_justificativa_e_recusado(
    tcc, professor_tcc, outro_aluno, justificativa
):
    antigo = tcc.autor

    with pytest.raises(ValidationError) as erro:
        _trocar(tcc, outro_aluno, professor_tcc.usuario, justificativa)

    assert "justificativa" in erro.value.detail
    tcc.refresh_from_db()
    assert tcc.autor == antigo
    assert not _logs(tcc, "autor").exists()


def test_orientador_nao_troca_o_autor(tcc, orientador, outro_aluno):
    antigo = tcc.autor

    with pytest.raises(PermissionDenied):
        _trocar(tcc, outro_aluno, orientador.usuario)

    tcc.refresh_from_db()
    assert tcc.autor == antigo


def test_trocar_pelo_mesmo_autor_e_recusado(tcc, professor_tcc):
    with pytest.raises(ValidationError, match="já é o autor"):
        _trocar(tcc, tcc.autor, professor_tcc.usuario)


def test_novo_autor_inativo_e_recusado(tcc, professor_tcc, outro_aluno):
    outro_aluno.usuario.ativo = False
    outro_aluno.usuario.save(update_fields=["ativo"])

    with pytest.raises(ValidationError, match="inativo"):
        _trocar(tcc, outro_aluno, professor_tcc.usuario)


def test_novo_autor_de_outro_curso_e_recusado(tcc, professor_tcc, outro_aluno):
    outro_curso = Curso.objects.exclude(pk=tcc.curso_id).first()
    outro_aluno.curso = outro_curso
    outro_aluno.save(update_fields=["curso"])

    with pytest.raises(ValidationError, match="mesmo curso"):
        _trocar(tcc, outro_aluno, professor_tcc.usuario)


def test_novo_autor_com_tcc_ativo_no_curso_e_recusado(
    tcc, professor_tcc, outro_aluno, orientador, area
):
    servico.cadastrar_tcc(
        dados={
            "titulo": "Outro TCC",
            "area_conhecimento": area,
            "modalidade": "DEFESA_EM_BANCA",
            "autor": outro_aluno,
            "orientador": orientador,
        },
        usuario=orientador.usuario,
    )

    with pytest.raises(ValidationError, match="já tem um TCC ativo"):
        _trocar(tcc, outro_aluno, professor_tcc.usuario)


def test_tcc_inativo_nao_troca_de_autor(tcc, professor_tcc, outro_aluno):
    TCC.objects.filter(pk=tcc.pk).update(ativo=False, motivo_inativacao="x")

    with pytest.raises(ValidationError, match="inativo"):
        _trocar(tcc, outro_aluno, professor_tcc.usuario)


def test_api_troca_o_autor(api_como, tcc, professor_tcc, orientador, outro_aluno):
    corpo = {"autor": str(outro_aluno.pk), "justificativa": "Aluno trocou de dupla"}

    negado = api_como(orientador.usuario).post(
        f"{URL}{tcc.pk}/autor/", corpo, format="json"
    )
    ok = api_como(professor_tcc.usuario).post(
        f"{URL}{tcc.pk}/autor/", corpo, format="json"
    )
    sem = api_como(professor_tcc.usuario).post(
        f"{URL}{tcc.pk}/autor/", {"autor": str(outro_aluno.pk)}, format="json"
    )

    assert negado.status_code == 403
    assert _logs(tcc, "acesso_negado").filter(valor_novo__contains="autor").exists()
    assert ok.status_code == 200, ok.data
    assert str(ok.data["autor"]) == str(outro_aluno.pk)
    assert sem.status_code == 400


# ===================================================== RBN08 e RD13: inativar
def test_professor_de_tcc_inativa_com_motivo(tcc, professor_tcc):
    servico.inativar_tcc(
        tcc_id=tcc.pk, motivo="Cadastro duplicado", usuario=professor_tcc.usuario
    )

    tcc.refresh_from_db()
    assert tcc.ativo is False
    assert tcc.motivo_inativacao == "Cadastro duplicado"
    assert (
        _logs(tcc, "ativo").filter(valor_anterior="True", valor_novo="False").exists()
    )
    assert _logs(tcc, "motivo_inativacao").get().valor_novo == "Cadastro duplicado"
    assert TCC.objects.filter(pk=tcc.pk).exists()  # nada se apaga


def test_inativar_libera_o_aluno_para_um_novo_tcc(tcc, professor_tcc, orientador, area):
    servico.inativar_tcc(tcc_id=tcc.pk, motivo="Erro", usuario=professor_tcc.usuario)

    novo = servico.cadastrar_tcc(
        dados={
            "titulo": "Novo começo",
            "area_conhecimento": area,
            "modalidade": "DEFESA_EM_BANCA",
            "autor": tcc.autor,
            "orientador": orientador,
        },
        usuario=orientador.usuario,
    )

    assert novo.ativo is True


def test_administrador_inativa_em_contingencia(tcc, admin):
    servico.inativar_tcc(tcc_id=tcc.pk, motivo="Suporte", usuario=admin)

    tcc.refresh_from_db()
    assert tcc.ativo is False


@pytest.mark.parametrize("motivo", [None, "", "   "])
def test_inativar_sem_motivo_e_recusado(tcc, professor_tcc, motivo):
    with pytest.raises(ValidationError) as erro:
        servico.inativar_tcc(
            tcc_id=tcc.pk, motivo=motivo, usuario=professor_tcc.usuario
        )

    assert "motivo" in erro.value.detail
    tcc.refresh_from_db()
    assert tcc.ativo is True


def test_orientador_nao_inativa(tcc, orientador):
    with pytest.raises(PermissionDenied):
        servico.inativar_tcc(tcc_id=tcc.pk, motivo="x", usuario=orientador.usuario)

    tcc.refresh_from_db()
    assert tcc.ativo is True


def test_tcc_ja_inativo_nao_inativa_de_novo(tcc, professor_tcc):
    servico.inativar_tcc(tcc_id=tcc.pk, motivo="a", usuario=professor_tcc.usuario)

    with pytest.raises(ValidationError, match="já está inativo"):
        servico.inativar_tcc(tcc_id=tcc.pk, motivo="b", usuario=professor_tcc.usuario)


def test_tcc_com_defesa_realizada_nao_e_inativado(tcc, professor_tcc, com_banca):
    com_banca(tcc, timezone.now() - timedelta(days=3))

    with pytest.raises(ValidationError, match="defesa realizada"):
        servico.inativar_tcc(tcc_id=tcc.pk, motivo="x", usuario=professor_tcc.usuario)

    tcc.refresh_from_db()
    assert tcc.ativo is True


def test_tcc_com_banca_futura_pode_ser_inativado(tcc, professor_tcc, com_banca):
    com_banca(tcc, timezone.now() + timedelta(days=10))

    servico.inativar_tcc(
        tcc_id=tcc.pk, motivo="Desistência", usuario=professor_tcc.usuario
    )

    tcc.refresh_from_db()
    assert tcc.ativo is False


def test_tcc_inativo_nao_muda_de_situacao(tcc, professor_tcc):
    servico.inativar_tcc(tcc_id=tcc.pk, motivo="a", usuario=professor_tcc.usuario)

    with pytest.raises(ValidationError, match="inativo"):
        servico.mudar_situacao(
            tcc_id=tcc.pk, status=StatusTCC.APRESENTADO, usuario=professor_tcc.usuario
        )


def test_api_inativa_o_tcc(api_como, tcc, professor_tcc, orientador):
    negado = api_como(orientador.usuario).post(
        f"{URL}{tcc.pk}/inativar/", {"motivo": "x"}, format="json"
    )
    sem = api_como(professor_tcc.usuario).post(
        f"{URL}{tcc.pk}/inativar/", {"motivo": ""}, format="json"
    )
    ok = api_como(professor_tcc.usuario).post(
        f"{URL}{tcc.pk}/inativar/", {"motivo": "Cadastro duplicado"}, format="json"
    )

    assert negado.status_code == 403
    assert _logs(tcc, "acesso_negado").filter(valor_novo__contains="inativar").exists()
    assert sem.status_code == 400
    assert ok.status_code == 200, ok.data
    assert ok.data["ativo"] is False
    assert ok.data["motivo_inativacao"] == "Cadastro duplicado"
