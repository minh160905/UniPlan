import { defineConfig } from 'vite';

const proxy = { '/api': { target: 'http://127.0.0.1:' + (process.env.UNIPLAN_PORT || 3000) } };
export default defineConfig({ server: { proxy }, preview: { proxy } });
