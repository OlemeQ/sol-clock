import { defineConfig } from '@playwright/test';
import base from './playwright.config';
export default defineConfig({...base, use:{...base.use,baseURL:'http://127.0.0.1:4175'},webServer:[{command:'node scripts/local-server.mjs --root dist --port 4175',url:'http://127.0.0.1:4175',reuseExistingServer:false},{command:'npm run preview -- --port 4174 --strictPort --base /sol/',url:'http://127.0.0.1:4174/sol/',reuseExistingServer:true}]});
