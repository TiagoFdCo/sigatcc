"""D3a (9.1) e D3b (9.2): visibilidade por TCC e o que a consulta publica mostra.

Regras (dicionario da EAP, 9.1):
- RESTRITO: so quem acompanha o TCC ve (C17); fora da consulta publica.
- PUBLICO_METADADOS: titulo, autor, orientador, curso, area e ano na consulta
  publica, com o link para o trabalho. Exige um link (link externo ou link do
  artigo) ou um DOI; sem isso, recusado.
- PUBLICO_TEXTO_COMPLETO: os metadados e o PDF para qualquer pessoa. Exige o
  PDF ja enviado pelo orientador (5.4).
"""

import re

from rest_framework.exceptions import ValidationError

from core.models import Publicacao, Visibilidade

PUBLICAS = (Visibilidade.PUBLICO_METADADOS, Visibilidade.PUBLICO_TEXTO_COMPLETO)
_DOI = re.compile(r"^(?:https?://(?:dx\.)?doi\.org/|doi:\s*)?(10\.\d{4,9}/\S+)$", re.IGNORECASE)

MSG_METADADOS = (
    "Para mostrar só os metadados na consulta pública, informe o link do "
    "trabalho ou o DOI da publicação."
)
MSG_TEXTO_COMPLETO = (
    "Para publicar o texto completo, envie antes o PDF do TCC."
)


def doi_de(texto):
    """O DOI (10.xxxx/...) contido em um ISSN/DOI ou link, ou None."""
    if not texto:
        return None
    achado = _DOI.match(texto.strip())
    return achado.group(1) if achado else None


def _publicacao(tcc):
    if tcc.pk is None:
        return None
    try:
        return tcc.publicacao
    except Publicacao.DoesNotExist:
        return None


def link_do_trabalho(tcc):
    """Para onde a consulta publica leva: DOI, link externo ou link do artigo."""
    publicacao = _publicacao(tcc)
    doi = doi_de(publicacao.issn_doi) if publicacao else None
    if doi is None:
        doi = doi_de(tcc.link_externo)
    if doi:
        return f"https://doi.org/{doi}"
    if tcc.link_externo:
        return tcc.link_externo
    if publicacao and publicacao.link_artigo:
        return publicacao.link_artigo
    return None


def validar(tcc, *, visibilidade=None, link_externo=...):
    """Confere a visibilidade com os valores finais (os do PATCH por cima dos salvos).

    `link_externo=...` (Ellipsis) quer dizer "nao mudou, use o salvo".
    """
    visibilidade = visibilidade or tcc.visibilidade
    if link_externo is not ...:
        tcc.link_externo = link_externo or None
    if visibilidade == Visibilidade.PUBLICO_METADADOS and not link_do_trabalho(tcc):
        raise ValidationError({"visibilidade": MSG_METADADOS})
    if visibilidade == Visibilidade.PUBLICO_TEXTO_COMPLETO and not tcc.arquivo_tcc_path:
        raise ValidationError({"visibilidade": MSG_TEXTO_COMPLETO})
