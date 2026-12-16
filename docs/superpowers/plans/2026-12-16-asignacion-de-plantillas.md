# Asignación de plantillas separada de la adopción (backend `c47c980`, PPDT-69 y PPDT-70)

Rama `feat/asignacion-plantillas`, sobre `feat/alinear-backend-cd1c702`. **Requiere backend >= `c47c980`**; staging tiene
`cd1c702` (comprobado el 2026-12-16), así que esta rama no se despliega hasta que suba el backend.

Restricciones globales, reglas de e2e y forma de trabajo: las del plan `2026-12-14-alinear-backend-cd1c702.md`.
La suite completa de Karma ya corre (`npm run check` entero en verde antes de cerrar).

## Contrato (probado por API contra `c47c980` el 2026-12-16)
Plantilla → **asignación** (Backoffice, a un organismo, con vigencia) → **adopción** (el organismo, sin elegir fechas) → ficha.

`/api/procedure-template-assignment`: `{id, procedureTemplateId, organismId, active, effectiveFrom, effectiveTo, adoptionStatus}`
- `GET ?procedureTemplateId&organismId` y `GET /{id}`: `READ_ADOPTION`. Global ve todas (también revocadas y vencidas); con
  alcance de organismo, solo las propias vigentes (una revocada, vencida o futura → 404 `4073`).
- `POST`, `PUT /{id}`, `DELETE /{id}`: permiso `CREATE/UPDATE/DELETE_ADOPTION` **y** rol SUPERADMIN o ADMIN_BACKOFFICE.
  Solapada → 409 `4080`; `effectiveTo` no posterior o falta `effectiveFrom` → 400 `4012`; plantilla u organismo inactivo → 404 `4073`.
- `adoptionStatus`: `REVOCADA` (inactiva) > `VENCIDA` > `ADOPTADA` > `PENDIENTE`. Una futura dice `PENDIENTE`, pero no se puede
  adoptar (404). Una vencida dice `VENCIDA` aunque su adopción siga habilitada.
- `POST /{id}/adopt`: `CREATE_ADOPTION` (SA, AB, AO; AGENT no). Copia la vigencia. Ya adoptada → 409 `4080`; no vigente → 404 `4073`.
- Revocar (`DELETE` o `PUT active:false`) deshabilita la adopción y despublica sus fichas. Con una ficha publicada e inactiva →
  409 `4077` y no cambia nada. Reactivarla NO rehabilita la adopción (queda `PENDIENTE`).
- Cambiar las fechas de la asignación no cambia las de la adopción ya hecha.

`/api/organism-procedure`
- `POST`, `PUT` y `DELETE`: solo alcance global; con alcance de organismo → 403 `4029` AUNQUE el JWT traiga el permiso (AO y AGENT).
- `POST` y `PUT` exigen una asignación vigente de esa plantilla y organismo → si no, 404 `4073`. Por eso extender una adopción vencida
  pide extender antes la asignación, y rehabilitar una con la asignación revocada pide reactivarla.
- `DELETE` no toca la asignación: vuelve a `PENDIENTE` y el organismo puede adoptarla de nuevo (crea otra adopción).
- El response suma `assignmentId`.

`/api/procedure-template`: con alcance de organismo, lista y detalle solo traen las asignadas vigentes (el resto, 404 `4073`), con
`assignmentId` y `adoptionStatus` (`null` para global). Una adopción cuya asignación venció o se revocó queda sin título para el organismo.

Fichas: publicar con el trámite deshabilitado o fuera de vigencia → 409 `4077`.
Auditoría: entidad nueva `PROCEDURE_TEMPLATE_ASSIGNMENT` (`CREATE`, `UPDATE`, `DELETE`).

**Límite del backend:** ADMIN_BACKOFFICE recibe 403 en `GET /api/organism`: puede asignar por API, pero la UI no puede mostrarle a quién.

## Tramos
### A. Lo existente contra el contrato nuevo
Adopciones: editar, rehabilitar y deshabilitar solo con alcance global además del permiso; textos del `4073` y `4077`; sale "Adoptar
trámite" con plantilla, organismo y fechas (lo reemplaza el tramo B). Publicar una ficha con el trámite fuera de vigencia: no disponible
con motivo, y texto verdadero si el backend lo rechaza. Títulos que el organismo ya no puede leer. Auditoría: la entidad nueva.
Mocks iguales al contrato. `comun.adoptar` asigna y adopta; los e2e 01 a 06 en verde. E2E `07_permisos_adopcion.py`.

### B. Asignaciones
Feature `asignaciones` y pantalla `tramites/asignaciones` (una sola, las acciones cambian según quién opera):
- Backoffice: asignar (plantilla, organismo, vigencia), editar la vigencia, revocar (dice la cascada), reactivar. Filtros por estado y organismo.
- Organismo: ve las suyas y **Adopta** (dice la vigencia que hereda); al terminar, va al trámite del organismo.
- ADMIN_BACKOFFICE sin `READ_ORGANISM`: "Asignar" visible y no disponible, con el motivo. Se habilita solo cuando el backend dé el permiso.
- Detalle de plantilla: sección con los organismos asignados y su estado.
E2E `08_asignaciones.py`.

### C. Cierre
Documentación, `npm run check` completo, todos los e2e y revisión.
