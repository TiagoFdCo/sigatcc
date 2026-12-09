#!/usr/bin/env bash
# D5 (10.5) · RNF02 e RNF03: checagem tecnica de seguranca de um ambiente no ar.
# Roda de qualquer maquina com bash, curl e openssl (nao precisa ser o droplet).
#
# Uso: ./scripts/verificar-seguranca.sh api.sigatcc.com.br app.sigatcc.com.br
#
# Confere: TLS 1.2+ e recusa de TLS 1.0/1.1, validade do certificado,
# redirecionamento HTTP -> HTTPS, cabecalhos de seguranca, API sem token = 401,
# token invalido = 401, injecao na consulta publica sem erro 500, token de
# membro externo invalido = 404 e /saude/ no ar. Grava o resultado em
# testes-carga/seguranca-AAAAMMDD-HHMM.txt para anexar ao relatorio de testes.

set -uo pipefail

API="${1:?Informe o dominio da API (ex.: api.sigatcc.com.br)}"
APP="${2:?Informe o dominio do app (ex.: app.sigatcc.com.br)}"
SAIDA="testes-carga/seguranca-$(date +%Y%m%d-%H%M).txt"
mkdir -p testes-carga
FALHAS=0

registrar() { echo "$1" | tee -a "$SAIDA"; }
ok() { registrar "  OK    $1"; }
falha() { registrar "  FALHA $1"; FALHAS=$((FALHAS + 1)); }
status() { curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$@"; }

registrar "SIGATCC · verificacao de seguranca · $(date -Is) · $API / $APP"

registrar "TLS (RNF02)"
for host in "$API" "$APP"; do
  if echo | openssl s_client -connect "$host:443" -servername "$host" -tls1_2 >/dev/null 2>&1; then
    ok "$host aceita TLS 1.2"
  else
    falha "$host nao aceita TLS 1.2"
  fi
  for antigo in tls1 tls1_1; do
    if echo | openssl s_client -connect "$host:443" -servername "$host" "-$antigo" >/dev/null 2>&1; then
      falha "$host aceita $antigo (deveria recusar)"
    else
      ok "$host recusa $antigo"
    fi
  done
  validade=$(echo | openssl s_client -connect "$host:443" -servername "$host" 2>/dev/null \
    | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
  if [ -n "$validade" ] && echo | openssl s_client -connect "$host:443" -servername "$host" 2>/dev/null \
    | openssl x509 -noout -checkend 1209600 >/dev/null 2>&1; then
    ok "$host certificado valido ate $validade (mais de 14 dias)"
  else
    falha "$host certificado ausente ou vencendo em menos de 14 dias ($validade)"
  fi
  codigo=$(status "http://$host/")
  if [ "$codigo" = "301" ] || [ "$codigo" = "308" ]; then
    ok "$host redireciona HTTP para HTTPS ($codigo)"
  else
    falha "$host em HTTP respondeu $codigo (esperado 301/308)"
  fi
done

registrar "Cabecalhos"
cabecalhos=$(curl -s -D - -o /dev/null --max-time 15 "https://$APP/")
for nome in strict-transport-security x-content-type-options x-frame-options; do
  if echo "$cabecalhos" | grep -qi "^$nome:"; then ok "$APP envia $nome"; else falha "$APP sem $nome"; fi
done

registrar "Controle de acesso (RNF03)"
[ "$(status "https://$API/api/tccs/")" = "401" ] && ok "API sem token responde 401" \
  || falha "API sem token nao respondeu 401"
[ "$(status -H 'Authorization: Bearer token.invalido.xyz' "https://$API/api/tccs/")" = "401" ] \
  && ok "token invalido responde 401" || falha "token invalido nao respondeu 401"
[ "$(status "https://$API/api/acesso-externo/token-que-nao-existe/")" = "404" ] \
  && ok "token de membro externo invalido responde 404" || falha "token de externo invalido nao deu 404"
[ "$(status "https://$API/api/auditoria/")" = "401" ] && ok "auditoria fechada sem login" \
  || falha "auditoria acessivel sem login"

registrar "Injecao (consulta publica)"
for carga in "%27%20OR%201%3D1--" "%3Cscript%3Ealert(1)%3C%2Fscript%3E" "%22%3B%20DROP%20TABLE%20tcc%3B--"; do
  codigo=$(status "https://$API/api/publico/tccs/?busca=$carga")
  if [ "$codigo" = "200" ] || [ "$codigo" = "429" ]; then ok "busca=$carga responde $codigo sem erro"
  else falha "busca=$carga respondeu $codigo"; fi
done
codigo=$(status "https://$API/api/publico/tccs/?curso=1%20OR%201%3D1")
[ "$codigo" = "400" ] && ok "curso invalido responde 400" || falha "curso invalido respondeu $codigo"

registrar "Disponibilidade"
[ "$(status "https://$API/saude/")" = "200" ] && ok "/saude/ no ar" || falha "/saude/ fora do ar"

registrar "Resultado: $FALHAS falha(s). Arquivo: $SAIDA"
exit "$FALHAS"
