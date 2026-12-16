# E2E por tramo (backend local)

Un script por tramo del plan de alineación con el backend `cd1c702`, contra el backend nuevo en Docker (`07` y `08` son del plan de
asignación de plantillas, `c47c980`). Crean datos:
se niegan a correr si el backend o el front no son locales. Se pueden repetir sin limpiar (cada corrida usa su sufijo).

## Desde cero

Hace falta Docker andando, Node 20.11.0, Python 3.12 y el repo del backend clonado. Solo la primera vez:

```bash
git -C /d/proyectos/PortalMisiones-backend/backend fetch origin   # si está en otra carpeta: BACKEND_REPO=<ruta> en el paso 1
cd backoffice && nvm use 20.11.0 && npm ci && cd ..
py -3.12 -m pip install playwright && py -3.12 -m playwright install firefox
```

## Cómo correrlos

Todo desde la raíz del repo, en Git Bash:

1. Backend en `http://localhost:8081`. Si ya responde, no hace falta nada. Si no: `bash e2e/backend-local/levantar.sh`.
   Antes, la primera vez: copiá `e2e/backend-local/.env.example` a `.env` (ignorado por git) y completá `E2E_CLAVE_SEED`; la usan `levantar.sh` y `comun.py`.
   - **Borra su base** y la crea de nuevo con las migraciones y el seed. Construye la imagen: la primera vez tarda varios
     minutos. Termina con `Listo: <revisión> en http://localhost:8081`.
   - Usa `origin/dev` más `e2e/backend-local/consultas-postgres.patch`, sin tocar el checkout del backend. Otra revisión:
     `levantar.sh <revisión>`. Si avisa que el parche no aplica, el backend puede haberlo corregido: `E2E_SIN_PARCHE=1`.
   - Los correos que manda se ven en `http://localhost:8027`.
2. Front, en otra terminal:
   `cd backoffice && BACKEND_LOCAL_URL=http://localhost:8081 npx ng serve --configuration local --port 4200`
   (tiene que ser el 4200: es el único origen que el CORS del backend admite; desde otro puerto el login da 403)
3. `py -3.12 e2e/tramos/01_fichas.py`, y así con cada script, de a uno.

Para apagar y descartar todo: `docker compose -f e2e/backend-local/compose.yml down -v`.

Cada caso imprime `OK` o `FALLA` con su id. Si algo falla, el script sale con código 1 y deja capturas en `resultados/`
(ignorada por git).

- `E2E_VISIBLE=1` abre el navegador; `E2E_BACKEND` y `E2E_FRONT` cambian las direcciones.
- Las cuentas son las del seed del backend (`comun.py`).
- **Entre dos corridas, esperá cerca de un minuto.** El login admite 5 pedidos por minuto y por cuenta, y cuentan también los
  que entran bien. `06_inicio.py` entra 4 veces como ADMIN_ORGANIZATION: si lo repetís enseguida, o venís de otro script
  que usa esa cuenta, el login responde 429 y la corrida falla sin que haya un error real.

| Script | Cubre |
|---|---|
| `01_fichas.py` | Rechazo con motivo, estado final, historial de versiones, duplicados de localidad y slug, puntos en una ficha inactiva, permisos |
| `02_limite_intentos.py` | 429 en login y recuperar contraseña: espera de `Retry-After`, sin diálogo global, y se puede entrar al pasar (~2 min) |
| `03_adopciones_y_usuarios.py` | Deshabilitar un trámite del organismo despublica sus fichas (y el 409 si hay una publicada e inactiva), rehabilitar no republica; rol en la lista de usuarios, filtro por rol y acciones según quién opera |
| `04_auditoria.py` | Filtros por tipo, acción, usuario y fechas contra la API, paginado, vacío por filtros, detalle del evento (también el de una asignación de plantilla), hora en Argentina, degradación sin usuarios y acceso solo para SUPERADMIN |
| `05_feedback.py` | Bandeja de opiniones: aprobar, rechazar y cambiar la decisión, filtros por estado y organismo contra la API, opinión que ya estaba moderada, respuesta perdida o cancelada en vuelo, catálogos caídos, comentario con HTML y largo, moderar sin poder ver trámites (ADMIN_BACKOFFICE) y acceso |
| `06_inicio.py` | Métricas reales del Inicio contra la API con el mismo período, búsqueda y opinión nuevas, falla y reintento de cada panel por separado, vacíos, rótulo de los paneles de ejemplo, organismo de ADMIN_ORGANIZATION, cuenta con alcance desconocido (falla `/api/auth/me`), rol sin `VIEW_ANALYTICS` y mobile. Tres casos documentan fallas del backend y fallan cuando las corrija |
| `07_permisos_adopcion.py` | Trámites del organismo de solo lectura para ADMIN_ORGANIZATION y AGENT (la API los rechaza con 4029) y editables para SUPERADMIN, guardar sin una asignación vigente (vencida o revocada), el trámite conserva su asignación aunque haya otra futura o nueva, publicar con el trámite vencido (bloqueado en lista y detalle, y el 409 si vence con la pantalla abierta) y trámite sin título disponible para el organismo |
| `08_asignaciones.py` | Ciclo completo de una asignación: SUPERADMIN asigna, el organismo adopta, revocar deshabilita el trámite y despublica la ficha, reactivar y volver a adoptar. Solapada (dice con cuál), programada, vencida que sigue adoptada, 4077 al revocar y cómo destrabarlo, dos personas a la vez (adoptan, revocan o cambian la otra fecha), cancelar con la adopción en vuelo, reactivar una que se pisa con otra, plantilla desactivada, AGENT de solo lectura, ADMIN_BACKOFFICE con «Asignar» no disponible (y habilitado con `READ_ORGANISM` inyectado en `/me`), detalle de plantilla, filtros y enlaces, teclado y foco, y teléfono |
