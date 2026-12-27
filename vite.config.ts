import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          // Normalize Windows backslashes so path checks work cross-platform
          const p = id.replace(/\\/g, '/');
          if (p.includes('/node_modules/react/') || p.includes('/node_modules/react-dom/') || p.includes('/node_modules/scheduler/')) return 'vendor-react';
          if (p.includes('/node_modules/framer-motion/') || p.includes('/node_modules/motion-dom/') || p.includes('/node_modules/motion-utils/')) return 'vendor-motion';
          if (p.includes('/node_modules/i18next') || p.includes('/node_modules/react-i18next')) return 'vendor-i18n';
          if (p.includes('/node_modules/lucide-react/')) return 'vendor-icons';
          // Analytics must be checked before the generic firebase match so it stays in its own lazy chunk
          if (p.includes('/node_modules/firebase/analytics') || p.includes('/node_modules/@firebase/analytics')) return 'vendor-firebase-analytics';
          if (p.includes('/node_modules/firebase/') || p.includes('/node_modules/@firebase/')) return 'vendor-firebase';
          if (p.includes('/src/features/giftedPrep/content/he/reading.json')) return 'prep-reading';
          return undefined;
        },
      },
    },
  },
})
