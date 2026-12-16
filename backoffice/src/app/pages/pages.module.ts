import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { AdminLayoutComponent } from '@shared/layouts/admin-layout/admin-layout.component';
import { accessGuard, redirigirAlDialogo, validarDialogoDeLista } from '@core/guards';
import { unsavedChangesGuard } from '@shared/guards/unsaved-changes.guard';
import {
  ASIGNAR_PLANTILLA_ACCESS, CREAR_ETIQUETA_ACCESS, CREAR_FICHA_ACCESS, EDITAR_ASIGNACION_ACCESS, EDITAR_USUARIO_ACCESS,
  ESCRIBIR_ROLES_PERMISOS_ACCESS, LEER_AUDITORIA_ACCESS, LEER_ROLES_PERMISOS_ACCESS, MODERAR_FEEDBACK_ACCESS,
} from '@core/constants/policy-overrides.constants';

const HOME = '/dashboard/home';

/**
 * Autorización de ruta vía `accessGuard` + `data.access` (AccessRule). Se gatea por **permiso** para
 * espejar el `@PreAuthorize hasAuthority(...)` del backend (§4.1/§5); las excepciones que el backend
 * autoriza por rol (Roles/Permisos/Auditoría) o por rol y permiso (Feedback) usan `requireRoles`. La
 * MISMA regla filtra el nav → nav y ruta nunca se desalinean. Usuarios: listar es lectura (READ_USER);
 * crear/editar exigen además lo que el form necesita: rol admin + (`READ_ORGANISM` o un organismo propio en la
 * sesión, que alcanza para asignarlo sin leer el catálogo) — ver
 * `PERMISSION_PREREQUISITES` / `EDITAR_USUARIO_ACCESS` en `policy-overrides.constants.ts`.
 */
