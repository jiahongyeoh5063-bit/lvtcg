import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 开发时把 /api 代理到本地 API，浏览器看到的是同源请求，和生产环境的反向代理部署方式一致。
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: 'http://localhost:3000', changeOrigin: false },
    },
  },
});
