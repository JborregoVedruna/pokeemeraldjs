/**
 * Modo desarrollo (PUBLIC_DEV_MODE en apps/web/.env o en el despliegue): ?save=<nombre> carga las partidas de prueba y
 * la consola tiene acceso a la partida (window.pokejs…). Sin la variable, el de Vite (npm run dev).
 */
export const DEV_MODE = import.meta.env.PUBLIC_DEV_MODE !== undefined ? import.meta.env.PUBLIC_DEV_MODE === 'true' : import.meta.env.DEV;
