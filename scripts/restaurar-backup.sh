#!/usr/bin/env bash
# D5/D7 · RNF10: restauracao cronometrada (RTO <= 4 h). Faca o ENSAIO em
# homologacao ou num droplet separado, nunca direto na producao.
#
# Uso: ./scripts/restaurar-backup.sh CARIMBO [producao|homologacao]
#   CARIMBO   o AAAAMMDD-HHMM dos arquivos em $BACKUP_DIR (ex.: 20261209-0215)
#
# Passos: confere o SHA256, para a API, restaura o banco (pg_restore --clean)
# e os PDFs, sobe a API, roda o /saude/ e conta TCCs e PDFs. No fim imprime o
# tempo total, para registrar no relatorio de testes (planilha do D5).

set -euo pipefail

CARIMBO="${1:?Informe o carimbo do backup (ex.: 20261209-0215)}"
AMBIENTE="${2:-homologacao}"
if [ ! -f .env ]; then
  echo "Falta o arquivo .env."
  exit 1
fi
# shellcheck disable=SC1091
set -a; . ./.env; set +a
ORIGEM="${BACKUP_DIR:-/var/backups/sigatcc}"

case "$AMBIENTE" in
  producao) COMPOSE=(docker compose -f docker-compose.yml --profile prod --profile frontend) ;;
  homologacao) COMPOSE=(docker compose -f docker-compose.yml -f docker-compose.homolog.yml --profile frontend) ;;
  *) echo "Ambiente invalido: $AMBIENTE"; exit 1 ;;
esac

BANCO="$ORIGEM/banco-$CARIMBO.dump"
ARQUIVOS="$ORIGEM/arquivos-$CARIMBO.tgz"
for f in "$BANCO" "$ARQUIVOS" "$ORIGEM/SHA256SUMS-$CARIMBO"; do
  test -f "$f" || { echo "Nao achei $f"; exit 1; }
done

echo "Vai SUBSTITUIR o banco e os PDFs de $AMBIENTE pelo backup $CARIMBO."
if [ "$AMBIENTE" = "producao" ]; then
  echo "ATENCAO: ambiente de PRODUCAO."
fi
read -r -p "Digite RESTAURAR para continuar: " resposta
[ "$resposta" = "RESTAURAR" ] || { echo "Cancelado."; exit 1; }

inicio=$(date +%s)
echo "==> [$(date -Is)] Conferindo a integridade"
(cd "$ORIGEM" && sha256sum -c "SHA256SUMS-$CARIMBO")

echo "==> Parando a API"
"${COMPOSE[@]}" stop backend

echo "==> Restaurando o banco"
if [ "$AMBIENTE" = "homologacao" ]; then
  "${COMPOSE[@]}" up -d db
  "${COMPOSE[@]}" exec -T db pg_restore -U "$DB_USER" -d "$DB_NAME" --clean --if-exists --no-owner \
    < "$BANCO"
else
  docker run --rm -i -e DATABASE_URL postgres:16 \
    sh -c 'pg_restore -d "$DATABASE_URL" --clean --if-exists --no-owner' < "$BANCO"
fi

echo "==> Restaurando os PDFs"
"${COMPOSE[@]}" run --rm --no-deps -T -v "$ORIGEM:/entrada:ro" --entrypoint sh backend \
  -c "find /app/media -mindepth 1 -delete && tar xzf /entrada/arquivos-$CARIMBO.tgz -C /app/media"

echo "==> Subindo a API"
"${COMPOSE[@]}" up -d backend
for tentativa in $(seq 1 12); do
  if "${COMPOSE[@]}" exec -T backend python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/saude/')" 2>/dev/null; then
    break
  fi
  [ "$tentativa" = 12 ] && { echo "A API nao voltou. Veja os logs do backend."; exit 1; }
  sleep 5
done

echo "==> Conferindo os dados restaurados"
"${COMPOSE[@]}" exec -T backend python manage.py shell -c \
  "from core.models import TCC; print('TCCs:', TCC.objects.count(), '| com PDF:', TCC.objects.exclude(arquivo_tcc_path__isnull=True).exclude(arquivo_tcc_path='').count())"

fim=$(date +%s)
duracao=$((fim - inicio))
printf '==> [%s] Restauracao concluida em %dh%02dm%02ds (meta RTO <= 4 h)\n' \
  "$(date -Is)" $((duracao / 3600)) $((duracao % 3600 / 60)) $((duracao % 60))
