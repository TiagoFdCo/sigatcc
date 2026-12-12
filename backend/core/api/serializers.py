from rest_framework import serializers

from core.models import (
    TCC,
    Aluno,
    AreaConhecimento,
    Banca,
    Convite,
    Curso,
    Departamento,
    Docente,
    HistoricoStatus,
    LogAcesso,
    LogAuditoria,
    MotivoNaoApresentacao,
    ParticipacaoBanca,
    Publicacao,
    ReuniaoAlinhamento,
    SolicitacaoOrientacao,
    StatusTCC,
    TipoLocal,
    TipoUsuario,
    Usuario,
)
from core.services import avaliacao as servico_avaliacao
from core.services import convites as servico_convites
from core.services import escopo
from core.services.pessoas import TIPOS_GERAIS
from core.services.solicitacao import RESPOSTAS
from core.validators import cpf_valido, mascarar_cpf, so_digitos


# ------------------------------------------------------------------ TCC
class TCCSerializer(serializers.ModelSerializer):
    # B9b: nomes prontos para as telas (as FKs continuam vindo como id)
    autor_nome = serializers.CharField(
        source="autor.usuario.nome_completo", read_only=True
    )
    autor_matricula = serializers.CharField(source="autor.matricula", read_only=True)
    orientador_nome = serializers.CharField(
        source="orientador.usuario.nome_completo", read_only=True
    )
    coorientador_nome = serializers.CharField(
        source="coorientador.usuario.nome_completo", read_only=True, allow_null=True
    )
    curso_nome = serializers.CharField(source="curso.nome", read_only=True)
    area_nome = serializers.CharField(source="area_conhecimento.nome", read_only=True)
    # C17: a tela so mostra editar, mudar situacao e banca para quem pode
    pode_editar = serializers.SerializerMethodField()
    tem_arquivo = serializers.SerializerMethodField()

    class Meta:
        model = TCC
        fields = [
            "id",
            "titulo",
            "subtitulo",
            "curso",
            "curso_nome",
            "area_conhecimento",
            "area_nome",
            "modalidade",
            "visibilidade",
            "link_externo",
            "status",
            "motivo_nao_apresentacao",
            "motivo_outro",
            "ativo",
            "motivo_inativacao",
            "data_cadastro",
            "autor",
            "autor_nome",
            "autor_matricula",
            "orientador",
            "orientador_nome",
            "coorientador",
            "coorientador_nome",
            "pode_editar",
            "tem_arquivo",
        ]
        # status so muda pela rota /situacao/ (B7b); curso vem do aluno
        read_only_fields = [
            "id",
            "curso",
            "status",
            "motivo_nao_apresentacao",
            "motivo_outro",
            "ativo",
            "motivo_inativacao",
            "data_cadastro",
        ]

    def get_tem_arquivo(self, obj):
        """D11 (5.4): o PDF do TCC ja foi enviado."""
        return bool(obj.arquivo_tcc_path)

    def get_pode_editar(self, obj):
        request = self.context.get("request")
        usuario = getattr(request, "user", None)
        if not (usuario and usuario.is_authenticated):
            return False
        return escopo.pode_editar_tcc(usuario, obj)


class HistoricoStatusSerializer(serializers.ModelSerializer):
    # DER v2: quem mudou o status
    alterado_por_nome = serializers.CharField(
        source="alterado_por.nome_completo", read_only=True
    )

    class Meta:
        model = HistoricoStatus
        fields = [
            "status",
            "data_alteracao",
            "alterado_por",
            "alterado_por_nome",
            "justificativa",
        ]


class PublicacaoSerializer(serializers.ModelSerializer):
    """C1: dados da publicacao que aprovou o TCC. O caminho do arquivo nao sai
    pela API (A8): quem quer o comprovante usa GET /tccs/{id}/comprovante/."""

    tem_comprovante = serializers.SerializerMethodField()

    class Meta:
        model = Publicacao
        fields = [
            "periodico",
            "issn_doi",
            "data_publicacao",
            "tem_comprovante",
            "link_artigo",
        ]

    def get_tem_comprovante(self, obj) -> bool:
        return bool(obj.comprovante_arquivo_path)


