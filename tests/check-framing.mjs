// Local opt-in check. Stream the decoded luminance, retaining at most one frame.
// No pixel data, quiz text, media names or hashes are written to the report.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';
import {videoJob} from '../tools/video/ffmpeg.mjs';

const script=readFileSync(new URL('../apps/web/src/framing.js',import.meta.url),'utf8');
const {widthAt}=runInNewContext(script+'\nframing');
const width=950,height=250;
function rightEdge(frame){
  // Ignore video noise. Require at least 11 lit samples in a column.
  for(let x=width-1;x>=0;x--){
    let count=0;
    for(let i=x;i<frame.length;i+=width)
      if(frame[i]>19 && ++count>10)return x+1;
  }
  return 0;
}
async function check(group,index,count,rate){
  const name='video'+index+'.mp4';
  const file=fileURLToPath(new URL('../private-content/'+group+'/'+name,import.meta.url));
  const {source}=await videoJob({path:file,settings:{}});
  if(index===1&&source.width===1920&&source.height===1080){
    // Full-frame double-rate replacement. Never apply the historical strip measurements.
    const {borders}=await videoJob({path:file,settings:{},detectOnly:true});
    if(Math.abs(source.fps-rate*2)>.001||Math.abs(source.duration-count/rate)>.01||
       borders.status!=='full'||borders.usable!==count*2||borders.frames!==count*2)
      throw Error('Controleer de klok of de beeldranden van de HD-versie.');
    console.log(group+' · vraag 6 · '+borders.frames+' HD-beelden in orde');
    return;
  }
  if(source.width!==width||source.height!==height||Math.abs(source.fps-rate)>.001)
    throw Error('Beeldmaat of framerate gewijzigd');
  const child=spawn('ffmpeg',['-nostdin','-v','error','-protocol_whitelist','file','-i',file,
    '-map','0:v:0','-an','-fps_mode','passthrough','-pix_fmt','gray','-f','rawvideo','-'],
    {stdio:['ignore','pipe','ignore']});
  const done=once(child,'close');
  const frame=Buffer.alloc(width*height);
  let fill=0,n=0,unsafe=0,excess=0;
  for await(const chunk of child.stdout){
    for(let offset=0;offset<chunk.length;){
      const size=chunk.copy(frame,fill,offset);
      offset+=size;fill+=size;
      if(fill!==frame.length)continue;
      fill=0;
      const delta=widthAt(name,n/rate,true)-rightEdge(frame);
      // A few columns of noise or a short fade are normal. Reject a visible
      // loss on either side of the measured edge, even for one frame.
      if(delta < -2)unsafe++;
      if(delta > 20)excess++;
      n++;
    }
  }
  const [code]=await done;
  if(code||fill||n!==count||unsafe||excess)
    throw Error(n+' frames, '+unsafe+' te smal, '+excess+' te breed. Controleer het profiel.');
  console.log(group+' · vraag '+(index+5)+' · '+n+' frames in orde');
}
for(const group of ['online','release']){
  for(const [index,count,rate] of [[1,262,30000/1001],[2,399,24000/1001],[3,763,60]]){
    try{await check(group,index,count,rate)}
    catch(e){
      console.error(group+' · vraag '+(index+5)+' · '+(e.code?'Controleer de bron en FFmpeg.':e.message));
      process.exitCode=1;
    }
  }
}
