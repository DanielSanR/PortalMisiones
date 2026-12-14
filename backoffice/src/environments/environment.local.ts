/**
 * Dev server contra el backend LOCAL (Docker, rama `dev` del backend) — `npm run start:local`.
 *
 * - `apiBaseUrl: ''` → same-origin; `proxy.local.cjs` reenvía `/api` a http://localhost:8080 (así el e2e
 *   puede usar la API vía :4200 igual que contra staging).
 * - Todo lo que expone `dev` va en real, incluidas fichas y puntos de atención. REQUIERE el backend local en
 *   `dev` >= `cd1c702`: el historial, el rechazo, la cascada al deshabilitar un trámite, el rol de los usuarios y
 *   `MODERATE_FEEDBACK` no existen antes.
 * - Requiere la base local con todas las migraciones de ese commit (hasta `V2.35`): los permisos salen de ahí, y con
 *   una base anterior varias secciones responden 403 o quedan ocultas.
 */
export const environment = {
  production: false,
  apiUrl: '/api',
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
    // auditoria: /api/audit real → hereda default real. Es el único entorno donde va en real: necesita un backend
    // >= `cd1c702` con `e2e/backend-local/consultas-postgres.patch` aplicado (sin él responde 500 siempre).
    // feedback: /api/procedure-feedback real (backend >= `cd1c702`) → hereda default real.
    // analitica: /api/analytics real → hereda default real. Mismo requisito que auditoria: solo acá, por el mismo parche.
    // Sin backend en ningún entorno:
    // geocodificacion: Nominatim real (externo) → hereda default real.
    dashboard: 'mock',
  } as Partial<Record<string, 'mock' | 'local' | 'prod'>>,
};
