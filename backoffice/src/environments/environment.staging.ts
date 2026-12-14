/**
 * Dev server contra el backend ONLINE de staging (`npm run start:staging`), sin levantar Docker.
 *
 * - `apiBaseUrl: ''` → las llamadas salen same-origin (`/api/...`) y las reenvía `proxy.staging.cjs` a
 *   https://tramitesmisiones.api.dev.stagemnes.net.ar. Staging no acepta CORS desde localhost y responde
 *   403 a cualquier request con header `Origin`: el proxy lo quita.
 * - Toda la cadena de trámites va en real (etiquetas, plantillas, adopciones, fichas por localidad y puntos de
 *   atención). Fichas y puntos quedan en real por decisión del dueño del producto (no volver a mock).
 * - Requiere backend >= `cd1c702`: el historial, el rechazo, el rol de los usuarios y `MODERATE_FEEDBACK` no existen
 *   antes. NO desplegar ni operar contra uno anterior: ahí deshabilitar un trámite no despublica sus fichas y, al
 *   rehabilitarlo, vuelven solas al portal.
 * - Revisar este archivo en cada deploy de staging (`GET /api-docs` lista los paths).
 */
export const environment = {
  production: false,
  // Base de las rutas mock (mockApiInterceptor): solo `/api/usuarios` sigue mockeado.
  apiUrl: '/api',
  // Same-origin: lo resuelve el proxy del dev server.
  apiBaseUrl: '',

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

  dataSource: 'local' as 'mock' | 'local' | 'prod',
  featureOverrides: {
    // Usuarios: real (GET/POST /api/user y acciones de cuenta, BO-22). No se ofrecen la edición (sin endpoint)
    // ni el borrado definitivo (G-13); `GET /api/user` lista por alcance, con el rol pero sin organismo ni nombre (G-13).
    usuarios: 'local',
    // etiquetas, plantillas, adopciones, fichas-locales y puntos-atencion: reales (heredan el default).
    // Sin backend en ningún entorno:
    // geocodificacion: Nominatim real (externo). La CSP de staging lo bloquea hasta sumar su origen a `connect-src`.
    dashboard: 'mock',
    // Analítica (consultas, búsquedas y opiniones del Inicio): `GET /api/analytics/*` existe (backend >= `cd1c702`) pero en
    // Postgres responde 500 siempre. Pasa a real cuando el backend desplegado incluya el arreglo de
    // `e2e/backend-local/consultas-postgres.patch`. Antes de cambiarlo, confirmar que además registre las visitas en
    // `metric_events` (hoy «Trámites más consultados» vuelve siempre vacío) y que acote por organismo a ADMIN_ORGANIZATION.
    analitica: 'mock',
    // Auditoría: el endpoint existe (`GET /api/audit`, backend >= `cd1c702`) pero en Postgres responde 500 siempre. Pasa
    // a real cuando el backend desplegado incluya el arreglo de `e2e/backend-local/consultas-postgres.patch`. Al
    // cambiarlo: confirmar que su contenedor corre en UTC (`core/utils/hora-del-servidor.utils.ts`).
    auditoria: 'mock',
    // feedback: /api/procedure-feedback real, con la misma fuente que fichas-locales → hereda default real. Con un
    // backend anterior a `cd1c702` queda oculto: no existe el permiso `MODERATE_FEEDBACK`.
  } as Partial<Record<string, 'mock' | 'local' | 'prod'>>,
};