class TCCDetalheSerializer(TCCSerializer):
    """Detalhe do TCC: historico de situacao (do mais novo ao mais antigo), banca e publicacao."""

    historico = HistoricoStatusSerializer(
        source="historico_status", many=True, read_only=True
    )
    banca = serializers.SerializerMethodField()
    publicacao = serializers.SerializerMethodField()

    class Meta(TCCSerializer.Meta):
        fields = [*TCCSerializer.Meta.fields, "historico", "banca", "publicacao"]

    def get_banca(self, obj):
        banca = getattr(obj, "banca", None)
        if not banca:
            return None
        # D12 (6.4): a nota final aparece no TCC quando as 3 avaliacoes chegam
        nota_final = servico_avaliacao.calcular_nota_final(
            servico_avaliacao._participacoes(banca)
        )
        return {
            **BancaSerializer(banca).data,
            "nota_final": None if nota_final is None else f"{nota_final:.2f}",
        }

    def get_publicacao(self, obj):
        publicacao = getattr(obj, "publicacao", None)
        return PublicacaoSerializer(publicacao).data if publicacao else None


class MudarSituacaoSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=StatusTCC.choices)
    motivo_nao_apresentacao = serializers.ChoiceField(
        choices=MotivoNaoApresentacao.choices, required=False, allow_null=True
    )
    motivo_outro = serializers.CharField(
        required=False, allow_blank=True, allow_null=True
    )
    justificativa = serializers.CharField(
        required=False, allow_blank=True, allow_null=True
    )


class TrocarAutorSerializer(serializers.Serializer):
    """Entrada de POST /api/tccs/{id}/autor/ (RBN07)."""

    autor = serializers.PrimaryKeyRelatedField(queryset=Aluno.objects.all())
    justificativa = serializers.CharField(allow_blank=True)


class InativarTCCSerializer(serializers.Serializer):
    """Entrada de POST /api/tccs/{id}/inativar/ (RBN08, RD13)."""

    motivo = serializers.CharField(allow_blank=True)


class RegistrarPublicacaoSerializer(serializers.Serializer):
    """Entrada de POST /api/tccs/{id}/publicacao/ (C1)."""

    periodico = serializers.CharField(max_length=300)
    issn_doi = serializers.CharField(max_length=100)
    data_publicacao = serializers.DateField()
    # D15 + A8: comprovante (PDF enviado) OU link; o servico exige um dos dois.
    comprovante = serializers.FileField(required=False, allow_null=True)
    link_artigo = serializers.URLField(
        required=False, allow_null=True, allow_blank=True
    )


# ---------------------------------------------------------------- Banca
class CadastrarBancaSerializer(serializers.Serializer):
    tcc = serializers.PrimaryKeyRelatedField(queryset=TCC.objects.all())
    titulares = serializers.PrimaryKeyRelatedField(
        queryset=Usuario.objects.all(), many=True
    )
    suplentes = serializers.PrimaryKeyRelatedField(
        queryset=Usuario.objects.all(), many=True, required=False
    )
    data_hora_inicio = serializers.DateTimeField()
    tipo_local = serializers.ChoiceField(choices=TipoLocal.choices)
    # D17: bloco e sala (presencial) ou link (remota); o servico confere qual
    bloco = serializers.CharField(
        max_length=60, required=False, allow_blank=True, allow_null=True
    )
    sala = serializers.CharField(
        max_length=60, required=False, allow_blank=True, allow_null=True
    )
    link_remoto = serializers.CharField(
        max_length=300, required=False, allow_blank=True, allow_null=True
    )


class ParticipacaoSerializer(serializers.ModelSerializer):
    # B9c: nome e perfil de quem compoe a banca, para a tela
    usuario_nome = serializers.CharField(source="usuario.nome_completo", read_only=True)
    tipo_usuario = serializers.CharField(source="usuario.tipo_usuario", read_only=True)

    class Meta:
        model = ParticipacaoBanca
        fields = ["usuario", "usuario_nome", "tipo_usuario", "tipo_membro", "presente"]


class ConviteSerializer(serializers.ModelSerializer):
    # C6: a tela da banca mostra quem foi convidado e reenvia pelo id
    usuario_nome = serializers.CharField(source="usuario.nome_completo", read_only=True)
    tipo_usuario = serializers.CharField(source="usuario.tipo_usuario", read_only=True)

    class Meta:
        model = Convite
        fields = [
            "id",
            "usuario",
            "usuario_nome",
            "tipo_usuario",
            "tipo",
            "status",
            "enviado_em",
            "respondido_em",
        ]


