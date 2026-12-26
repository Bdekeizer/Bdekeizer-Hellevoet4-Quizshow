/** Check the private TV reserve before building. Never log the full private manifest. */
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
const base=new URL('../private-content/',import.meta.url);
const clips=['intro.mp4','kamp.mp4','video1.mp4','video2.mp4','video3.mp4'];
for(let i=41;i<=50;i++)clips.push(i+'a.mp4',i+'b.mp4');
const manifest={};
for(const name of clips){
  const bytes=await fs.readFile(new URL('release/'+name,base));
  if(bytes.subarray(4,8).toString()!=='ftyp'||bytes.length<1024)throw Error('Invalid MP4: '+name);
  manifest[name]={sha:createHash('sha256').update(bytes).digest('hex'),size:bytes.length};
}
await fs.writeFile(new URL('local-hashes.json',base),JSON.stringify(manifest));
console.log('Verified '+clips.length+' local MP4 containers and generated private checksums.');
