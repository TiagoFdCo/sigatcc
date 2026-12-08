"""D5 (10.5, RNF04): base de carga para o teste com k6.

Uso: python manage.py popular_carga [--tccs 2000] [--senha "Carga#2026"]

Cria (em lote, em segundos) um usuario de carga (docente Professor de TCC,
carga.k6@sigatcc.test), alunos ficticios e N TCCs: 60% defendidos (banca
no passado, alguns publicos), 25% com banca agendada e 15% em
desenvolvimento. Os registros levam o marcador "[carga]" no titulo e o
dominio @carga.sigatcc.test, e --limpar apaga tudo de novo.

So em homologacao ou numa copia. Recusa rodar com DJANGO_DEBUG=False sem
--sim-estou-em-homologacao.
"""

import random
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import make_password
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from core.models import (
    TCC,
    Aluno,
    AreaConhecimento,
    Banca,
    Curso,
    Docente,
    StatusTCC,
    TipoUsuario,
    Usuario,
    Visibilidade,
)

MARCADOR = "[carga]"
DOMINIO = "carga.sigatcc.test"
EMAIL_CARGA = "carga.k6@sigatcc.test"
AREAS = ["Engenharia de Software", "Inteligência Artificial", "Internet das Coisas"]


class Command(BaseCommand):
    help = "Gera a base de carga do RNF04 (2.000 TCCs por padrao)."

    def add_arguments(self, parser):
        parser.add_argument("--tccs", type=int, default=2000)
        parser.add_argument("--senha", default="Carga#2026")
        parser.add_argument("--limpar", action="store_true", help="Apaga a base de carga")
        parser.add_argument("--sim-estou-em-homologacao", action="store_true")

    def handle(self, *args, **opcoes):
        if not settings.DEBUG and not opcoes["sim_estou_em_homologacao"]:
            raise CommandError(
                "DJANGO_DEBUG=False: rode só em homologação, com --sim-estou-em-homologacao."
            )
        if opcoes["limpar"]:
            self._limpar()
            return
        self._popular(opcoes["tccs"], opcoes["senha"])

    @transaction.atomic
    def _limpar(self):
        tccs = TCC.objects.filter(titulo__startswith=MARCADOR)
        Banca.objects.filter(tcc__in=tccs).delete()
        apagados = tccs.count()
        tccs.delete()
        Usuario.objects.filter(email__endswith=f"@{DOMINIO}").delete()
        Usuario.objects.filter(email=EMAIL_CARGA).delete()
        self.stdout.write(self.style.SUCCESS(f"Base de carga apagada ({apagados} TCCs)."))

    @transaction.atomic
    def _popular(self, quantidade, senha):
        aleatorio = random.Random(2026)
        agora = timezone.now()
        hash_senha = make_password(senha)
        cursos = list(Curso.objects.all())
        areas = [AreaConhecimento.objects.get_or_create(nome=n)[0] for n in AREAS]

        usuario_carga, criado = Usuario.objects.get_or_create(
            email=EMAIL_CARGA,
            defaults={
                "nome_completo": "Usuário de carga (k6)",
                "tipo_usuario": TipoUsuario.DOCENTE,
                "password": hash_senha,
            },
        )
        if not criado:
            usuario_carga.password = hash_senha
            usuario_carga.save(update_fields=["password"])
        orientador, _ = Docente.objects.get_or_create(
            usuario=usuario_carga,
            defaults={
                "matricula_institucional": "K6-0001",
                "cpf": "00000000191",
                "departamento": "ECP",
                "professor_tcc": True,
            },
        )

        inicio = Usuario.objects.filter(email__endswith=f"@{DOMINIO}").count()
        usuarios = [
            Usuario(
                email=f"aluno{inicio + i}@{DOMINIO}",
                nome_completo=f"Aluno de Carga {inicio + i}",
                tipo_usuario=TipoUsuario.ALUNO,
                password=hash_senha,
            )
            for i in range(quantidade)
        ]
        Usuario.objects.bulk_create(usuarios, batch_size=500)
        alunos = [
            Aluno(
                usuario=u,
                matricula=f"K{inicio + i:08d}",
                cpf=f"9{inicio + i:010d}",
                curso=cursos[i % len(cursos)],
                cadastro_confirmado=True,
            )
            for i, u in enumerate(usuarios)
        ]
        Aluno.objects.bulk_create(alunos, batch_size=500)

        tccs, bancas = [], []
        for i, aluno in enumerate(alunos):
            sorteio = aleatorio.random()
            if sorteio < 0.60:
                status = StatusTCC.APRESENTADO
                quando = agora - timedelta(days=aleatorio.randint(1, 720), hours=aleatorio.randint(0, 9))
            elif sorteio < 0.85:
                status = StatusTCC.EM_DESENVOLVIMENTO
                quando = agora + timedelta(days=aleatorio.randint(1, 120), hours=aleatorio.randint(0, 9))
            else:
                status, quando = StatusTCC.EM_DESENVOLVIMENTO, None
            publico = status == StatusTCC.APRESENTADO and aleatorio.random() < 0.5
            tcc = TCC(
                titulo=f"{MARCADOR} Trabalho de conclusão {inicio + i}",
                curso=aluno.curso,
                area_conhecimento=areas[i % len(areas)],
                modalidade="DEFESA_EM_BANCA",
                status=status,
                visibilidade=Visibilidade.PUBLICO_METADADOS if publico else Visibilidade.RESTRITO,
                link_externo=f"https://repo.example.org/tcc/{inicio + i}" if publico else None,
                autor=aluno,
                orientador=orientador,
            )
            tccs.append(tcc)
            if quando:
                bancas.append(
                    Banca(
                        tcc=tcc,
                        data_hora_inicio=quando.replace(minute=0, second=0, microsecond=0),
                        tipo_local="REMOTO",
                        link_remoto="https://meet.example.org/defesa",
                    )
                )
        TCC.objects.bulk_create(tccs, batch_size=500)
        Banca.objects.bulk_create(bancas, batch_size=500)

        self.stdout.write(
            self.style.SUCCESS(
                f"{len(tccs)} TCCs e {len(bancas)} bancas de carga criados. "
                f"Login do k6: {EMAIL_CARGA} / (a senha informada)."
            )
        )
