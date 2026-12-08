"""D2 (8.4): geracao dos arquivos do relatorio de defesas (.xlsx e PDF).

Funcoes puras: recebem o dicionario que `relatorio.relatorio_defesas` devolve e
devolvem os bytes do arquivo. Nao consultam o banco, entao a exportacao mostra
exatamente os mesmos numeros da tela (RBN52) e e facil de testar.
"""

import io
from datetime import datetime
from xml.sax.saxutils import escape

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

TIPO_LOCAL = {"PRESENCIAL": "Presencial", "REMOTO": "Remoto"}
SITUACAO = {"REALIZADA": "Realizada", "AGENDADA": "Agendada"}
LINHAS_POR_BLOCO = 20
# Colunas de uma palavra so (data, horas, modalidade, situacao): texto simples,
# sem Paragraph, que e o que mais pesa na geracao do PDF.
COLUNAS_CURTAS = {0, 1, 2, 7, 9}
COLUNAS = [
    "Data",
    "Início",
    "Fim",
    "Título do TCC",
    "Autor",
    "Orientador",
    "Curso",
    "Modalidade",
    "Local",
    "Situação",
]
LARGURAS_XLSX = [12, 8, 8, 48, 28, 28, 26, 12, 34, 12]
VERDE = "1F6F4A"


class _ParagrafoComCache(Paragraph):
    """Paragraph que nao refaz a quebra de linhas quando a largura nao muda.

    O reportlab chama wrap() varias vezes por celula (calculo da tabela, quebra
    de pagina, desenho); com milhares de celulas isso domina o tempo do PDF.
    """

    _ultima = None

    def wrap(self, largura, altura):
        if self._ultima is None or self._ultima[0] != largura:
            self._ultima = (largura, super().wrap(largura, altura))
        return self._ultima[1]


def _data(iso):
    return datetime.fromisoformat(iso).strftime("%d/%m/%Y")


def _hora(iso):
    return datetime.fromisoformat(iso).strftime("%H:%M")


def _linhas(relatorio, nome_do_curso):
    """Uma tupla por defesa, na ordem de COLUNAS, do dia mais antigo ao mais novo."""
    for dia in relatorio["dias"]:
        for d in dia["defesas"]:
            yield (
                _data(d["inicio"]),
                _hora(d["inicio"]),
                _hora(d["fim"]),
                d["tcc_titulo"],
                d["autor_nome"],
                d["orientador_nome"],
                nome_do_curso(d["curso_nome"]),
                TIPO_LOCAL.get(d["tipo_local"], d["tipo_local"]),
                d["local"],
                SITUACAO.get(d["situacao"], d["situacao"]),
            )


def _resumo(relatorio):
    return (
        f"{relatorio['total']} defesas: {relatorio['realizadas']} realizadas "
        f"e {relatorio['agendadas']} agendadas."
    )


def gerar_xlsx(relatorio, filtros_txt, gerado_em, gerado_por, nome_do_curso=str):
    """Planilha com os filtros ativos no topo e uma linha por defesa."""
    pasta = Workbook()
    aba = pasta.active
    aba.title = "Defesas"

    aba.append(["SIGATCC · Relatório de defesas"])
    aba["A1"].font = Font(bold=True, size=14, color=VERDE)
    for rotulo, valor in filtros_txt:
        aba.append([f"{rotulo}:", valor])
        aba.cell(row=aba.max_row, column=1).font = Font(bold=True)
    aba.append(["Resumo:", _resumo(relatorio)])
    aba.cell(row=aba.max_row, column=1).font = Font(bold=True)
    aba.append(["Gerado em:", f"{gerado_em:%d/%m/%Y %H:%M} por {gerado_por}"])
    aba.cell(row=aba.max_row, column=1).font = Font(bold=True)
    aba.append([])

    cabecalho = aba.max_row + 1
    aba.append(COLUNAS)
    for celula in aba[cabecalho]:
        celula.font = Font(bold=True, color="FFFFFF")
        celula.fill = PatternFill("solid", fgColor=VERDE)
        celula.alignment = Alignment(vertical="center")

    for linha in _linhas(relatorio, nome_do_curso):
        aba.append(linha)
        for celula in aba[aba.max_row]:
            # texto de TCC pode comecar com "=": guarda como texto, nunca como formula
            if isinstance(celula.value, str) and celula.value.startswith("="):
                celula.data_type = "s"
            celula.alignment = Alignment(vertical="top", wrap_text=True)

    for numero, largura in enumerate(LARGURAS_XLSX, start=1):
        aba.column_dimensions[get_column_letter(numero)].width = largura
    aba.freeze_panes = aba.cell(row=cabecalho + 1, column=1)
    if aba.max_row > cabecalho:
        aba.auto_filter.ref = (
            f"A{cabecalho}:{get_column_letter(len(COLUNAS))}{aba.max_row}"
        )

    saida = io.BytesIO()
    pasta.save(saida)
    return saida.getvalue()


