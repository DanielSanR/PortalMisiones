/**
 * Proxy del dev server hacia el backend local en Docker (`npm run start:local`).
 * `BACKEND_LOCAL_URL` cambia el destino (los e2e por tramo usan http://localhost:8081, ver `e2e/backend-local/`).
 */
module.exports = {
  '/api': {
    target: process.env.BACKEND_LOCAL_URL || 'http://localhost:8080',
    secure: false,
    changeOrigin: true,
    logLevel: 'info',
  },
};
