import { mkdirSync, copyFileSync, cpSync } from 'node:fs';
mkdirSync('dist/server',{recursive:true});
mkdirSync('dist/.openai',{recursive:true});
copyFileSync('worker.mjs','dist/server/index.js');
copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');
cpSync('drizzle','dist/drizzle',{recursive:true});