class BancaSerializer(serializers.ModelSerializer):
    participacoes = ParticipacaoSerializer(many=True, read_only=True)
    convites = ConviteSerializer(many=True, read_only=True)
    tcc_titulo = serializers.CharField(source="tcc.titulo", read_only=True)
    # D5: termino calculado (inicio + 2 h), nunca guardado
    data_hora_fim = serializers.DateTimeField(read_only=True)

    class Meta:
        model = Banca
        fields = [
            "id",
            "tcc",
            "tcc_titulo",
            "data_hora_inicio",
            "data_hora_fim",
            "tipo_local",
            "bloco",
            "sala",
            "link_remoto",
            "participacoes",
            "convites",
        ]


# -------------------------------------------------------------- Docentes
class DocenteSerializer(serializers.ModelSerializer):
    """Saida: CPF sempre mascarado (RNF12) e as contagens de RBN15 e RBN16."""

    id = serializers.UUIDField(source="pk", read_only=True)
    nome_completo = serializers.CharField(source="usuario.nome_completo")
    email = serializers.EmailField(source="usuario.email")
    ativo = serializers.BooleanField(source="usuario.ativo")
    cpf = serializers.SerializerMethodField()
    qtd_orientacoes = serializers.IntegerField(read_only=True)
    qtd_bancas = serializers.IntegerField(read_only=True)

    class Meta:
        model = Docente
        fields = [
            "id",
            "nome_completo",
            "email",
            "matricula_institucional",
            "cpf",
            "departamento",
            "professor_tcc",
            "aceita_orientacoes",
            "areas_interesse",
            "ativo",
            "qtd_orientacoes",
            "qtd_bancas",
        ]

    def get_cpf(self, obj):
        return mascarar_cpf(obj.cpf)


class CpfField(serializers.CharField):
    """Aceita com ou sem mascara; guarda so os 11 digitos e confere os verificadores."""

    def to_internal_value(self, data):
        cpf = so_digitos(super().to_internal_value(data))
        if not cpf_valido(cpf):
            raise serializers.ValidationError("CPF inválido.")
        return cpf


class DocenteEntradaSerializer(serializers.Serializer):
    nome_completo = serializers.CharField(max_length=200)
    email = serializers.EmailField()
    matricula_institucional = serializers.CharField(max_length=30)
    cpf = CpfField(max_length=14)
    departamento = serializers.ChoiceField(choices=Departamento.choices)
    professor_tcc = serializers.BooleanField(required=False)
    aceita_orientacoes = serializers.BooleanField(required=False)
    areas_interesse = serializers.PrimaryKeyRelatedField(
        queryset=AreaConhecimento.objects.all(), many=True, required=False
    )
    senha_inicial = serializers.CharField(
        required=False, write_only=True, trim_whitespace=False
    )


# ------------------------------------------------------- Alunos (B14)
class AreaConhecimentoSerializer(serializers.ModelSerializer):
    class Meta:
        model = AreaConhecimento
        fields = ["id", "nome"]


class AlunoSerializer(serializers.ModelSerializer):
    id = serializers.UUIDField(source="pk", read_only=True)
    nome_completo = serializers.CharField(source="usuario.nome_completo")
    email = serializers.EmailField(source="usuario.email")
    ativo = serializers.BooleanField(source="usuario.ativo")
    curso_nome = serializers.CharField(source="curso.nome", read_only=True)
    cpf = serializers.SerializerMethodField()
    tem_senha = serializers.SerializerMethodField()

    class Meta:
        model = Aluno
        fields = [
            "id",
            "nome_completo",
            "email",
            "matricula",
            "cpf",
            "curso",
            "curso_nome",
            "cadastro_confirmado",
            "tem_senha",
            "ativo",
        ]

    def get_cpf(self, obj):
        return mascarar_cpf(obj.cpf)

    def get_tem_senha(self, obj):
        """So diz se ha senha; o hash nunca sai da API."""
        return obj.usuario.has_usable_password()


