import { defineConfig } from 'vite'

export default defineConfig({
    // relative base so the build works both at the domain root and under
    // /PlantsAndSpiders/ on GitHub Pages
    base: './',
    publicDir: 'public',
    server: {
        port: 3000,
        open: false
    },
    build: {
        outDir: 'dist',
        assetsInlineLimit: 0,
        chunkSizeWarningLimit: 1200
    }
})
