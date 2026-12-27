import fs from 'node:fs/promises';
import {demoBank} from './demo-bank.mjs';
const root=new URL('../',import.meta.url);
const assets={};
const scripts=['video-controls','framing','editor','trial','night','program','studio-home','studio','show','sync','start','host','board','app'];
const styles=['video-controls','framing','editor','trial','studio-home','presentation','styles','experience','board','quiz-controls','pitch'];
const assetsList=[['index.html','text/html; charset=utf-8'],
  ...scripts.map(f=>[f+'.js','text/javascript; charset=utf-8']),
  ...styles.map(f=>[f+'.css','text/css; charset=utf-8'])];
for(const [file,type] of assetsList){
 assets['/'+file]={type,body:await fs.readFile(new URL('apps/web/src/'+file,root),'utf8')};
}
await fs.writeFile(new URL('apps/worker/src/ui-assets.js',root),'export const ASSETS='+JSON.stringify(assets)+';\n');
const bank=process.argv.includes('--demo')?demoBank:JSON.parse(await fs.readFile(new URL('private-content/quiz.json',root),'utf8'));
if(!process.argv.includes('--demo')){
 for(const q of bank.questions){
  if(q.ordinal>=6&&q.ordinal<=8){
    if(q.media?.before!=='video'+(q.ordinal-5)+'.mp4')throw Error('Missing observation clip '+q.ordinal);
    q.prompt=q.prompt.replace(/^Speel video [1-3] af\s*/i,'');
  }else if(q.ordinal>=41){
    if(q.media?.before!==q.ordinal+'a.mp4'||q.media.after!==q.ordinal+'b.mp4')throw Error('Incorrect VAR pair '+q.ordinal);
    const lines=q.prompt.split('\n');
    if(lines[0].includes('Speel aanloop')){
      q.fixture=lines.shift().split('·')[0].replace(/^Vraag \d+\s*–\s*/,'').trim();
      q.prompt=lines.join('\n').trim();
    }
    const label=q.options.find(o=>o.id===q.correct).label+'.';
    if(q.explanation.startsWith(label+' '+label))q.explanation=q.explanation.slice(label.length+1);
  }
 }
}
const local=process.argv.includes('--demo')?{}:JSON.parse(await fs.readFile(new URL('private-content/local-hashes.json',root),'utf8'));
await fs.writeFile(new URL('apps/worker/src/private-manifest.js',root),'export const LOCAL='+JSON.stringify(local)+';\n');
await fs.writeFile(new URL('apps/worker/src/private-bank.js',root),'export const BANK='+JSON.stringify(bank)+';\n');
console.log('Built private bank and static assets; never commit them.');

const photos=process.argv.includes('--demo')?[]:JSON.parse(await fs.readFile(new URL('private-content/intro-photos.json',root),'utf8'));
await fs.writeFile(new URL('apps/worker/src/private-photos.js',root),'export const PHOTOS='+JSON.stringify(photos)+';\n');
