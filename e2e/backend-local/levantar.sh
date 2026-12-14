#!/usr/bin/env bash
# Levanta el backend (por defecto `origin/dev`) en Docker con una base nueva.
# No toca el checkout del backend: exporta la revisión con `git archive`. Uso, desde la raíz del repo:
#   bash e2e/backend-local/levantar.sh [revisión]        # BORRA la base anterior de este entorno
#   docker compose -f e2e/backend-local/compose.yml down -v   # apagar y descartar
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
REPO="${BACKEND_REPO:-/d/proyectos/PortalMisiones-backend/backend}"
REV="${1:-origin/dev}"
export E2E_BACKEND_PORT="${E2E_BACKEND_PORT:-8081}"
# La clave de las cuentas del seed no va en el repo: las migraciones crean las mismas cuentas en todos los entornos.
[ -f "$AQUI/.env" ] && { set -a; . "$AQUI/.env"; set +a; }
: "${E2E_CLAVE_SEED:?Falta E2E_CLAVE_SEED: copiá e2e/backend-local/.env.example a .env y completala}"
dc() { docker compose -f "$AQUI/compose.yml" "$@"; }

rm -rf "$AQUI/.src"; mkdir -p "$AQUI/.src"
git -C "$REPO" archive "$REV" | tar -x -C "$AQUI/.src"
# Arreglos que el backend todavía no tiene; si la revisión ya los trae, el parche no aplica y se avisa.
if [ -z "${E2E_SIN_PARCHE:-}" ]; then
  patch -d "$AQUI/.src" -p1 --forward --batch < "$AQUI/consultas-postgres.patch" \
    || { echo "consultas-postgres.patch no aplica sobre $REV: revisar si el backend ya lo corrigió (E2E_SIN_PARCHE=1 para saltearlo)" >&2; exit 1; }
fi
dc down -v --remove-orphans
dc build backend
dc up -d --wait postgres
dc up -d mailhog
# Las migraciones las aplica el propio backend al arrancar (`MigrationQueryRunner`).
dc up -d backend
# Responde antes de terminar de migrar: está listo cuando deja entrar al SUPERADMIN del seed.
for _ in $(seq 1 80); do
  if curl -sf -m 5 -X POST "http://localhost:$E2E_BACKEND_PORT/api/auth/login" -H 'Content-Type: application/json' \
      -d "{\"email\":\"sergio@misiones.gov.ar\",\"password\":\"$E2E_CLAVE_SEED\"}" > /dev/null; then
    echo "Listo: $(git -C "$REPO" rev-parse --short "$REV") en http://localhost:$E2E_BACKEND_PORT"; exit 0
  fi
  sleep 5
done
echo "El backend no respondió" >&2; dc logs --tail 60 backend >&2; exit 1
