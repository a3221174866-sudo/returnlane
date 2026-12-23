import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import handler from './api/intent.mjs'
export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), 'RETURNLANE_'))
  return {
    base: './',
    plugins: [
      react(),
      {
        name: 'local-intent',
        configureServer(s) {
          s.middlewares.use('/api/intent', handler)
        },
      },
    ],
  }
})
