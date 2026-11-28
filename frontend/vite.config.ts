// FILE: vite.config.js

import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { quasar, transformAssetUrls } from "@quasar/vite-plugin";
import path from 'path'
import wails from "@wailsio/runtime/plugins/vite";

// https://vitejs.dev/config/
export default defineConfig({
  server:{
    port: Number(process.env.WAILS_VITE_PORT) || 9245,
    strictPort: true,
    host: "127.0.0.1"

  },

  resolve:{
    alias:{
         '~': path.resolve(__dirname, './src'),
         '#': path.resolve(__dirname, './')
     
  }},
  plugins: [
    vue({
      template: { transformAssetUrls },
    }),
wails("./bindings"),
    // @quasar/plugin-vite options list:
    // https://github.com/quasarframework/quasar/blob/dev/vite-plugin/index.d.ts
    quasar({
      sassVariables: fileURLToPath(
        new URL("./src/quasar-variables.sass", import.meta.url),
      ),
    }),
  ],
});
