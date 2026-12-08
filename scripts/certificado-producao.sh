#!/usr/bin/env bash
# D7 (11.4) · RNF02: primeira emissao do certificado TLS da producao (Let's Encrypt).
# Rode NO DROPLET de producao, na pasta do repositorio, depois que o DNS de
# API_HOST e APP_HOST apontar para o droplet. Depois disso o servico "certbot"
# renova sozinho e o nginx recarrega a cada 6 h.
#
# Uso: ./scripts/certificado-producao.sh [--teste]
#   --teste  usa o ambiente de testes do Let's Encrypt (sem limite de emissao)

set -euo pipefail

if [ ! -f .env ]; then
  echo "Falta o arquivo .env."
  exit 1
fi
# shellcheck disable=SC1091
set -a; . ./.env; set +a
: "${API_HOST:?Preencha API_HOST no .env (ex.: api.sigatcc.com.br)}"
: "${APP_HOST:?Preencha APP_HOST no .env (ex.: app.sigatcc.com.br)}"
: "${ACME_EMAIL:?Preencha ACME_EMAIL no .env}"

TESTE=()
if [ "${1:-}" = "--teste" ]; then
  TESTE=(--test-cert)
fi

if ! grep -q "server_name $API_HOST" nginx/prod.conf; then
  echo "O nginx/prod.conf ainda usa outros dominios. Troque api.sigatcc.com.br e"
  echo "app.sigatcc.com.br por $API_HOST e $APP_HOST antes de continuar."
  exit 1
fi

COMPOSE=(docker compose -f docker-compose.yml --profile prod --profile frontend)

echo "==> Subindo o nginx so com HTTP (desafio do Let's Encrypt)"
NGINX_CONF=./nginx/acme-inicial.conf "${COMPOSE[@]}" up -d --force-recreate nginx

for dominio in "$API_HOST" "$APP_HOST"; do
  echo "==> Emitindo o certificado de $dominio"
  "${COMPOSE[@]}" run --rm --entrypoint certbot certbot certonly \
    --webroot -w /var/www/certbot -d "$dominio" \
    --email "$ACME_EMAIL" --agree-tos --no-eff-email --non-interactive "${TESTE[@]}"
done

echo "==> Subindo o nginx com HTTPS e a renovacao automatica"
"${COMPOSE[@]}" up -d --force-recreate nginx certbot

echo "==> Conferindo"
sleep 3
if curl -fsS "https://$API_HOST/saude/" >/dev/null; then
  echo "HTTPS no ar: https://$API_HOST e https://$APP_HOST"
  echo "Confira o TLS com ./scripts/verificar-seguranca.sh"
else
  echo "A API nao respondeu em HTTPS. Veja: ${COMPOSE[*]} logs nginx"
  exit 1
fi