class AlunoEntradaSerializer(serializers.Serializer):
    nome_completo = serializers.CharField(max_length=200)
    email = serializers.EmailField()
    matricula = serializers.CharField(max_length=30)
    cpf = CpfField(max_length=14)
    curso = serializers.PrimaryKeyRelatedField(queryset=Curso.objects.all())
    senha_inicial = serializers.CharField(
        required=False, write_only=True, trim_whitespace=False
    )


class SenhaAlunoSerializer(serializers.Serializer):
    """C2a: senha que o administrador define para o aluno entrar."""

    senha = serializers.CharField(
        max_length=128, write_only=True, trim_whitespace=False
    )


class RecusarCadastroSerializer(serializers.Serializer):
    motivo = serializers.CharField(max_length=500)


class PerfilAlunoSerializer(serializers.ModelSerializer):
    """C2a: o que o aluno ve em "Meu perfil" (so os proprios dados)."""

    id = serializers.UUIDField(source="pk", read_only=True)
    nome_completo = serializers.CharField(
        source="usuario.nome_completo", read_only=True
    )
    email = serializers.EmailField(source="usuario.email", read_only=True)
    curso_nome = serializers.CharField(source="curso.nome", read_only=True)
    cpf = serializers.SerializerMethodField()
    areas_interesse = AreaConhecimentoSerializer(many=True, read_only=True)
    meu_tcc = serializers.SerializerMethodField()

    class Meta:
        model = Aluno
        fields = [
            "id",
            "nome_completo",
            "email",
            "matricula",
            "cpf",
            "curso",
            "curso_nome",
            "cadastro_confirmado",
            "areas_interesse",
            "meu_tcc",
        ]

    def get_cpf(self, obj):
        return mascarar_cpf(obj.cpf)

    def get_meu_tcc(self, obj):
        tcc = (
            TCC.objects.filter(autor=obj, ativo=True)
            .select_related(
                "curso",
                "area_conhecimento",
                "autor__usuario",
                "orientador__usuario",
                "coorientador__usuario",
            )
            .order_by("-data_cadastro")
            .first()
        )
        return TCCSerializer(tcc).data if tcc else None


class PerfilAlunoEntradaSerializer(serializers.Serializer):
    areas_interesse = serializers.PrimaryKeyRelatedField(
        queryset=AreaConhecimento.objects.all(), many=True
    )


# ------------------------------- C2b (4.3): perfil de interesse do docente
class PerfilDocenteSerializer(serializers.ModelSerializer):
    """O que o docente ve em "Meu perfil": as areas aparecem na busca de
    orientador (PF63). Sem CPF (RNF12)."""

    id = serializers.UUIDField(source="pk", read_only=True)
    nome_completo = serializers.CharField(
        source="usuario.nome_completo", read_only=True
    )
    email = serializers.EmailField(source="usuario.email", read_only=True)
    areas_interesse = AreaConhecimentoSerializer(many=True, read_only=True)

    class Meta:
        model = Docente
        fields = [
            "id",
            "nome_completo",
            "email",
            "departamento",
            "professor_tcc",
            "aceita_orientacoes",
            "areas_interesse",
        ]


class PerfilDocenteEntradaSerializer(serializers.Serializer):
    areas_interesse = serializers.PrimaryKeyRelatedField(
        queryset=AreaConhecimento.objects.all(), many=True, required=False
    )
    aceita_orientacoes = serializers.BooleanField(required=False)


# --------------------------- Secretaria, administrador e membro externo (B14)
class UsuarioSerializer(serializers.ModelSerializer):
    instituicao_origem = serializers.SerializerMethodField()

    class Meta:
        model = Usuario
        fields = [
            "id",
            "nome_completo",
            "email",
            "tipo_usuario",
            "ativo",
            "instituicao_origem",
        ]

    def get_instituicao_origem(self, obj):
        externo = getattr(obj, "membro_externo", None)
        return externo.instituicao_origem if externo else None


class UsuarioEntradaSerializer(serializers.Serializer):
    nome_completo = serializers.CharField(max_length=200)
    email = serializers.EmailField()
    tipo_usuario = serializers.ChoiceField(choices=[(t, t) for t in TIPOS_GERAIS])
    instituicao_origem = serializers.CharField(max_length=200, required=False)
    senha_inicial = serializers.CharField(
        required=False, write_only=True, trim_whitespace=False
    )


