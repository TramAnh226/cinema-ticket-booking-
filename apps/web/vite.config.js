import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 5173,
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /[\\/]node_modules[\\/](?:react|react-dom|scheduler)[\\/]/,
              priority: 60,
            },
            {
              name: 'vendor-router',
              test: /[\\/]node_modules[\\/]react-router[\\/]/,
              priority: 50,
            },
            {
              name: 'vendor-query',
              test: /[\\/]node_modules[\\/]@tanstack[\\/](?:react-query|query-core)[\\/]/,
              priority: 40,
            },
            {
              name: 'vendor-ui',
              test: /[\\/]node_modules[\\/](?:lucide-react|sonner|class-variance-authority|clsx|tailwind-merge)[\\/]/,
              priority: 30,
            },
            {
              name: 'vendor-forms',
              test: /[\\/]node_modules[\\/](?:react-hook-form|@hookform[\\/]resolvers|zod)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor-charts',
              test: /[\\/]node_modules[\\/]recharts[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.js',
  },
});
