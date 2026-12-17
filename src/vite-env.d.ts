/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public address for the Methodology link. */
  readonly VITE_METHODOLOGY_URL?: string;
  /** Public address for the User Guide link. */
  readonly VITE_USER_GUIDE_URL?: string;
  /** Optional replacement for the OIT vector tile service address. */
  readonly VITE_OIT_VECTOR_BASEMAP_URL?: string;
  /** Optional replacement for the OIT dynamic map service address. */
  readonly VITE_OIT_RASTER_BASEMAP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
