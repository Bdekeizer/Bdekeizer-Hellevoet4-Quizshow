import fs from 'node:fs/promises';
import {demoBank} from './demo-bank.mjs';
const root=new URL('../',import.meta.url);
const assets={};
for(const [file,type] of [['index.html','text/html; charset=utf-8'],['app.js','text/javascript; charset=utf-8'],['styles.css','text/css; charset=utf-8']]){
 assets['/'+file]={type,body:await fs.readFile(new URL('apps/web/src/'+file,root),'utf8')};
}
await fs.writeFile(new URL('apps/worker/src/ui-assets.js',root),'export const ASSETS='+JSON.stringify(assets)+';\n');
const bank=process.argv.includes('--demo')?demoBank:JSON.parse(await fs.readFile(new URL('private-content/quiz.json',root),'utf8'));
await fs.writeFile(new URL('apps/worker/src/private-bank.js',root),'export const BANK='+JSON.stringify(bank)+';\n');
console.log('Built private bank and static assets; never commit them.');

const photos=process.argv.includes('--demo')?[]:JSON.parse(await fs.readFile(new URL('private-content/intro-photos.json',root),'utf8'));
await fs.writeFile(new URL('apps/worker/src/private-photos.js',root),'export const PHOTOS='+JSON.stringify(photos)+';\n');
