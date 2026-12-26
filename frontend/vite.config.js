import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
const target=process.env.BACKEND_URL || 'http://127.0.0.1:8080'
export default defineConfig({
  plugins:[vue()],
  server:{host:'127.0.0.1',port:5173,strictPort:true,proxy:{
    '/contracts':target,'/api':target,'/ws':{target,ws:true},'/actuator':target,'/v3/api-docs':target,'/swagger-ui':target
  }},
})
