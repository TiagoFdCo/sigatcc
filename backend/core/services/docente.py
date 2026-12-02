"""B6 (cadastro de docentes, RBN14 e RBN57): so o administrador escreve."""

from django.db import transaction
from rest_framework.exceptions import ValidationError
from rest_framework.generics import get_object_or_404

from core.models import Docente, TipoUsuario
from core.services import contas
from core.services.auditoria import registrar

CAMPOS_CONTA = ("nome_completo", "email")
CAMPOS_DOCENTE = (
    "matricula_institucional",
    "cpf",
    "departamento",
    "professor_tcc",
    "aceita_orientacoes",
)


def _checar_matricula_livre(matricula, exceto=None):
    existe = (
        Docente.objects.filter(matricula_institucional=matricula)
        .exclude(pk=exceto)
        .exists()
    )
    if existe:
        raise ValidationError(
            {"matricula_institucional": "Já existe um docente com esta matrícula."}
        )


@transaction.atomic
def cadastrar_docente(*, dados, usuario):
    """Cria USUARIO (tipo DOCENTE) e DOCENTE juntos, com a senha inicial."""
    senha = dados.get("senha_inicial")
    if not senha:
        raise ValidationError({"senha_inicial": "Informe a senha inicial."})
    _checar_matricula_livre(dados["matricula_institucional"])
    contas.checar_cpf_livre(dados["cpf"])

    conta = contas.criar_conta(
        email=dados["email"],
        nome_completo=dados["nome_completo"],
        tipo_usuario=TipoUsuario.DOCENTE,
        senha=senha,
    )
    docente = Docente.objects.create(
        usuario=conta,
        matricula_institucional=dados["matricula_institucional"],
        cpf=dados["cpf"],
        departamento=dados["departamento"],
        professor_tcc=dados.get("professor_tcc", False),
        aceita_orientacoes=dados.get("aceita_orientacoes", True),
    )
    docente.areas_interesse.set(dados.get("areas_interesse", []))
    registrar(usuario, "DOCENTE", conta.pk, "cadastro", None, conta.email)
    return docente


@transaction.atomic
def atualizar_docente(*, docente_id, dados, usuario):
    docente = get_object_or_404(
        Docente.objects.select_for_update().select_related("usuario"), pk=docente_id
    )
    conta = docente.usuario
    if "email" in dados:
        contas.checar_email_livre(dados["email"], exceto=conta.pk)
    if "matricula_institucional" in dados:
        _checar_matricula_livre(dados["matricula_institucional"], exceto=docente.pk)
    if "cpf" in dados:
        contas.checar_cpf_livre(dados["cpf"], exceto=docente.pk)

    contas.atualizar_campos(
        conta,
        dados,
        CAMPOS_CONTA,
        usuario=usuario,
        entidade="DOCENTE",
        registro_id=conta.pk,
    )
    contas.atualizar_campos(
        docente,
        dados,
        CAMPOS_DOCENTE,
        usuario=usuario,
        entidade="DOCENTE",
        registro_id=conta.pk,
    )
    if "areas_interesse" in dados:
        antes = {str(a.pk) for a in docente.areas_interesse.all()}
        depois = {str(a.pk) for a in dados["areas_interesse"]}
        if antes != depois:
            docente.areas_interesse.set(dados["areas_interesse"])
            registrar(
                usuario,
                "DOCENTE",
                conta.pk,
                "areas_interesse",
                ",".join(sorted(antes)),
                ",".join(sorted(depois)),
            )
    return docente


@transaction.atomic
def atualizar_meu_perfil(*, docente, dados, usuario):
    """C2b (4.3, RBN45, RD03): o proprio docente mantem as areas de interesse
    (pelo menos uma da lista) e diz se aceita novas orientacoes. Um log por
    campo alterado; se nada mudou, nada e gravado."""
    docente = Docente.objects.select_for_update().get(pk=docente.pk)
    if "areas_interesse" in dados:
        novas = {area.pk: area for area in dados["areas_interesse"]}
        if not novas:
            raise ValidationError(
                {"areas_interesse": "Escolha ao menos uma área de interesse."}
            )
        antes = sorted(
            str(pk) for pk in docente.areas_interesse.values_list("pk", flat=True)
        )
        depois = sorted(str(pk) for pk in novas)
        if antes != depois:
            docente.areas_interesse.set(novas.values())
            registrar(
                usuario,
                "DOCENTE",
                docente.pk,
                "areas_interesse",
                ",".join(antes) or None,
                ",".join(depois),
            )
    if "aceita_orientacoes" in dados:
        contas.atualizar_campos(
            docente,
            dados,
            ("aceita_orientacoes",),
            usuario=usuario,
            entidade="DOCENTE",
            registro_id=docente.pk,
        )
    return docente
