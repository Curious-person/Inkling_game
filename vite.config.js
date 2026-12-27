import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The base is the root, because a share link such as /k7tqmz opens the same page
export default defineConfig({ plugins: [react()], base: '/', build: { chunkSizeWarningLimit: 700 } });
