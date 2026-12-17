/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Modo desarrollo: partidas de prueba con ?save=<nombre> y acceso desde la consola ('true' / 'false'). */
  readonly PUBLIC_DEV_MODE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
