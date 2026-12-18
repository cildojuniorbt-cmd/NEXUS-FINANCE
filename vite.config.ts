import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// base relativa: o mesmo build funciona na raiz (localhost) e numa pasta (ex.: nexusworksdigital.com.br/nexus-finance/)
export default defineConfig({ base: './', plugins: [react()] })