def gerar_pdf(relatorio, filtros_txt, gerado_em, gerado_por, nome_do_curso=str):
    """PDF em paisagem: titulo, filtros ativos, resumo e a tabela de defesas."""
    estilos = getSampleStyleSheet()
    titulo = ParagraphStyle(
        "t",
        parent=estilos["Title"],
        textColor=colors.HexColor("#" + VERDE),
        alignment=0,
    )
    normal = ParagraphStyle("n", parent=estilos["Normal"], fontSize=9, leading=11)
    celula = ParagraphStyle("c", parent=normal, fontSize=7.5, leading=9)
    cab = ParagraphStyle(
        "h", parent=celula, textColor=colors.white, fontName="Helvetica-Bold"
    )

    def p(texto, estilo=celula):
        return _ParagrafoComCache(escape(str(texto)), estilo)

    historia = [Paragraph("SIGATCC · Relatório de defesas", titulo)]
    for rotulo, valor in filtros_txt:
        historia.append(Paragraph(f"<b>{escape(rotulo)}:</b> {escape(valor)}", normal))
    historia.append(Paragraph(f"<b>Resumo:</b> {escape(_resumo(relatorio))}", normal))
    historia.append(
        Paragraph(
            f"<b>Gerado em:</b> {gerado_em:%d/%m/%Y %H:%M} por {escape(gerado_por)}",
            normal,
        )
    )
    historia.append(Spacer(1, 0.4 * cm))

    dados = list(_linhas(relatorio, nome_do_curso))
    if not dados:
        historia.append(Paragraph("Nenhuma defesa para esses filtros.", normal))
    else:
        larguras = [x * cm for x in [1.9, 1.4, 1.4, 5.6, 3.4, 3.4, 3.0, 1.9, 3.4, 1.9]]
        estilo_tabela = TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#" + VERDE)),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("FONTNAME", (0, 1), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 1), (-1, -1), 7.5),
                ("LEADING", (0, 1), (-1, -1), 9),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#BBBBBB")),
                (
                    "ROWBACKGROUNDS",
                    (0, 1),
                    (-1, -1),
                    [colors.white, colors.HexColor("#F3F7F5")],
                ),
            ]
        )
        # Varias tabelas pequenas, cada uma com o cabecalho: o reportlab refaz o
        # layout da tabela inteira a cada quebra de pagina, e uma tabela unica de
        # milhares de linhas fica lenta (RNF04: ate 10 s).
        for inicio in range(0, len(dados), LINHAS_POR_BLOCO):
            bloco = [[p(c, cab) for c in COLUNAS]]
            bloco += [
                [str(v) if n in COLUNAS_CURTAS else p(v) for n, v in enumerate(linha)]
                for linha in dados[inicio : inicio + LINHAS_POR_BLOCO]
            ]
            tabela = Table(bloco, colWidths=larguras, repeatRows=1)
            tabela.setStyle(estilo_tabela)
            historia.append(tabela)

    def rodape(canvas, doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.drawRightString(
            doc.pagesize[0] - 1.2 * cm, 0.8 * cm, f"Página {doc.page}"
        )
        canvas.restoreState()

    saida = io.BytesIO()
    SimpleDocTemplate(
        saida,
        pagesize=landscape(A4),
        leftMargin=1.2 * cm,
        rightMargin=1.2 * cm,
        topMargin=1.2 * cm,
        bottomMargin=1.5 * cm,
        title="Relatório de defesas",
        author="SIGATCC",
    ).build(historia, onFirstPage=rodape, onLaterPages=rodape)
    return saida.getvalue()
