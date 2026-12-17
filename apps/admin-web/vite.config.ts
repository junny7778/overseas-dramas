import {defineConfig} from 'vite';
import vue from '@vitejs/plugin-vue';
export default defineConfig({plugins:[vue()],optimizeDeps:{exclude:['@drama/contracts']},server:{proxy:{'/admin':{target:process.env.ADMIN_API_PROXY||'http://127.0.0.1:3000',changeOrigin:false}}}});
