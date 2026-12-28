import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      dedupe: ['react', 'react-dom', 'scheduler'],
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'recharts',
        '@vis.gl/react-google-maps',
        'three',
        'three/examples/jsm/controls/OrbitControls.js',
        'three/examples/jsm/environments/RoomEnvironment.js',
        'dompurify',
        'canvas-confetti',
      ],
    },
    server: {
      // HMR is disabled in AI Studio cloud preview environment
      hmr: false,
      ws: false as const,
      watch: null,
    },
    build: {
      chunkSizeWarningLimit: 700,
      rolldownOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes("node_modules/react/") ||
              id.includes("node_modules/react-dom/") ||
              id.includes("node_modules/scheduler/")
            ) {
              return "vendor-react";
            }
            if (id.includes("node_modules/motion/") || id.includes("node_modules/framer-motion/")) {
              return "vendor-motion";
            }
            if (id.includes("node_modules/three/")) return "vendor-three";
            if (id.includes("node_modules/recharts/") || id.includes("node_modules/d3-")) return "vendor-charts";
            if (id.includes("node_modules/firebase/")) return "vendor-firebase";
            if (id.includes("node_modules/lucide-react/")) return "vendor-icons";
            return undefined;
          },
        },
      },
    },
  };
});
