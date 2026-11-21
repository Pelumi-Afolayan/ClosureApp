import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { shellPlugin } from './scripts/pwa-build.js'
import { assertLocalTestConfiguration } from './scripts/local-test-configuration.js'

export default defineConfig(({ mode }) => {
  if (mode === 'community-test') {
    assertLocalTestConfiguration(process.cwd(), loadEnv(mode, process.cwd(), 'VITE_'))
  }
  return { plugins: [react(), shellPlugin()] }
})
