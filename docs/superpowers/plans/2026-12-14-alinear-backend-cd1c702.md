# Alinear el backoffice al backend `cd1c702` — Plan por tramos

**Objetivo:** adaptar el backoffice a todo lo que trajo el backend entre `586b670` y `dev` @ `cd1c702` (2026-12-10,
migraciones `V2.32`–`V2.35`), un tramo por vez, cada uno con sus specs y su e2e.

**Rama:** `feat/alinear-backend-cd1c702`. **Requiere backend >= `cd1c702`**: staging sigue en `586b670`, así que esta rama
no se sube a staging hasta que el backend despliegue `dev` ahí.

**Fuente de verdad del contrato:** el código del backend (`git show origin/dev:<ruta>` en
`D:/proyectos/PortalMisiones-backend/backend`, sin tocar su checkout). Donde este plan y el código difieran, gana el código.

## Restricciones globales
- `CLAUDE.md` y `.claude/rules/*`: RxJS sin signals, capas, OnPush, BEM con tokens, voseo, WCAG 2.2 AA, errores por
  `API_CODES` y nunca el `message` del backend. Sin `eslint-disable` ni entradas nuevas en baselines.
- Lo que el backend no entrega no se muestra ni se inventa.
- Al pasar un feature a real: `environment.{local,staging,prod}.ts`, `angular.json` (`fileReplacements` del mock) y
  `npm run check:prod-mocks`. El mock de `ng serve` imita el contrato nuevo.
- No tocar `mapa-ubicacion` (cambios sin commitear del usuario) ni los archivos sin seguimiento de la raíz y `e2e/roles/`.
- Tramo terminado = specs en verde + `npm run check:fast` + e2e del tramo en verde contra el backend local.

## E2E (`e2e/tramos/`)
Un script por tramo (Playwright para Python, Firefox headless), sobre `e2e/tramos/comun.py`. Corren contra el backend nuevo
en Docker, con base propia y descartable (`e2e/backend-local/`), no contra staging. Cada script es repetible (datos con
sufijo de corrida), prepara sus datos por API y verifica por la UI; después confirma por API que el cambio se persistió.

## Tramos

Estado al 2026-12-14 (todo sin commitear en la rama):

| Tramo | Estado | E2E |
|---|---|---|
| 1. Fichas | hecho | `01_fichas.py` (FICHA-01 a 20) |
| 2. Límite de intentos | hecho | `02_limite_intentos.py` (LIM-*) |
| 3. Adopciones y usuarios | hecho | `03_adopciones_y_usuarios.py` (ADOP-01 a 06, USR-01 a 07) |
| 4. Auditoría | hecho; real solo en `local` (G-36) | `04_auditoria.py` (AUD-01 a 13) |
| 5. Feedback | hecho | `05_feedback.py` (FB-01 a 18) |
| 6. Inicio: analítica | hecho; real solo en `local` (G-36) | `06_inicio.py` (IN-01 a 14; IN-04, IN-10 e IN-11 documentan fallas del backend) |
| 7. Cierre | documentación hecha; faltan `npm run check` completo, la corrida final de todos los e2e y la revisión de la rama | — |

### ✅ 1. Fichas: rechazo, terminal, historial y unicidad
- `RECHAZADO` en modelo, badge (token propio), filtros y orden. Transiciones: `BORRADOR→EN_REVISION`,
  `EN_REVISION→RECHAZADO|PUBLICADO`, `RECHAZADO→EN_REVISION`, `PUBLICADO→DESPUBLICADO`, `DESPUBLICADO→∅`.
- Acción "Rechazar" (`POST /{id}/reject {reason}`, `PUBLISH_VARIANT`) con diálogo y motivo obligatorio (no solo espacios).
- El motivo se muestra en el detalle y en el form **solo si el estado es `RECHAZADO`**: el backend lo sigue copiando a las
  versiones posteriores, incluso publicadas. Reenviar = "Enviar a revisión".
- "Republicar" se quita. `DESPUBLICADO` explica la salida real: desactivarla y crear otra ficha para esa localidad. Reactivar
  una ficha despublicada no la devuelve al portal: los textos no lo prometen.
- Historial: `GET /{id}/versions` en el detalle (número, estado, fecha, motivo si esa versión es `RECHAZADO`). `createdById`
  es un UUID sin nombre: no se muestra.
