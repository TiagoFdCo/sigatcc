#!/usr/bin/env bash
# D7 (11.4) · RNF10: backup diario do banco e dos PDFs dos TCCs (RPO <= 24 h).
# Rode NO DROPLET, na pasta do repositorio. Agende no cron (uma vez por dia):
#   15 2 * * * cd /caminho/sigatcc && ./scripts/backup.sh >> /var/log/sigatcc-backup.log 2>&1
#
# Uso: ./scripts/backup.sh [producao|homologacao]   (padrao: producao)
#
# Gera em $BACKUP_DIR (padrao /var/backups/sigatcc):
#   banco-AAAAMMDD-HHMM.dump     pg_dump em formato custom (restaura com pg_restore)
#   arquivos-AAAAMMDD-HHMM.tgz   volume arquivos_tcc (PDFs)
#   SHA256SUMS-AAAAMMDD-HHMM     conferencia de integridade
# Guarda os ultimos $BACKUP_DIAS dias (padrao 14). Se BACKUP_RCLONE_DESTINO
# estiver no .env (ex.: spaces:sigatcc-backups), copia tambem para fora do droplet.

set -euo pipefail

AMBIENTE="${1:-producao}"
if [ ! -f .env ]; then
  echo "Falta o arquivo .env."
  exit 1
fi
# shellcheck disable=SC1091
set -a; . ./.env; set +a

DESTINO="${BACKUP_DIR:-/var/backups/sigatcc}"
DIAS="${BACKUP_DIAS:-14}"
CARIMBO="$(date +%Y%m%d-%H%M)"
mkdir -p "$DESTINO"
chmod 700 "$DESTINO"

case "$AMBIENTE" in
  producao) COMPOSE=(docker compose -f docker-compose.yml --profile prod --profile frontend) ;;
  homologacao) COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.homolog.yml --profile frontend) ;;
  *) echo "Ambiente invalido: $AMBIENTE (use producao ou homologacao)"; exit 1 ;;
esac

inicio=$(date +%s)
echo "==> [$(date -Is)] Backup do banco ($AMBIENTE)"
if [ "$AMBIENTE" = "homologacao" ]; then
  "${COMPOSE[@]}" exec -T db pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc --no-owner \
    > "$DESTINO/banco-$CARIMBO.dump"
else
  : "${DATABASE_URL:?DATABASE_URL vazia no .env}"
  # cliente do PostgreSQL 16 num container descartavel (o banco e o gerenciado da DigitalOcean)
  docker run --rm -e DATABASE_URL postgres:16 \
    sh -c 'pg_dump "$DATABASE_URL" -Fc --no-owner' > "$DESTINO/banco-$CARIMBO.dump"
fi

echo "==> Backup dos PDFs (volume arquivos_tcc)"
"${COMPOSE[@]}" run --rm --no-deps -T -v "$DESTINO:/saida" --entrypoint tar backend \
  czf "/saida/arquivos-$CARIMBO.tgz" -C /app/media .

echo "==> Conferencia"
test -s "$DESTINO/banco-$CARIMBO.dump" || { echo "Dump do banco vazio."; exit 1; }
(cd "$DESTINO" && sha256sum "banco-$CARIMBO.dump" "arquivos-$CARIMBO.tgz" > "SHA256SUMS-$CARIMBO")

if [ -n "${BACKUP_RCLONE_DESTINO:-}" ]; then
  echo "==> Copiando para $BACKUP_RCLONE_DESTINO"
  rclone copy "$DESTINO" "$BACKUP_RCLONE_DESTINO" --include "*-$CARIMBO*"
fi

echo "==> Removendo backups com mais de $DIAS dias"
find "$DESTINO" -maxdepth 1 -type f \( -name 'banco-*' -o -name 'arquivos-*' -o -name 'SHA256SUMS-*' \) \
  -mtime "+$DIAS" -print -delete

fim=$(date +%s)
echo "==> [$(date -Is)] Backup concluido em $((fim - inicio)) s:"
ls -lh "$DESTINO"/*"-$CARIMBO"*
