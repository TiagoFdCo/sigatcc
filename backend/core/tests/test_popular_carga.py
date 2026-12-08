"""D5 (10.5): o comando que gera a base de carga do RNF04."""

import pytest
from django.core.management import CommandError, call_command

from core.models import TCC, Banca, Usuario

pytestmark = pytest.mark.django_db


def test_gera_e_apaga_a_base_de_carga(settings):
    settings.DEBUG = True
    call_command("popular_carga", tccs=30)

    assert TCC.objects.filter(titulo__startswith="[carga]").count() == 30
    assert Banca.objects.filter(tcc__titulo__startswith="[carga]").exists()
    assert Usuario.objects.filter(email="carga.k6@sigatcc.test").exists()

    call_command("popular_carga", tccs=10)  # roda de novo sem colidir
    assert TCC.objects.filter(titulo__startswith="[carga]").count() == 40

    call_command("popular_carga", limpar=True)
    assert not TCC.objects.filter(titulo__startswith="[carga]").exists()
    assert not Usuario.objects.filter(email__endswith="@carga.sigatcc.test").exists()


def test_recusa_sem_debug_sem_confirmacao(settings):
    settings.DEBUG = False
    with pytest.raises(CommandError):
        call_command("popular_carga", tccs=1)
