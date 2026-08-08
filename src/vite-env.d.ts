/// <reference types="vite/client" />
/// <reference types="vite-plugin-electron/electron-env" />

declare namespace NodeJS {
  interface ProcessEnv {
    DIST_ELECTRON: string
    DIST: string
    VITE_PUBLIC: string
    VITE_DEV_SERVER_URL?: string
  }
}