# ------------------------------------------------------ Catalogos (B14)
class CursoSerializer(serializers.ModelSerializer):
    rotulo = serializers.CharField(source="get_nome_display", read_only=True)

    class Meta:
        model = Curso
        fields = ["id", "nome", "rotulo"]


# ------------------------------------------- C3a: orientacao academica (7.2)
class OrientadorSerializer(serializers.ModelSerializer):
    """PF63: busca de orientador pelo aluno. Sem CPF nem matricula (RNF12)."""

    id = serializers.UUIDField(source="pk", read_only=True)
    nome_completo = serializers.CharField(source="usuario.nome_completo")
    email = serializers.EmailField(source="usuario.email")
    areas_interesse = AreaConhecimentoSerializer(many=True, read_only=True)
    qtd_orientacoes = serializers.IntegerField(read_only=True)

    class Meta:
        model = Docente
        fields = [
            "id",
            "nome_completo",
            "email",
            "departamento",
            "aceita_orientacoes",
            "areas_interesse",
            "qtd_orientacoes",
        ]


class ReuniaoSerializer(serializers.ModelSerializer):
    """C3b (PF45): reuniao de alinhamento, com quem participa."""

    aluno_nome = serializers.CharField(
        source="solicitacao.aluno.usuario.nome_completo", read_only=True
    )
    docente_nome = serializers.CharField(
        source="solicitacao.docente.usuario.nome_completo", read_only=True
    )

    class Meta:
        model = ReuniaoAlinhamento
        fields = [
            "id",
            "solicitacao",
            "aluno_nome",
            "docente_nome",
            "data_hora",
            "tipo_local",
            "local",
        ]


class AgendarReuniaoSerializer(serializers.Serializer):
    data_hora = serializers.DateTimeField()
    tipo_local = serializers.ChoiceField(choices=TipoLocal.choices)
    local = serializers.CharField(max_length=300)


class SolicitacaoOrientacaoSerializer(serializers.ModelSerializer):
    aluno_nome = serializers.CharField(
        source="aluno.usuario.nome_completo", read_only=True
    )
    aluno_email = serializers.EmailField(source="aluno.usuario.email", read_only=True)
    aluno_curso = serializers.CharField(source="aluno.curso.nome", read_only=True)
    docente_nome = serializers.CharField(
        source="docente.usuario.nome_completo", read_only=True
    )
    # C3b: a reuniao agendada depois do aceite (ou null)
    reuniao = serializers.SerializerMethodField()

    class Meta:
        model = SolicitacaoOrientacao
        fields = [
            "id",
            "aluno",
            "aluno_nome",
            "aluno_email",
            "aluno_curso",
            "docente",
            "docente_nome",
            "mensagem",
            "status",
            "motivo_recusa",
            "enviada_em",
            "respondida_em",
            "reuniao",
        ]

    def get_reuniao(self, obj):
        reuniao = getattr(obj, "reuniao", None)
        if reuniao is None:
            return None
        return {
            "id": str(reuniao.id),
            "data_hora": serializers.DateTimeField().to_representation(
                reuniao.data_hora
            ),
            "tipo_local": reuniao.tipo_local,
            "local": reuniao.local,
        }


class EnviarSolicitacaoSerializer(serializers.Serializer):
    docente = serializers.PrimaryKeyRelatedField(
        queryset=Docente.objects.select_related("usuario")
    )
    mensagem = serializers.CharField(
        max_length=2000, required=False, allow_blank=True, allow_null=True
    )


class ResponderSolicitacaoSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=sorted(RESPOSTAS))
    motivo_recusa = serializers.CharField(
        max_length=2000, required=False, allow_blank=True, allow_null=True
    )


# ---------------------------------------- C6: convites de banca e audiencia
class BancaResumoSerializer(serializers.ModelSerializer):
    data_hora_fim = serializers.DateTimeField(read_only=True)

    class Meta:
        model = Banca
        fields = [
            "id",
            "data_hora_inicio",
            "data_hora_fim",
            "tipo_local",
            "bloco",
            "sala",
            "link_remoto",
        ]