- Duplicados: 409 `4072`. Solo chocan las fichas **activas**; (adopción, localidad) y slug, este último **global**. El form deja
  de contar las desactivadas; guardar como inactiva no choca. Reactivar sí puede chocar.
- `DELETE` ahora genera versión. Punto de atención en ficha inactiva → 409 `4077`.
### ✅ 2. Límite de intentos (429)
- Login y recuperar contraseña: texto propio con la espera de `Retry-After` (segundos) si llega y es válida; sin ella, texto
  genérico. No abre el diálogo global.
### ✅ 3. Adopciones y usuarios
- Deshabilitar una adopción (`DELETE`) despublica sus fichas publicadas, y eso no se deshace: la confirmación lo avisa. El
  `PUT` con `enabled:false` no lo hace: si la UI deshabilita por esa vía, decirlo o usar `DELETE`. 409 `4077` con texto propio.
- Usuarios: rol real en listado y detalle (`role`, `activeAssignments`); sigue sin nombre ni organismo.
### ✅ 4. Auditoría (mock → real)
- `GET /api/audit`: `entityType`, `actorUserId`, `action`, `from`, `to` (LocalDateTime), `page` desde 0, `size` máx. 50. Solo
  SUPERADMIN. `oldData`/`newData` son JSON en string. Sin búsqueda por texto: se quita. El actor se resuelve a email con el
  listado de usuarios si se puede; si no, "Usuario no disponible".
### ✅ 5. Feedback (mock → real, con moderación)
- `GET /api/procedure-feedback?otlId&organismId&status` (default `PENDING`, sin paginar), `POST /{id}/moderate` y `/{id}/reject`.
  Menú y ruta: rol SA/AB **y** `MODERATE_FEEDBACK`. Nombres de ficha y organismo resueltos con los catálogos.
### ✅ 6. Inicio: analítica real
- `GET /api/analytics/{top-procedures,frequent-searches,satisfaction}` con `VIEW_ANALYTICS`. Lo que no tiene endpoint sigue como
  ejemplo y rotulado; "búsquedas sin resultados" no es lo mismo que "búsquedas frecuentes".
### 7. Cierre
- [x] `BACKEND_API_SPEC.md`, `PLAN_TRAMITES_API.md`, `PEDIDOS_BACKEND.md` (G-36 a G-43 nuevos), `CLAUDE.md`, reglas,
  `backoffice/AGENTS.md` y `e2e/tramos/README.md`.
- [x] Los seis e2e (85/85), `check:fast`, build, `check:bundle` y revisión final de la rama.
- [ ] `npm run check` completo: lo corta el spec de `mapa-ubicacion` (cambios sin terminar, ajenos a este plan). Sin esa carpeta, 2190/2190.

## Verificado contra el backend local (2026-12-14)
- **`/api/audit` y `/api/analytics/*` responden 500 siempre**, con cualquier combinación de filtros (Postgres: `could not
  determine data type of parameter`, `function lower(bytea) does not exist`). Arreglo propuesto y probado:
  `e2e/backend-local/consultas-postgres.patch`, aplicado SOLO al backend de los e2e. **Consecuencia:** los tramos 4 y 6 se
  implementan con su datasource HTTP y quedan en real en `local`; en `staging` y `prod` siguen en mock hasta que el backend
  lo corrija (cambiar el override y el `fileReplacements`).
- (G-37) ADMIN_ORGANIZATION tiene `VIEW_ANALYTICS` y `/api/analytics/*` no aplica el alcance: vería datos de todos los organismos.
- ADMIN_BACKOFFICE modera feedback pero no tiene `READ_VARIANT` (`/api/organism-procedure-location` → 403): no puede
  resolver el nombre de la ficha. El tramo 5 tiene que funcionar sin ese nombre.
- Cuentas del seed (SUPERADMIN, ADMIN_BACKOFFICE y ADMIN_ORGANIZATION de Silicon Misiones): en `e2e/tramos/comun.py`. Solo
  existen en esa base.
- El login admite 5 intentos por minuto por email y 20 por IP: los e2e reutilizan el token, y entre dos corridas con
  la misma cuenta hay que esperar cerca de un minuto.
