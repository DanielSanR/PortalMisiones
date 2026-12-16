export const environment = {
  production: true,
  // Base de las rutas mockeadas.
  apiUrl: 'https://tramitesmisiones.api.dev.stagemnes.net.ar/api',
  apiBaseUrl: 'https://tramitesmisiones.api.dev.stagemnes.net.ar',

  // En prod los guards SIEMPRE validan (sin bypass).
  // Mapa del punto de atención (`shared/components/mapa-ubicacion`) y geocodificación de direcciones
  // (`@features/geocodificacion`). Servicios de OpenStreetMap: respetar su política de uso (atribución visible,
  // sin descargas masivas; Nominatim: una búsqueda por acción explícita, sin autocompletar). En staging/prod la CSP
  // del nginx tiene que permitir estos orígenes (`img-src` para los tiles, `connect-src` para Nominatim); sin eso
  // el mapa avisa que no cargó y quedan las coordenadas a mano. `geocodificacion: null` = sin proveedor ("Ubicar en
  // el mapa" se ve como no disponible).
  mapa: {
    tiles: {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      atribucion: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    },
    geocodificacion: 'https://nominatim.openstreetmap.org/search' as string | null,
  },

  bypassAuthGuards: false,

  // ── Adaptador de fuente de datos (ver migracion_arquitectura.md §3.1) ──
  dataSource: 'prod' as 'mock' | 'local' | 'prod',
  // En prod, lo aún no expuesto por backend permanece mockeado hasta que exista el endpoint.
  // `apiBaseUrl` apunta al host de staging. Toda la cadena de trámites (etiquetas, plantillas, adopciones, fichas
  // por localidad y puntos de atención) va en real.
  // Requiere backend >= `c47c980`: `/api/procedure-template-assignment` no existe antes. NO desplegar contra uno anterior:
  // falla la pantalla Asignaciones y nadie puede adoptar una plantilla. Confirmar la versión del backend en cada deploy.
  // Fichas y puntos quedan en real por decisión del dueño del producto (no volver a mock).
  // ⚠️ Los MockDataSource de los features que acá van por HTTP se EXCLUYEN del build (angular.json →
  // production → fileReplacements → core/mocks/excluded-mock.datasource.ts). Si pasás un feature a 'mock',
  // quitá su reemplazo; si pasás uno a real, agregalo. `npm run check:prod-mocks` (prebuild) lo valida.
  featureOverrides: {
    // Usuarios: real (GET/POST /api/user y acciones de cuenta, BO-22). No se ofrecen la edición (sin endpoint)
    // ni el borrado definitivo (G-13); `GET /api/user` lista por alcance, con el rol pero sin organismo ni nombre (G-13).
    usuarios: 'local',
    // Trámites (PLAN_TRAMITES_API.md §5): cada recurso se activa en su fase.
    // plantillas: /api/procedure-template real → hereda default real.
    // asignaciones: /api/procedure-template-assignment real (backend >= `c47c980`) → hereda default real.
    // adopciones: /api/organism-procedure real → hereda default real.
    // fichas-locales: /api/organism-procedure-location real → hereda default real.
    // puntos-atencion: /api/attention-point real (misma fuente que fichas) → hereda default real.
    // etiquetas: /api/tag real → hereda default real.
    // organismos: /api/organism real (SUPERADMIN) → hereda default real.
    // tipos-organismo: /api/organism-type real (SUPERADMIN) → hereda default real.
    // categorias: /api/category real → hereda default real.
    // destinatarios: /api/recipient real → hereda default real.
    // modalidades: /api/modality real → hereda default real.
    // eventos-de-vida: /api/life-event real → hereda default real.
    // localidades: endpoints públicos reales (/api/department, /api/location) → hereda default real.
    // geocodificacion: Nominatim de OpenStreetMap (externo, `environment.mapa.geocodificacion`) → hereda default real.
    dashboard: 'mock',
    // Analítica (consultas, búsquedas y opiniones del Inicio): `GET /api/analytics/*` existe (backend >= `cd1c702`) pero en
    // Postgres responde 500 siempre. Pasa a real cuando el backend desplegado incluya el arreglo de
    // `e2e/backend-local/consultas-postgres.patch`. Antes de cambiarlo, confirmar que además registre las visitas en
    // `metric_events` (hoy «Trámites más consultados» vuelve siempre vacío) y que acote por organismo a ADMIN_ORGANIZATION.
    // Al cambiarlo, excluir el mock del build (`angular.json` y `core/mocks/excluded-mock.datasource.ts`) y sacarlo de
    // `MOCKS_PERMITIDOS` (`scripts/check-bundle.mjs`).
    analitica: 'mock',
    // Auditoría: el endpoint existe (`GET /api/audit`, backend >= `cd1c702`) pero en Postgres responde 500 siempre. Pasa
    // a real cuando el backend desplegado incluya el arreglo de `e2e/backend-local/consultas-postgres.patch`. Al
    // cambiarlo: confirmar que su contenedor corre en UTC (`core/utils/hora-del-servidor.utils.ts`), excluir el mock
    // del build (`angular.json` y `core/mocks/excluded-mock.datasource.ts`) y sacarlo de `MOCKS_PERMITIDOS`
    // (`scripts/check-bundle.mjs`).
    auditoria: 'mock',
    // feedback: /api/procedure-feedback real, con la misma fuente que fichas-locales → hereda default real. Con un
    // backend anterior a `cd1c702` queda oculto: no existe el permiso `MODERATE_FEEDBACK`.
  } as Partial<Record<string, 'mock' | 'local' | 'prod'>>,
};
