import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'

const workspaceRoot = fileURLToPath(new URL('..', import.meta.url))

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwind()],
  server: { proxy: { '/api': `http://localhost:${loadEnv(mode, workspaceRoot, 'PORT').PORT || '4100'}` } },
  optimizeDeps: {
    include: [
      'monaco-editor/esm/vs/editor/editor.api.js',
      'monaco-editor/esm/vs/basic-languages/html/html.contribution.js',
      'monaco-editor/esm/vs/basic-languages/css/css.contribution.js',
      'monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution.js',
    ],
  },
  build: { rollupOptions: { output: { manualChunks(id) {
    const path = id.replaceAll('\\','/')
    if (path.includes('/node_modules/react-dom/') || path.includes('/node_modules/react/') || path.includes('/node_modules/scheduler/')) return 'react-runtime'
  } } } },
}))
