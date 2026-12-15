import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig({
  base: './',
  plugins: [react()],
  optimizeDeps: { include: ['fflate'] },
  build: { outDir: 'dist/clinica', rollupOptions: { input: ['clinica.html', 'administrador.html', 'privacidad.html', 'eliminar-cuenta.html'] } },
})
