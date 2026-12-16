/**
 * Catálogo de permisos atómicos (BACKEND_API_SPEC.md §4.2). Formato `ACCION_RECURSO`.
 * Llegan en el claim del JWT como autoridades sin prefijo `ROLE_` (o en `permissions[]` con el
 * formato nuevo `{ roles[], permissions[] }`, ver `role.utils.ts`).
 *
 * 💥 Migración backend `V2.9` (`d800be0`): los códigos se RENOMBRARON de español a inglés
 * (`CREATE_ORGANISMO`→`CREATE_ORGANISM`, `READ_USUARIO`→`READ_USER`,
 * `VIEW_ANALYTICS_INTELIGENCIA`→`VIEW_ANALYTICS`) y se agregaron los catálogos de taxonomía
 * (categoría/modalidad/evento de vida/destinatario), tipo de organismo y almacenamiento.
 * El backend ahora autoriza por PERMISO (`@PreAuthorize hasAuthority('<código>')`), salvo
 * `/api/role` y `/api/permission` que siguen por ROL (§4.4/§4.5).
 */
export const PERMISSIONS = {
  // Organismo
  CREATE_ORGANISM: 'CREATE_ORGANISM',
  READ_ORGANISM: 'READ_ORGANISM',
  UPDATE_ORGANISM: 'UPDATE_ORGANISM',
  DELETE_ORGANISM: 'DELETE_ORGANISM',
  // Tipo de organismo
  CREATE_ORGANISM_TYPE: 'CREATE_ORGANISM_TYPE',
  READ_ORGANISM_TYPE: 'READ_ORGANISM_TYPE',
  UPDATE_ORGANISM_TYPE: 'UPDATE_ORGANISM_TYPE',
  DELETE_ORGANISM_TYPE: 'DELETE_ORGANISM_TYPE',
  // Usuario
  CREATE_USER: 'CREATE_USER',
  READ_USER: 'READ_USER',
  UPDATE_USER: 'UPDATE_USER',
  DELETE_USER: 'DELETE_USER',
  // Rol
  CREATE_ROLE: 'CREATE_ROLE',
  READ_ROLE: 'READ_ROLE',
  UPDATE_ROLE: 'UPDATE_ROLE',
  DELETE_ROLE: 'DELETE_ROLE',
  // Trámite (plantillas provinciales, `/api/procedure-template`). `READ_PROCEDURE` también lo tiene
  // ADMIN_ORGANIZATION desde `V2.31` (backend `586b670`): ve las que su organismo tiene asignadas.
  CREATE_PROCEDURE: 'CREATE_PROCEDURE',
  READ_PROCEDURE: 'READ_PROCEDURE',
  UPDATE_PROCEDURE: 'UPDATE_PROCEDURE',
  DELETE_PROCEDURE: 'DELETE_PROCEDURE',
  // Variante
  CREATE_VARIANT: 'CREATE_VARIANT',
  READ_VARIANT: 'READ_VARIANT',
  UPDATE_VARIANT: 'UPDATE_VARIANT',
  DELETE_VARIANT: 'DELETE_VARIANT',
  PUBLISH_VARIANT: 'PUBLISH_VARIANT',
  // Adopción de una plantilla por un organismo (`/api/organism-procedure`, V2.20). Asignados desde `V2.28`
  // (R-3): SA, AB y AO, los cuatro; AGENT solo READ y UPDATE (`V2.30`).
  CREATE_ADOPTION: 'CREATE_ADOPTION',
  READ_ADOPTION: 'READ_ADOPTION',
  UPDATE_ADOPTION: 'UPDATE_ADOPTION',
  DELETE_ADOPTION: 'DELETE_ADOPTION',
  // Punto de atención de una ficha por localidad (`/api/attention-point`, V2.23): SA, AB, AO y AGENT
  // (asignados recién desde `V2.28`, R-3).
  CREATE_ATTENTION_POINT: 'CREATE_ATTENTION_POINT',
  READ_ATTENTION_POINT: 'READ_ATTENTION_POINT',
  UPDATE_ATTENTION_POINT: 'UPDATE_ATTENTION_POINT',
  DELETE_ATTENTION_POINT: 'DELETE_ATTENTION_POINT',
  // Taxonomía (genérica; los catálogos concretos usan sus propios permisos abajo)
  CREATE_TAXONOMY: 'CREATE_TAXONOMY',
  READ_TAXONOMY: 'READ_TAXONOMY',
  UPDATE_TAXONOMY: 'UPDATE_TAXONOMY',
  DELETE_TAXONOMY: 'DELETE_TAXONOMY',
  // Etiquetas (PPDT-5.8, V2.24): SA, AB, AO y AGENT (asignados recién desde `V2.28`, R-3).
  CREATE_TAG: 'CREATE_TAG',
  READ_TAG: 'READ_TAG',
  UPDATE_TAG: 'UPDATE_TAG',
  DELETE_TAG: 'DELETE_TAG',
  // Contacto
  CREATE_CONTACT: 'CREATE_CONTACT',
  READ_CONTACT: 'READ_CONTACT',
  UPDATE_CONTACT: 'UPDATE_CONTACT',
  DELETE_CONTACT: 'DELETE_CONTACT',
  // Categoría (sin READ: los GET son públicos)
  CREATE_CATEGORY: 'CREATE_CATEGORY',
  UPDATE_CATEGORY: 'UPDATE_CATEGORY',
  DELETE_CATEGORY: 'DELETE_CATEGORY',
  // Modalidad (sin READ)
  CREATE_MODALITY: 'CREATE_MODALITY',
  UPDATE_MODALITY: 'UPDATE_MODALITY',
  DELETE_MODALITY: 'DELETE_MODALITY',
  // Evento de vida (sin READ)
  CREATE_LIFE_EVENT: 'CREATE_LIFE_EVENT',
  UPDATE_LIFE_EVENT: 'UPDATE_LIFE_EVENT',
  DELETE_LIFE_EVENT: 'DELETE_LIFE_EVENT',
  // Destinatario (sin READ)
  CREATE_RECIPIENT: 'CREATE_RECIPIENT',
  UPDATE_RECIPIENT: 'UPDATE_RECIPIENT',
  DELETE_RECIPIENT: 'DELETE_RECIPIENT',
  // Almacenamiento
  READ_STORAGE: 'READ_STORAGE',
  // Analítica
  VIEW_ANALYTICS: 'VIEW_ANALYTICS',
  // Feedback ciudadano (además exige rol SUPERADMIN o ADMIN_BACKOFFICE: `MODERAR_FEEDBACK_ACCESS`)
  MODERATE_FEEDBACK: 'MODERATE_FEEDBACK',
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
