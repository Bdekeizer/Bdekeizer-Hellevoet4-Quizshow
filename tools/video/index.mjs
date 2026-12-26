import {parseArgs} from 'node:util';
import {readFile,stat} from 'node:fs/promises';
import {videoJob} from './ffmpeg.mjs';

const help=`Videostudio • Hellevoet 4

  npm run video -- --inspect bron.mov [--detect]
  npm run video -- bron.mov nieuw.mp4 [--recipe bewerking.json] [opties]

  --start en --end in seconden
  --crop x,y,breedte,hoogte of --crop auto
  --speed 0.5–2    --muted    --denoise    --sharpen
  --brightness 0–2    --contrast 0–2    --saturation 0–2
  --enhance    --profile standard|premium|ultra|native|mobile|tv|4k    --height 0|540|720|1080|2160

Zie tools/video/README.md voor het recept en de uitvoercontrole.`;

const numbers=['start','end','speed','height','brightness','contrast','saturation'];
const flags=['help','inspect','detect','muted','denoise','sharpen','enhance'];
const options=Object.fromEntries([...numbers,...flags,'recipe','crop','profile'].map(k=>
  [k,{type:flags.includes(k)?'boolean':'string'}]));
function number(value){
  if(!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value))throw Error('Gebruik getallen met een punt als decimaalteken.');
  return Number(value);
}
async function main(signal){
  const {values:v,positionals}=parseArgs({options,allowPositionals:true});
  if(v.help){console.log(help);return}
  if(positionals.length!==(v.inspect?1:2)||v.detect&&!v.inspect||v.inspect&&v.crop)
    throw Error('Controleer de bestandsnamen en opties. Bekijk --help.');
  const [path,output]=positionals;
  let settings={};
  if(v.recipe!==undefined){
    const info=await stat(v.recipe);
    if(!info.isFile()||info.size>65536)throw Error('Kies een receptbestand tot 64 kB.');
    try{settings=JSON.parse(await readFile(v.recipe,'utf8'))}catch{throw Error('Ongeldige JSON in recept.')}
    if(settings?.version!==1)throw Error('Gebruik versie 1 van het recept.');
  }
  const profile=v.profile??'native',profiles={standard:720,premium:1080,ultra:2160,native:0,mobile:540,tv:1080,'4k':2160};
  if(!Object.hasOwn(profiles,profile))throw Error('Onbekend profiel.');
  if(v.profile!==undefined)settings.height=profiles[profile];
  for(const key of numbers)if(v[key]!==undefined)settings[key]=number(v[key]);
  for(const key of ['muted','denoise','sharpen'])if(v[key])settings[key]=true;
  if(v.enhance)settings.enhance={ai:true,deblock:true,color:true,stabilize:true,fps60:true};
  if(v.crop!==undefined){
    if(v.crop==='auto')settings.crop=null;
    else{
      const pixels=v.crop.split(',').map(number);
      if(pixels.length!==4)throw Error('Gebruik --crop x,y,breedte,hoogte.');
      const [x,y,width,height]=pixels;
      settings.crop={x,y,width,height};
    }
  }
  const result=await videoJob({path,output,settings,profile,signal,autoCrop:v.crop==='auto',detectOnly:v.detect});
  console.log(JSON.stringify(result,null,2));
}
const controller=new AbortController();
for(const name of ['SIGINT','SIGTERM'])process.once(name,()=>controller.abort());
main(controller.signal).catch(e=>{
  const message=e.code?.startsWith('ERR_PARSE_ARGS')?'Onbekende of onvolledige optie. Bekijk --help.':
    e.code?'Controleer de lokale bestanden, vrije ruimte en schrijfrechten ('+e.code+').':e.message;
  console.error(message);process.exitCode=1;
});
