import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// The Cloudflare plugin runs the Worker and Durable Objects inside the Vite dev server (workerd),
// so `pnpm dev` serves the app and the sync server from one origin, like production.
export default defineConfig({
  plugins: [react(), cloudflare()],
});