class ConviteRecebidoSerializer(serializers.ModelSerializer):
    """PF62: convite visto por quem o recebeu (tela e link do e-mail)."""

    convidado_nome = serializers.CharField(
        source="usuario.nome_completo", read_only=True
    )
    papel = serializers.SerializerMethodField()
    # C16: a pagina publica avisa o externo que o link de acesso vem por e-mail
    convidado_externo = serializers.SerializerMethodField()
    tcc = serializers.UUIDField(source="banca.tcc_id", read_only=True)
    tcc_titulo = serializers.CharField(source="banca.tcc.titulo", read_only=True)
    autor_nome = serializers.CharField(
        source="banca.tcc.autor.usuario.nome_completo", read_only=True
    )
    orientador_nome = serializers.CharField(
        source="banca.tcc.orientador.usuario.nome_completo", read_only=True
    )
    banca = BancaResumoSerializer(read_only=True)

    class Meta:
        model = Convite
        fields = [
            "id",
            "tipo",
            "status",
            "enviado_em",
            "respondido_em",
            "convidado_nome",
            "convidado_externo",
            "papel",
            "tcc",
            "tcc_titulo",
            "autor_nome",
            "orientador_nome",
            "banca",
        ]

    def get_papel(self, obj):
        return servico_convites.papel_na_banca(obj)

    def get_convidado_externo(self, obj):
        return obj.usuario.tipo_usuario == TipoUsuario.MEMBRO_EXTERNO


class ResponderConviteSerializer(serializers.Serializer):
    resposta = serializers.ChoiceField(choices=sorted(servico_convites.RESPOSTAS))


class ResponderPorLinkSerializer(ResponderConviteSerializer):
    c = serializers.CharField(max_length=500)


class ConvidarAudienciaSerializer(serializers.Serializer):
    usuarios = serializers.PrimaryKeyRelatedField(
        many=True, queryset=Usuario.objects.all()
    )


# ------------------------------------ C16: acesso temporario do externo (4.6)
class MembroExternoEntradaSerializer(serializers.Serializer):
    """PF60: cadastro do membro externo pelo Professor de TCC (sem senha)."""

    nome_completo = serializers.CharField(max_length=200)
    email = serializers.EmailField()
    instituicao_origem = serializers.CharField(max_length=200)


class AcessoExternoSerializer(serializers.Serializer):
    """PF19: o que o externo ve pelo token (leitura do TCC e da banca)."""

    def to_representation(self, token):
        banca = token.banca
        tcc = banca.tcc
        return {
            "membro_nome": token.membro_externo.usuario.nome_completo,
            "expira_em": serializers.DateTimeField().to_representation(token.expira_em),
            "tcc": {
                "titulo": tcc.titulo,
                "subtitulo": tcc.subtitulo,
                "autor_nome": tcc.autor.usuario.nome_completo,
                "orientador_nome": tcc.orientador.usuario.nome_completo,
                "coorientador_nome": (
                    tcc.coorientador.usuario.nome_completo if tcc.coorientador else None
                ),
                "curso_nome": tcc.curso.nome,
                "area_nome": tcc.area_conhecimento.nome,
                "modalidade": tcc.modalidade,
                "link_externo": tcc.link_externo,
                "arquivo_tcc_path": tcc.arquivo_tcc_path,
            },
            "banca": {
                **BancaResumoSerializer(banca).data,
                "membros": [
                    {
                        "nome": p.usuario.nome_completo,
                        "tipo_membro": p.tipo_membro,
                        "membro_externo": p.usuario.tipo_usuario
                        == TipoUsuario.MEMBRO_EXTERNO,
                    }
                    for p in banca.participacoes.select_related("usuario")
                ],
            },
        }


# ------------------------------------------------- C7: consulta dos logs (8.3)
class LogAuditoriaSerializer(serializers.ModelSerializer):
    responsavel_nome = serializers.CharField(
        source="responsavel.nome_completo", read_only=True
    )

    class Meta:
        model = LogAuditoria
        fields = [
            "id",
            "data_hora",
            "responsavel",
            "responsavel_nome",
            "entidade",
            "registro_id",
            "campo",
            "valor_anterior",
            "valor_novo",
        ]


class LogAcessoSerializer(serializers.ModelSerializer):
    usuario_nome = serializers.CharField(source="usuario.nome_completo", read_only=True)

    class Meta:
        model = LogAcesso
        fields = ["id", "data_hora", "usuario", "usuario_nome", "ip"]