// Cada pantalla es su propio chunk (`loadComponent`): entrar a una sección no descarga las otras 44.
// Solo el layout queda en el chunk del módulo, porque envuelve a todas.
const routes: Routes = [
  {
    path: '',
    component: AdminLayoutComponent,
    children: [
      { path: 'home', loadComponent: () => import('./dashboard/home/dashboard.component').then(m => m.DashboardComponent) }, // Home sin trail: el breadcrumb queda solo "Inicio".

      // Rutas del Trámites viejo (mock, retirado en la fase 5): quien las tenga guardadas cae en Plantillas
      // provinciales (si no tiene READ_PROCEDURE, el accessGuard de esa ruta lo manda a home).
      { path: 'tramites', redirectTo: 'tramites/plantillas', pathMatch: 'full' },
      { path: 'tramites/lista', redirectTo: 'tramites/plantillas' },
      { path: 'tramites/nuevo', redirectTo: 'tramites/plantillas' },
      { path: 'tramites/editar/:id', redirectTo: 'tramites/plantillas' },
      { path: 'tramites/detalle/:id', redirectTo: 'tramites/plantillas' },

      // Plantillas provinciales (`/api/procedure-template`, real). Con alcance de organismo, solo las asignadas; permisos `*_PROCEDURE`.
      { path: 'tramites/plantillas', loadComponent: () => import('./tramites/plantillas/list/plantillas-list.component').then(m => m.PlantillasListComponent), canActivate: [accessGuard], data: { access: { permissions: ['READ_PROCEDURE'] }, redirectTo: HOME, breadcrumb: ['Plantillas provinciales'] } },
      { path: 'tramites/plantillas/nueva', loadComponent: () => import('./tramites/plantillas/form/plantilla-form.component').then(m => m.PlantillaFormComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { access: { permissions: ['CREATE_PROCEDURE'] }, redirectTo: HOME, breadcrumb: ['Plantillas provinciales', 'Nueva plantilla'] } },
      { path: 'tramites/plantillas/editar/:id', loadComponent: () => import('./tramites/plantillas/form/plantilla-form.component').then(m => m.PlantillaFormComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { access: { permissions: ['UPDATE_PROCEDURE'] }, redirectTo: HOME, breadcrumb: ['Plantillas provinciales', 'Editar plantilla'] } },
      { path: 'tramites/plantillas/detalle/:id', loadComponent: () => import('./tramites/plantillas/detail/plantilla-detail.component').then(m => m.PlantillaDetailComponent), canActivate: [accessGuard], data: { access: { permissions: ['READ_PROCEDURE'] }, redirectTo: HOME, breadcrumb: ['Plantillas provinciales', 'Detalle'] } },

      // Asignaciones de plantillas a organismos (`/api/procedure-template-assignment`): se leen y se adoptan con `*_ADOPTION`;
      // asignar, editar y revocar exigen además rol. Alta y edición van en diálogo sobre la lista.
      { path: 'tramites/asignaciones', loadComponent: () => import('./tramites/asignaciones/list/asignaciones-list.component').then(m => m.AsignacionesListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: ASIGNAR_PLANTILLA_ACCESS, editar: EDITAR_ASIGNACION_ACCESS })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: { permissions: ['READ_ADOPTION'] }, redirectTo: HOME, breadcrumb: ['Asignaciones'] } },
      { path: 'tramites/asignaciones/nueva', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/tramites/asignaciones', 'nuevo')], children: [], data: { access: ASIGNAR_PLANTILLA_ACCESS, redirectTo: HOME, breadcrumb: ['Asignaciones', 'Asignar plantilla'] } },
      { path: 'tramites/asignaciones/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/tramites/asignaciones', 'editar')], children: [], data: { access: EDITAR_ASIGNACION_ACCESS, redirectTo: HOME, breadcrumb: ['Asignaciones', 'Cambiar vigencia'] } },

      // Trámites del organismo = adopciones (`/api/organism-procedure`). Alcance por organismo en el backend;
      // permisos `*_ADOPTION`. La edición de vigencia vive en el detalle (con aviso de cambios sin guardar) y,
      // como deshabilitar, exige además alcance global (`PERMISSION_PREREQUISITES`).
      { path: 'tramites/adopciones', loadComponent: () => import('./tramites/adopciones/list/adopciones-list.component').then(m => m.AdopcionesListComponent), canActivate: [accessGuard], data: { access: { permissions: ['READ_ADOPTION'] }, redirectTo: HOME, breadcrumb: ['Trámites del organismo'] } },
      { path: 'tramites/adopciones/detalle/:id', loadComponent: () => import('./tramites/adopciones/detail/adopcion-detail.component').then(m => m.AdopcionDetailComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { access: { permissions: ['READ_ADOPTION'] }, redirectTo: HOME, breadcrumb: ['Trámites del organismo', 'Detalle'] } },

      // Fichas por localidad (`/api/organism-procedure-location`). Alcance por organismo en el
      // backend; permisos `*_VARIANT` y `PUBLISH_VARIANT` (workflow, en el detalle y en la tab "En revisión").
      // El alta cuelga de una adopción (`?adopcion=`): CREAR_FICHA_ACCESS = CREATE_VARIANT + READ_ADOPTION.
      { path: 'tramites/fichas', loadComponent: () => import('./tramites/fichas/list/fichas-list.component').then(m => m.FichasListComponent), canActivate: [accessGuard], data: { access: { permissions: ['READ_VARIANT'] }, redirectTo: HOME, breadcrumb: ['Fichas por localidad'] } },
      { path: 'tramites/fichas/nueva', loadComponent: () => import('./tramites/fichas/form/ficha-form.component').then(m => m.FichaFormComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { access: CREAR_FICHA_ACCESS, redirectTo: HOME, breadcrumb: ['Fichas por localidad', 'Nueva ficha'] } },
      { path: 'tramites/fichas/editar/:id', loadComponent: () => import('./tramites/fichas/form/ficha-form.component').then(m => m.FichaFormComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { access: { permissions: ['UPDATE_VARIANT'] }, redirectTo: HOME, breadcrumb: ['Fichas por localidad', 'Editar ficha'] } },
      { path: 'tramites/fichas/detalle/:id', loadComponent: () => import('./tramites/fichas/detail/ficha-detail.component').then(m => m.FichaDetailComponent), canActivate: [accessGuard], data: { access: { permissions: ['READ_VARIANT'] }, redirectTo: HOME, breadcrumb: ['Fichas por localidad', 'Detalle'] } },

      // Organismos + Tipos de Organismo → permiso (de facto solo SUPERADMIN: es el único con esos permisos en el seed)
      { path: 'organismos/lista', loadComponent: () => import('./organismos/list/organismos-list.component').then(m => m.OrganismosListComponent), canActivate: [accessGuard], data: { access: { permissions: ['READ_ORGANISM'] }, redirectTo: HOME, breadcrumb: ['Organismos'] } },
      { path: 'organismos/detalle/:id', loadComponent: () => import('./organismos/detail/organismo-detail.component').then(m => m.OrganismoDetailComponent), canActivate: [accessGuard], data: { access: { permissions: ['READ_ORGANISM'] }, redirectTo: HOME, breadcrumb: ['Organismos', 'Detalle'] } },
      // Alta y edición son la misma ficha (`OrganismoDetailComponent`) en otro modo.
      { path: 'organismos/nuevo', loadComponent: () => import('./organismos/detail/organismo-detail.component').then(m => m.OrganismoDetailComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { modo: 'nuevo', access: { permissions: ['CREATE_ORGANISM'] }, redirectTo: HOME, breadcrumb: ['Organismos', 'Nuevo organismo'] } },
      // Detalle y edición son la misma pantalla en dos modos (comparten membrete y pestañas).
      { path: 'organismos/editar/:id', loadComponent: () => import('./organismos/detail/organismo-detail.component').then(m => m.OrganismoDetailComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { modo: 'editar', access: { permissions: ['UPDATE_ORGANISM'] }, redirectTo: HOME, breadcrumb: ['Organismos', 'Editar'] } },
      { path: 'tipos-organismo/lista', loadComponent: () => import('./tipos-organismo/list/tipos-organismo-list.component').then(m => m.TiposOrganismoListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: 'CREATE_ORGANISM_TYPE', editar: 'UPDATE_ORGANISM_TYPE' })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: { permissions: ['READ_ORGANISM_TYPE'] }, redirectTo: HOME, breadcrumb: ['Tipos de Organismo'] } },
      { path: 'tipos-organismo/nuevo', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/tipos-organismo/lista', 'nuevo')], children: [], data: { access: { permissions: ['CREATE_ORGANISM_TYPE'] }, redirectTo: HOME, breadcrumb: ['Tipos de Organismo', 'Nuevo tipo'] } },
      { path: 'tipos-organismo/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/tipos-organismo/lista', 'editar')], children: [], data: { access: { permissions: ['UPDATE_ORGANISM_TYPE'] }, redirectTo: HOME, breadcrumb: ['Tipos de Organismo', 'Editar tipo'] } },

      // Auditoría → el backend la autoriza por rol (hasRole SUPERADMIN)
      { path: 'auditoria', loadComponent: () => import('./auditoria/list/auditoria-list.component').then(m => m.AuditoriaListComponent), canActivate: [accessGuard], data: { access: LEER_AUDITORIA_ACCESS, redirectTo: HOME, breadcrumb: ['Auditoría'] } },

      // Taxonomía → escrituras por permiso del catálogo (reads públicos; lista visible si tiene alguna escritura)
      { path: 'modalidades/lista', loadComponent: () => import('./modalidades/list/modalidades-list.component').then(m => m.ModalidadesListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: 'CREATE_MODALITY', editar: 'UPDATE_MODALITY' })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: { permissions: ['CREATE_MODALITY', 'UPDATE_MODALITY', 'DELETE_MODALITY'] }, redirectTo: HOME, breadcrumb: ['Modalidades'] } },
      { path: 'modalidades/nuevo', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/modalidades/lista', 'nuevo')], children: [], data: { access: { permissions: ['CREATE_MODALITY'] }, redirectTo: HOME, breadcrumb: ['Modalidades', 'Nueva modalidad'] } },
      { path: 'modalidades/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/modalidades/lista', 'editar')], children: [], data: { access: { permissions: ['UPDATE_MODALITY'] }, redirectTo: HOME, breadcrumb: ['Modalidades', 'Editar modalidad'] } },
      // Etiquetas (`/api/tag`). Alta y edición van en diálogo sobre la lista: `nuevo` y `editar/:id` redirigen a ella.
      { path: 'etiquetas/lista', loadComponent: () => import('./etiquetas/list/etiquetas-list.component').then(m => m.EtiquetasListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: CREAR_ETIQUETA_ACCESS, editar: 'UPDATE_TAG' })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: { permissions: ['READ_TAG'] }, redirectTo: HOME, breadcrumb: ['Etiquetas'] } },
      { path: 'etiquetas/nuevo', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/etiquetas/lista', 'nuevo')], children: [], data: { access: CREAR_ETIQUETA_ACCESS, redirectTo: HOME, breadcrumb: ['Etiquetas', 'Nueva etiqueta'] } },
      { path: 'etiquetas/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/etiquetas/lista', 'editar')], children: [], data: { access: { permissions: ['UPDATE_TAG'] }, redirectTo: HOME, breadcrumb: ['Etiquetas', 'Editar etiqueta'] } },
      { path: 'categorias/lista', loadComponent: () => import('./categorias/list/categorias-list.component').then(m => m.CategoriasListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: 'CREATE_CATEGORY', editar: 'UPDATE_CATEGORY' })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: { permissions: ['CREATE_CATEGORY', 'UPDATE_CATEGORY', 'DELETE_CATEGORY'] }, redirectTo: HOME, breadcrumb: ['Categorías'] } },
      // Alta y edición van en diálogo sobre la lista: estas rutas redirigen a ella pidiendo el diálogo.
      { path: 'categorias/nuevo', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/categorias/lista', 'nuevo')], children: [], data: { access: { permissions: ['CREATE_CATEGORY'] }, redirectTo: HOME, breadcrumb: ['Categorías', 'Nueva categoría'] } },
      { path: 'categorias/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/categorias/lista', 'editar')], children: [], data: { access: { permissions: ['UPDATE_CATEGORY'] }, redirectTo: HOME, breadcrumb: ['Categorías', 'Editar categoría'] } },
      { path: 'destinatarios/lista', loadComponent: () => import('./destinatarios/list/destinatarios-list.component').then(m => m.DestinatariosListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: 'CREATE_RECIPIENT', editar: 'UPDATE_RECIPIENT' })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: { permissions: ['CREATE_RECIPIENT', 'UPDATE_RECIPIENT', 'DELETE_RECIPIENT'] }, redirectTo: HOME, breadcrumb: ['Destinatarios'] } },
      { path: 'destinatarios/nuevo', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/destinatarios/lista', 'nuevo')], children: [], data: { access: { permissions: ['CREATE_RECIPIENT'] }, redirectTo: HOME, breadcrumb: ['Destinatarios', 'Nuevo destinatario'] } },
      { path: 'destinatarios/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/destinatarios/lista', 'editar')], children: [], data: { access: { permissions: ['UPDATE_RECIPIENT'] }, redirectTo: HOME, breadcrumb: ['Destinatarios', 'Editar destinatario'] } },
      { path: 'eventos-de-vida/lista', loadComponent: () => import('./eventos-de-vida/list/eventos-de-vida-list.component').then(m => m.EventosDeVidaListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: 'CREATE_LIFE_EVENT', editar: 'UPDATE_LIFE_EVENT' })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: { permissions: ['CREATE_LIFE_EVENT', 'UPDATE_LIFE_EVENT', 'DELETE_LIFE_EVENT'] }, redirectTo: HOME, breadcrumb: ['Eventos de Vida'] } },
      { path: 'eventos-de-vida/nuevo', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/eventos-de-vida/lista', 'nuevo')], children: [], data: { access: { permissions: ['CREATE_LIFE_EVENT'] }, redirectTo: HOME, breadcrumb: ['Eventos de Vida', 'Nuevo evento'] } },
      { path: 'eventos-de-vida/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/eventos-de-vida/lista', 'editar')], children: [], data: { access: { permissions: ['UPDATE_LIFE_EVENT'] }, redirectTo: HOME, breadcrumb: ['Eventos de Vida', 'Editar evento'] } },

      // Feedback Ciudadano: bandeja de moderación (`/api/procedure-feedback`). El backend exige rol SA/AB y `MODERATE_FEEDBACK`.
      { path: 'feedback', loadComponent: () => import('./feedback/list/feedback-list.component').then(m => m.FeedbackListComponent), canActivate: [accessGuard], data: { access: MODERAR_FEEDBACK_ACCESS, redirectTo: HOME, breadcrumb: ['Feedback Ciudadano'] } },

      // Usuarios: listar = READ_USER (SA/AB/AO). Crear = CREATE_USER + prerrequisitos del form; editar =
      // EDITAR_USUARIO_ACCESS (UPDATE_USER + rol admin + (READ_ORGANISM u organismo propio en la sesión)). Ver policy-overrides.constants.ts.
      { path: 'usuarios/lista', loadComponent: () => import('./usuarios/list/usuarios-list.component').then(m => m.UsuariosListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: 'CREATE_USER', editar: EDITAR_USUARIO_ACCESS })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: { permissions: ['READ_USER'] }, redirectTo: HOME, breadcrumb: ['Usuarios'] } },
      // Alta y edición en diálogo sobre la lista: estas rutas son solo la puerta de entrada y conservan su permiso.
      { path: 'usuarios/nuevo', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/usuarios/lista', 'nuevo')], children: [], data: { access: { permissions: ['CREATE_USER'] }, redirectTo: HOME, breadcrumb: ['Usuarios', 'Nuevo usuario'] } },
      { path: 'usuarios/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/usuarios/lista', 'editar')], children: [], data: { access: EDITAR_USUARIO_ACCESS, redirectTo: HOME, breadcrumb: ['Usuarios', 'Editar usuario'] } },

      // Roles y Permisos → backend autoriza por ROL (hasAnyRole SUPERADMIN/ADMIN_BACKOFFICE, §4.4/§4.5)
      { path: 'roles/lista', loadComponent: () => import('./roles/list/roles-list.component').then(m => m.RolesListComponent), canActivate: [accessGuard], data: { access: LEER_ROLES_PERMISOS_ACCESS, redirectTo: HOME, breadcrumb: ['Roles'] } },
      { path: 'roles/nuevo', loadComponent: () => import('./roles/form/role-form.component').then(m => m.RoleFormComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { access: ESCRIBIR_ROLES_PERMISOS_ACCESS, redirectTo: HOME, breadcrumb: ['Roles', 'Nuevo rol'] } },
      { path: 'roles/editar/:id', loadComponent: () => import('./roles/form/role-form.component').then(m => m.RoleFormComponent), canActivate: [accessGuard], canDeactivate: [unsavedChangesGuard], data: { access: ESCRIBIR_ROLES_PERMISOS_ACCESS, redirectTo: HOME, breadcrumb: ['Roles', 'Editar rol'] } },
      { path: 'permisos/lista', loadComponent: () => import('./permisos/list/permisos-list.component').then(m => m.PermisosListComponent), canActivate: [accessGuard, validarDialogoDeLista({ nuevo: ESCRIBIR_ROLES_PERMISOS_ACCESS, editar: ESCRIBIR_ROLES_PERMISOS_ACCESS })], runGuardsAndResolvers: 'paramsOrQueryParamsChange', data: { access: LEER_ROLES_PERMISOS_ACCESS, redirectTo: HOME, breadcrumb: ['Permisos'] } },
      { path: 'permisos/nuevo', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/permisos/lista', 'nuevo')], children: [], data: { access: ESCRIBIR_ROLES_PERMISOS_ACCESS, redirectTo: HOME, breadcrumb: ['Permisos', 'Nuevo permiso'] } },
      { path: 'permisos/editar/:id', canActivate: [accessGuard, redirigirAlDialogo('/dashboard/permisos/lista', 'editar')], children: [], data: { access: ESCRIBIR_ROLES_PERMISOS_ACCESS, redirectTo: HOME, breadcrumb: ['Permisos', 'Editar permiso'] } },

      // Mi perfil: la cuenta en curso, solo lectura y armada con la sesión. Sin `access`: la ve cualquier sesión.
      { path: 'perfil', loadComponent: () => import('./perfil/detail/mi-perfil-detail.component').then(m => m.MiPerfilDetailComponent), data: { breadcrumb: ['Mi perfil'] } },
      // Preferencias de este navegador (localStorage). Sin `access`: la ve cualquier sesión.
      { path: 'preferencias', loadComponent: () => import('./preferencias/form/preferencias-form.component').then(m => m.PreferenciasFormComponent), data: { breadcrumb: ['Preferencias'] } },

      { path: '', redirectTo: 'home', pathMatch: 'full' },
      // Cualquier /dashboard/* sin match (rutas "bare" tipo /organismos, typos, secciones aún sin
      // pantalla) → home. Evita caer al `**` global que manda a /auth/login estando ya logueado.
      { path: '**', redirectTo: 'home' },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
})
export class PagesModule {}
