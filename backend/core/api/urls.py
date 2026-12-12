from django.urls import path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenRefreshView

from core.api.arquivo import (
    ArquivoExternoView,
    ArquivoTccView,
    ComprovantePublicacaoView,
)
from core.api.auth import LoginView, LogoutView, MeView
from core.api.avaliacao import (
    AvaliacaoBancaView,
    AvaliacaoExternoView,
    CorrecaoNotaView,
    SubstituicaoView,
)
from core.api.publico import (
    ArquivoPublicoView,
    ConsultaPublicaView,
    FiltrosPublicosView,
    TccPublicoView,
)
from core.api.relatorios import ExportarRelatorioDefesasView, RelatorioDefesasView
from core.api.views import (
    AcessoExternoView,
    AcessoViewSet,
    AlunoViewSet,
    AreaConhecimentoViewSet,
    AuditoriaViewSet,
    BancaViewSet,
    ConviteViewSet,
    CursoViewSet,
    DashboardMetricasView,
    DocenteViewSet,
    MembroExternoView,
    OrientadorViewSet,
    ReuniaoViewSet,
    SolicitacaoOrientacaoViewSet,
    TCCViewSet,
    UsuarioViewSet,
)

router = DefaultRouter()
router.register("tccs", TCCViewSet, basename="tcc")
router.register("bancas", BancaViewSet, basename="banca")
router.register("docentes", DocenteViewSet, basename="docente")
router.register("alunos", AlunoViewSet, basename="aluno")
router.register("usuarios", UsuarioViewSet, basename="usuario")
router.register("cursos", CursoViewSet, basename="curso")
router.register("areas", AreaConhecimentoViewSet, basename="area")
# C7 (8.3): logs, so leitura e so administrador
router.register("auditoria", AuditoriaViewSet, basename="auditoria")
router.register("acessos", AcessoViewSet, basename="acesso")
# C3a (7.2): orientacao academica
router.register("orientadores", OrientadorViewSet, basename="orientador")
router.register(
    "solicitacoes-orientacao",
    SolicitacaoOrientacaoViewSet,
    basename="solicitacao-orientacao",
)
# C3b (7.3): reunioes de alinhamento
router.register("reunioes", ReuniaoViewSet, basename="reuniao")
# C6 (6.3): convites de banca e audiencia
router.register("convites", ConviteViewSet, basename="convite")

urlpatterns = [
    path("auth/login/", LoginView.as_view(), name="auth-login"),
    path("auth/refresh/", TokenRefreshView.as_view(), name="auth-refresh"),
    path("auth/logout/", LogoutView.as_view(), name="auth-logout"),
    path("auth/me/", MeView.as_view(), name="auth-me"),
    # C8: metricas e indicadores do dashboard
    path(
        "dashboard/metricas/",
        DashboardMetricasView.as_view(),
        name="dashboard-metricas",
    ),
    # D1 (8.5): relatorio de defesas por dia (RBN52)
    path(
        "relatorios/defesas/",
        RelatorioDefesasView.as_view(),
        name="relatorio-defesas",
    ),
    # D2 (8.4): exportacao do relatorio de defesas (.xlsx ou PDF)
    path(
        "relatorios/defesas/exportar/",
        ExportarRelatorioDefesasView.as_view(),
        name="relatorio-defesas-exportar",
    ),
    # D3b (9.2): consulta publica, sem login
    path("publico/tccs/", ConsultaPublicaView.as_view(), name="publico-tccs"),
    path("publico/tccs/<uuid:tcc_id>/", TccPublicoView.as_view(), name="publico-tcc"),
    path(
        "publico/tccs/<uuid:tcc_id>/arquivo/",
        ArquivoPublicoView.as_view(),
        name="publico-tcc-arquivo",
    ),
    path("publico/filtros/", FiltrosPublicosView.as_view(), name="publico-filtros"),
    # C16 (4.6): membro externo
    path("membros-externos/", MembroExternoView.as_view(), name="membro-externo"),
    path(
        "acesso-externo/<str:token>/",
        AcessoExternoView.as_view(),
        name="acesso-externo",
    ),
    # D12 (6.4): avaliacao da banca (RBN60, RD28)
    path(
        "bancas/<uuid:banca_id>/avaliacao/",
        AvaliacaoBancaView.as_view(),
        name="banca-avaliacao",
    ),
    path(
        "bancas/<uuid:banca_id>/substituicao/",
        SubstituicaoView.as_view(),
        name="banca-substituicao",
    ),
    path(
        "bancas/<uuid:banca_id>/correcao-nota/",
        CorrecaoNotaView.as_view(),
        name="banca-correcao-nota",
    ),
    path(
        "acesso-externo/<str:token>/avaliacao/",
        AvaliacaoExternoView.as_view(),
        name="acesso-externo-avaliacao",
    ),
    # D11 (5.4): arquivo do TCC em PDF (RBN59)
    path("tccs/<uuid:tcc_id>/arquivo/", ArquivoTccView.as_view(), name="tcc-arquivo"),
    path(
        "tccs/<uuid:tcc_id>/comprovante/",
        ComprovantePublicacaoView.as_view(),
        name="tcc-comprovante",
    ),
    path(
        "acesso-externo/<str:token>/arquivo/",
        ArquivoExternoView.as_view(),
        name="acesso-externo-arquivo",
    ),
    *router.urls,
]
