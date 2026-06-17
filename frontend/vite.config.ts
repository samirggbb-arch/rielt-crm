import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5001',
        changeOrigin: true,
      },
    },
  },
  preview: {
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:5001',
        changeOrigin: true,
      },
    },
  },
  build: {
    /* PROD-MINIAPP-WEBVIEW-PREMOUNT-CRASH-FIX-1 — Vite 8 defaults to
       `baseline-widely-available` (~Safari 16 / Chrome 107). Telegram in-app
       WebViews (esp. outdated Android System WebView) can be older than that
       baseline, so modern emitted syntax (logical assignment, private fields,
       class static blocks…) can throw a parse/runtime error BEFORE React mounts
       → pure white screen with no ErrorBoundary. Down-level the output to es2018
       so the Mini App boots on old WebView engines. */
    target: 'es2018',
    rollupOptions: {
      output: {
        /* PERF-2: split shared vendor into stable chunks. Order matters
           (react-router-dom before react-dom before react) to avoid
           substring collisions in id matching. Anything else in
           node_modules falls through to Rollup's default chunking. */
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return
          if (id.includes('/node_modules/react-router-dom/') || id.includes('/node_modules/react-router/')) {
            return 'react-vendor'
          }
          if (id.includes('/node_modules/react-dom/') || id.includes('/node_modules/scheduler/')) {
            return 'react-vendor'
          }
          if (id.includes('/node_modules/react/')) {
            return 'react-vendor'
          }
          if (
            id.includes('/node_modules/react-hook-form/') ||
            id.includes('/node_modules/@hookform/') ||
            id.includes('/node_modules/zod/')
          ) {
            return 'forms-vendor'
          }
          if (id.includes('/node_modules/i18next/') || id.includes('/node_modules/react-i18next/')) {
            return 'i18n-vendor'
          }
        },
      },
    },
  },
})
