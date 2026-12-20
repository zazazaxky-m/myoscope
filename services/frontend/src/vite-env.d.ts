/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Contact for privacy requests, shown in the footer and privacy page (build time, optional). */
  readonly VITE_PRIVACY_CONTACT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
