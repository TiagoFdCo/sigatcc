# Produção, backup e testes de RNF (D5 e D7 · E3)

Roteiro para publicar a versão final com HTTPS, deixar o backup diário rodando e
executar os testes técnicos de RNF (carga, restauração e segurança). Cada seção
diz o que registrar no relatório de testes do TP4.

Pacotes: 11.4 (D7), 10.5 (D5). RNFs: RNF02, RNF03, RNF04, RNF10.

## 1. Publicar em produção com HTTPS (D7, RNF02)

Pré-requisitos no droplet: Docker, o repositório clonado e o `.env` de produção
(`DJANGO_DEBUG=False`, `DATABASE_URL` do banco gerenciado, `API_HOST`, `APP_HOST`,
`ACME_EMAIL`, `VITE_API_URL=https://API_HOST/api`, `CORS_ALLOWED_ORIGINS=https://APP_HOST`).
O DNS de `API_HOST` e `APP_HOST` precisa apontar para o droplet.

1. Se os domínios não forem `api.sigatcc.com.br` e `app.sigatcc.com.br`, troque-os
   em `nginx/prod.conf` e `nginx/acme-inicial.conf`.
2. Congele o código: crie a tag na `main` (`git tag v0.4.0 && git push origin v0.4.0`).
3. No droplet:
   ```bash
   git fetch --tags && git checkout v0.4.0
   docker compose -f docker-compose.yml --profile prod --profile frontend build
   docker compose -f docker-compose.yml --profile prod --profile frontend run --rm backend python manage.py migrate --noinput
   docker compose -f docker-compose.yml --profile prod --profile frontend up -d backend frontend
   ./scripts/certificado-producao.sh      # primeira vez; use --teste para ensaiar
   ```
4. Depois da primeira emissão o serviço `certbot` renova sozinho e o nginx recarrega a cada 6 h.
5. Ligue o HSTS no Django só depois de confirmar o HTTPS: `DJANGO_HSTS_SECONDS=31536000` no `.env`
   e `up -d backend` de novo.

**Registrar:** data e hora da publicação, tag, saída do `certificado-producao.sh`.

## 2. Backup diário (D7, RNF10: RPO ≤ 24 h)

```bash
sudo mkdir -p /var/backups/sigatcc
./scripts/backup.sh producao          # primeiro backup, na mão
crontab -e                            # e agende:
15 2 * * * cd /caminho/sigatcc && ./scripts/backup.sh producao >> /var/log/sigatcc-backup.log 2>&1
```

O script grava o dump do banco (`pg_dump -Fc`), o `.tgz` dos PDFs (volume `arquivos_tcc`)
e um `SHA256SUMS`, guarda 14 dias e, se `BACKUP_RCLONE_DESTINO` estiver no `.env`,
copia para fora do droplet (recomendado: um backup só dentro do droplet some com ele).

Em homologação: `./scripts/backup.sh homologacao`.

## 3. Ensaio de restauração cronometrado (D5, RNF10: RTO ≤ 4 h)

Faça em **homologação** (ou num droplet separado), nunca na produção:

```bash
./scripts/backup.sh homologacao
ls /var/backups/sigatcc               # pegue o carimbo AAAAMMDD-HHMM
./scripts/restaurar-backup.sh AAAAMMDD-HHMM homologacao
```

O script confere o SHA256, para a API, restaura o banco e os PDFs, sobe a API, roda o
`/saude/`, conta TCCs e PDFs e imprime o tempo total.

**Registrar:** carimbo do backup, tempo total impresso, contagem de TCCs antes e depois.

Ensaio local (08/12, base de 2.000 TCCs): `pg_dump` 0,2 s e `pg_restore` 0,4 s (dump de 455 KB).
O tempo no servidor deve ser da mesma ordem mais o restart da API; a meta de 4 h tem folga grande.

## 4. Teste de carga com k6 (D5, RNF04: p95 ≤ 2 s com 50 usuários e 2.000 TCCs)

Em **homologação**:

```bash
# no droplet de homologação: base de carga (apaga depois com --limpar)
docker compose -f docker-compose.yml -f docker-compose.homolog.yml --profile frontend \
  run --rm backend python manage.py popular_carga --tccs 2000 --sim-estou-em-homologacao

# de outra máquina (o gerador de carga não deve rodar no mesmo servidor):
k6 run -e API=https://API_HOST_HOMOLOG/api -e SENHA='Carga#2026' testes-carga/rnf04-carga.js

# no fim, no droplet:
docker compose -f docker-compose.yml -f docker-compose.homolog.yml --profile frontend \
  run --rm backend python manage.py popular_carga --limpar --sim-estou-em-homologacao
```

O script sobe a 50 usuários em 30 s, mantém 2 min e verifica p95 < 2 s nas rotas da API
(lista de TCCs, dashboard, relatório de defesas e consulta pública), exportação < 10 s e
menos de 1% de erros. O resumo vai para `testes-carga/resultado-rnf04.json`.

**Registrar:** p95 por rota, taxa de erros, máquina do servidor (vCPU/RAM) e o JSON.

### Medição preliminar local (08/12): não substitui a de homologação

Base de 2.000 TCCs, gunicorn com 3 workers, banco e gerador de carga **na mesma máquina de 2 vCPU**
(o que piora os números), 50 usuários com pausa de 2 a 5 s entre ações, 60 s:

| Rota | Uma requisição sozinha | p95 com 50 usuários |
|---|---|---|
| Lista de TCCs (`/tccs/`, 1,6 MB, sem paginação) | 0,19 s | 5,4 s |
| Dashboard (`/dashboard/metricas/`) | 0,25 s | 4,7 s |
| Relatório de defesas do ano | 0,05 s | 3,8 s |
| Consulta pública | 0,04 s | 0,4 s |
| Exportação .xlsx (máx.) | — | 3,1 s (meta 10 s: ok) |

Nenhum erro, mas o p95 geral ficou em 4,4 s. Os dois gargalos são claros:

1. **`/tccs/` devolve os 2.000 TCCs de uma vez** (sem paginação): cada chamada serializa
   1,6 MB. Correção: paginação na API e na tela de lista.
2. **Dashboard faz 1 consulta agregada por semestre** (~60 ms cada, 5 semestres).
   Correção: uma consulta só agrupada por semestre, ou cache de 1 min por filtro.

Se o teste em homologação também passar de 2 s, registre como **desvio do RNF04** com essas
causas e correções (o critério de aceite do 10.5 permite "meta atingida ou desvio registrado").

## 5. Segurança técnica (D5, RNF02 e RNF03)

De qualquer máquina com `curl` e `openssl`, com o ambiente no ar:

```bash
./scripts/verificar-seguranca.sh API_HOST APP_HOST
```

Confere TLS 1.2+ e recusa de TLS 1.0/1.1, validade do certificado, redirecionamento HTTP → HTTPS,
cabeçalhos (HSTS, nosniff, frame), API sem token e com token inválido (401), auditoria fechada,
token de membro externo inválido (404), tentativas de injeção na consulta pública (sem erro 500) e
o `/saude/`. Sai com o número de falhas e grava `testes-carga/seguranca-AAAAMMDD-HHMM.txt`.

Complementos manuais: nota no SSL Labs (`https://www.ssllabs.com/ssltest/`, meta A) e o
bloqueio após 5 senhas erradas, que já tem teste automático (`test_login.py`).

**Registrar:** o arquivo gerado e a nota do SSL Labs.
