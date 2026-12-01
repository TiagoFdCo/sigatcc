"""D12 (6.4): avaliacao da banca (RBN60, RD28, RD32).

Criterio de aceite do pacote: so titulares avaliam; nota fora de 0 a 10
recusada; media com as 3 avaliacoes.
"""

import re
from datetime import timedelta
from decimal import Decimal

import pytest
from django.core import mail
from django.utils import timezone

from core.models import (
    Avaliacao,
    Banca,
    LogAuditoria,
    ParticipacaoBanca,
    StatusTCC,
    TipoUsuario,
)
from core.services import banca as servico_banca
from core.services import convites as servico_convites

pytestmark = pytest.mark.django_db


def _url(banca, sufixo="avaliacao"):
    return f"/api/bancas/{banca.pk}/{sufixo}/"


def _mover_defesa(banca, horas_atras):
    """A banca nasce no futuro (B8); os testes a levam para o passado."""
    inicio = timezone.now() - timedelta(hours=horas_atras)
    Banca.objects.filter(pk=banca.pk).update(data_hora_inicio=inicio)
    banca.refresh_from_db()
    return banca


@pytest.fixture
def banca(dados_banca, orientador, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        criada = servico_banca.cadastrar_banca(
            **dados_banca, usuario=orientador.usuario
        )
    return _mover_defesa(criada, horas_atras=3)  # defesa ja terminou


@pytest.fixture
def titulares(dados_banca):
    return dados_banca["titulares"]


@pytest.fixture
def suplente(dados_banca):
    return dados_banca["suplentes"][0]


def _avaliar(api_como, usuario, banca, nota="8.50", parecer="Bom trabalho.", **extra):
    corpo = {"nota": nota, "parecer": parecer, "presente": True, **extra}
    return api_como(usuario).post(_url(banca), corpo, format="json")


def _participacao(banca, usuario):
    return ParticipacaoBanca.objects.get(banca=banca, usuario=usuario)


# ------------------------------------------------------------ lancamento
def test_titular_lanca_avaliacao_e_ve_no_painel(api_como, banca, titulares):
    resposta = _avaliar(api_como, titulares[1], banca, nota="8,75")

    assert resposta.status_code == 201, resposta.data
    assert resposta.data["voce"]["avaliacao"]["nota"] == "8.75"
    assert resposta.data["voce"]["pode_avaliar"] is False
    assert resposta.data["nota_final"] is None
    minha = next(m for m in resposta.data["membros"] if m["voce"])
    assert minha["situacao"] == "ENVIADA"
    assert _participacao(banca, titulares[1]).presente is True
    assert LogAuditoria.objects.filter(entidade="AVALIACAO", campo="nota").exists()


def test_tres_avaliacoes_calculam_a_media_e_tcc_vira_apresentado(
    api_como, banca, titulares
):
    for usuario, nota in zip(titulares, ["8.50", "8.75", "9.00"], strict=True):
        resposta = _avaliar(api_como, usuario, banca, nota=nota)
        assert resposta.status_code == 201, resposta.data

    assert resposta.data["nota_final"] == "8.75"
    assert resposta.data["nota_final_calculada_em"] is not None
    banca.tcc.refresh_from_db()
    assert banca.tcc.status == StatusTCC.APRESENTADO
    historico = banca.tcc.historico_status.first()
    assert "8.75" in historico.justificativa


def test_media_arredonda_para_duas_casas(api_como, banca, titulares):
    for usuario, nota in zip(titulares, ["7", "8", "8"], strict=True):
        resposta = _avaliar(api_como, usuario, banca, nota=nota)
    assert resposta.data["nota_final"] == "7.67"


@pytest.mark.parametrize(
    ("nota", "mensagem"),
    [
        ("10.01", "A nota vai de 0 a 10."),
        ("-1", "A nota vai de 0 a 10."),
        ("abc", "A nota vai de 0 a 10."),
        ("8.755", "Use até duas casas decimais, como 8,75."),
    ],
)
def test_nota_fora_de_0_a_10_ou_com_3_casas_e_recusada(
    api_como, banca, titulares, nota, mensagem
):
    resposta = _avaliar(api_como, titulares[1], banca, nota=nota)

    assert resposta.status_code == 400
    assert resposta.data["nota"] == [mensagem]
    assert not Avaliacao.objects.exists()


def test_notas_nos_limites_sao_aceitas(api_como, banca, titulares):
    assert _avaliar(api_como, titulares[1], banca, nota="0").status_code == 201
    assert _avaliar(api_como, titulares[2], banca, nota="10").status_code == 201


def test_parecer_e_obrigatorio(api_como, banca, titulares):
    resposta = _avaliar(api_como, titulares[1], banca, parecer="   ")
    assert resposta.status_code == 400
    assert "parecer" in resposta.data


def test_presenca_desmarcada_e_recusada(api_como, banca, titulares):
    resposta = _avaliar(api_como, titulares[1], banca, presente=False)
    assert resposta.status_code == 400
    assert "Só quem esteve na defesa avalia" in str(resposta.data["presente"])


def test_avaliacao_so_abre_depois_da_defesa(api_como, banca, titulares):
    _mover_defesa(banca, horas_atras=1)  # defesa em andamento

    painel = api_como(titulares[1]).get(_url(banca)).data
    assert painel["avaliacao_aberta"] is False
    assert painel["voce"]["pode_avaliar"] is False
    assert all(m["situacao"] == "AGUARDANDO_DEFESA" for m in painel["membros"])

    resposta = _avaliar(api_como, titulares[1], banca)
    assert resposta.status_code == 400
    assert "abre depois da defesa" in str(resposta.data)


def test_membro_nao_envia_duas_vezes(api_como, banca, titulares):
    _avaliar(api_como, titulares[1], banca)
    resposta = _avaliar(api_como, titulares[1], banca, nota="9")

    assert resposta.status_code == 400
    assert "já enviou" in str(resposta.data)
    assert Avaliacao.objects.get().nota == Decimal("8.50")


def test_suplente_sem_substituicao_nao_avalia(api_como, banca, suplente):
    painel = api_como(suplente).get(_url(banca)).data
    assert painel["voce"]["pode_avaliar"] is False
    assert "suplente" in painel["voce"]["motivo"]

    resposta = _avaliar(api_como, suplente, banca)
    assert resposta.status_code == 403


def test_quem_nao_e_da_banca_nao_avalia(api_como, banca, criar_docente):
    estranho = criar_docente().usuario
    assert _avaliar(api_como, estranho, banca).status_code == 403
    assert api_como(estranho).get(_url(banca)).status_code == 403


def test_aluno_nao_ve_o_painel_da_avaliacao(api_como, banca):
    assert api_como(banca.tcc.autor.usuario).get(_url(banca)).status_code == 403


def test_secretaria_le_mas_nao_avalia(api_como, banca, criar_usuario):
    secretaria = criar_usuario(TipoUsuario.SECRETARIA)
    assert api_como(secretaria).get(_url(banca)).status_code == 200
    assert _avaliar(api_como, secretaria, banca).status_code == 403


def test_membro_ve_nota_mas_nao_o_parecer_dos_outros(api_como, banca, titulares):
    _avaliar(api_como, titulares[1], banca, parecer="Parecer reservado")
    painel = api_como(titulares[2]).get(_url(banca)).data

    outro = next(
        m for m in painel["membros"] if m["usuario_id"] == str(titulares[1].pk)
    )
    assert outro["nota"] == "8.50"
    assert outro["parecer"] is None


# ----------------------------------------------- substituicao e correcao
def test_professor_registra_substituicao_e_suplente_avalia(
    api_como, banca, titulares, suplente, professor_tcc
):
    titular = _participacao(banca, titulares[2])
    reserva = _participacao(banca, suplente)

    resposta = api_como(professor_tcc.usuario).post(
        _url(banca, "substituicao"),
        {"titular": str(titular.pk), "suplente": str(reserva.pk)},
        format="json",
    )
    assert resposta.status_code == 200, resposta.data
    titular.refresh_from_db()
    reserva.refresh_from_db()
    assert titular.presente is False
    assert reserva.substituiu_titular is True

    assert _avaliar(api_como, titulares[2], banca).status_code == 403
    for usuario in (titulares[0], titulares[1], suplente):
        resposta = _avaliar(api_como, usuario, banca, nota="9")
        assert resposta.status_code == 201, resposta.data
    assert resposta.data["nota_final"] == "9.00"


def test_so_professor_de_tcc_registra_substituicao(
    api_como, banca, titulares, suplente
):
    resposta = api_como(titulares[0]).post(
        _url(banca, "substituicao"),
        {
            "titular": str(_participacao(banca, titulares[2]).pk),
            "suplente": str(_participacao(banca, suplente).pk),
        },
        format="json",
    )
    assert resposta.status_code == 403


def test_titular_que_ja_avaliou_nao_e_substituido(
    api_como, banca, titulares, suplente, professor_tcc
):
    _avaliar(api_como, titulares[2], banca)
    resposta = api_como(professor_tcc.usuario).post(
        _url(banca, "substituicao"),
        {
            "titular": str(_participacao(banca, titulares[2]).pk),
            "suplente": str(_participacao(banca, suplente).pk),
        },
        format="json",
    )
    assert resposta.status_code == 400


def test_professor_corrige_nota_com_motivo_no_log(
    api_como, banca, titulares, professor_tcc
):
    _avaliar(api_como, titulares[1], banca, nota="8.00")
    participacao = _participacao(banca, titulares[1])

    resposta = api_como(professor_tcc.usuario).post(
        _url(banca, "correcao-nota"),
        {
            "participacao": str(participacao.pk),
            "nota": "8,50",
            "motivo": "Digitou 8,00 em vez de 8,50.",
        },
        format="json",
    )

    assert resposta.status_code == 200, resposta.data
    assert Avaliacao.objects.get().nota == Decimal("8.50")
    logs = LogAuditoria.objects.filter(entidade="AVALIACAO").order_by("data_hora")
    correcao = logs.get(campo="nota", valor_anterior="8.00")
    assert correcao.valor_novo == "8.50"
    assert correcao.responsavel == professor_tcc.usuario
    assert logs.filter(campo="motivo_correcao").exists()


def test_correcao_exige_motivo(api_como, banca, titulares, professor_tcc):
    _avaliar(api_como, titulares[1], banca)
    resposta = api_como(professor_tcc.usuario).post(
        _url(banca, "correcao-nota"),
        {
            "participacao": str(_participacao(banca, titulares[1]).pk),
            "nota": "9",
            "motivo": "",
        },
        format="json",
    )
    assert resposta.status_code == 400
    assert "motivo" in resposta.data


def test_membro_nao_corrige_a_propria_nota(api_como, banca, titulares):
    _avaliar(api_como, titulares[1], banca)
    resposta = api_como(titulares[1]).post(
        _url(banca, "correcao-nota"),
        {
            "participacao": str(_participacao(banca, titulares[1]).pk),
            "nota": "9",
            "motivo": "quero mais",
        },
        format="json",
    )
    assert resposta.status_code == 403


# ------------------------------------------------- membro externo (token)
@pytest.fixture
def token_externo(
    dados_banca,
    orientador,
    outros_docentes,
    membro_externo,
    django_capture_on_commit_callbacks,
):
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
    _mover_defesa(banca, horas_atras=3)
    return banca, bruto


def test_externo_avalia_pelo_token(api, token_externo, membro_externo):
    banca, bruto = token_externo
    url = f"/api/acesso-externo/{bruto}/avaliacao/"

    painel = api.get(url).data
    assert painel["voce"]["pode_avaliar"] is True

    resposta = api.post(
        url, {"nota": "9.25", "parecer": "Ótimo.", "presente": True}, format="json"
    )
    assert resposta.status_code == 201, resposta.data
    assert _participacao(banca, membro_externo.usuario).avaliacao.nota == Decimal(
        "9.25"
    )


def test_externo_com_token_vencido_nao_avalia(api, token_externo):
    banca, bruto = token_externo
    _mover_defesa(banca, horas_atras=49)
    banca.tokens.update(expira_em=timezone.now() - timedelta(hours=1))

    resposta = api.post(
        f"/api/acesso-externo/{bruto}/avaliacao/",
        {"nota": "9", "parecer": "Ok", "presente": True},
        format="json",
    )
    assert resposta.status_code == 403


def test_nota_final_aparece_no_detalhe_do_tcc(api_como, banca, titulares):
    for usuario in titulares:
        _avaliar(api_como, usuario, banca, nota="9")
    detalhe = api_como(titulares[0]).get(f"/api/tccs/{banca.tcc_id}/").data
    assert detalhe["banca"]["nota_final"] == "9.00"
    assert detalhe["status"] == StatusTCC.APRESENTADO
