import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {renderHD} from './enhance.mjs';
import {writeFile,chmod,link,lstat,mkdtemp,realpath,rm,stat} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {analyseBorders,editPlan,streamInfo} from './recipe.mjs';

const execute=promisify(execFile);
const inputArgs=['-protocol_whitelist','file','-threads','4'];
const ffmpeg=['-v','error','-nostdin','-xerror','-filter_threads','2'];
async function run(program,args,signal){
  try{
    const {stdout}=await execute(program,args,{maxBuffer:2**21,signal,windowsHide:true});
    return stdout;
  }catch(error){
    if(signal?.aborted)throw Error('Bewerking gestopt.');
    if(error.code==='ENOENT')throw Error('Installeer FFmpeg met ffprobe en libx264.');
    throw Error(program+' kan dit bestand of deze bewerking niet verwerken. Controleer de indeling en je FFmpeg-installatie.');
  }
}
async function inspect(input,signal){
  const entries=['stream=index,codec_type,width,height,codec_name,duration,sample_aspect_ratio,avg_frame_rate,r_frame_rate',
    'stream_side_data=rotation','stream_disposition=attached_pic','stream_tags=rotate','format=duration'].join(':');
  const data=await run('ffprobe',['-v','error',...inputArgs,'-show_entries',entries,'-of','json',input],signal);
  return streamInfo(JSON.parse(data));
}
async function detect(input,source,plan,signal){
  const short=plan.length*(source.fps||60)<=2000;
  // Inspect each frame on short clips, and distribute samples over long ones.
  const filters=short?[]:['fps=300/'+plan.length.toFixed(6)];
  filters.push('cropdetect=limit=0.09:round=2:reset=1:skip=0','metadata=mode=print:file=-');
  const meta=await run('ffmpeg',[...ffmpeg,...inputArgs,'-ss',plan.start.toFixed(6),'-t',plan.length.toFixed(6),
    '-i',input,'-map','0:'+source.video,'-an','-vf',filters.join(','),'-frames:v','2001','-f','null','-'],signal);
  const borders=analyseBorders(source,meta);
  if(!short||borders.frames>2000){
    borders.status='sampled';borders.crop=null;
  }
  return borders;
}

async function exportMp4(input,output,source,plan,profile,signal){
  const target=resolve(output);
  if(!target.toLowerCase().endsWith('.mp4'))throw Error('Kies een nieuw .mp4-bestand als uitvoer.');
  const existing=await lstat(target).catch(e=>{if(e.code!=='ENOENT')throw e});
  if(existing)throw Error('Uitvoer bestaat al. Kies een nieuwe naam.');
  const sidecar=target+'.json';
  if(plan.enhance&&await lstat(sidecar).catch(e=>{if(e.code!=='ENOENT')throw e}))
    throw Error('Het controlerapport bestaat al. Kies een nieuwe naam.');
  const temp=await mkdtemp(join(dirname(target),'.h4-video-'));
  const file=join(temp,'video.mp4');
  try{
    const quality=profile==='mobile'?['-crf','23','-maxrate','1600k','-bufsize','2800k']:['-crf','18'];
    const audio=plan.audio?['-map','0:'+source.audio,'-af',plan.audio,'-c:a','aac','-b:a','160k','-ac','2']:['-an'];
    const report=plan.enhance?await renderHD({plan:{...plan,mobile:profile==='mobile'},source,path:input,output:file},signal):null;
    if(!report)await run('ffmpeg',[...ffmpeg,'-n',...inputArgs,'-ss',plan.start.toFixed(6),'-t',plan.length.toFixed(6),
      '-i',input,'-map','0:'+source.video,'-vf',plan.video,...audio,'-map_metadata','-1','-map_chapters','-1',
      '-fps_mode:v','cfr','-r',plan.fps.toFixed(6),'-c:v','libx264','-threads','4','-preset','medium',
      '-profile:v','high','-pix_fmt','yuv420p',...quality,'-movflags','+faststart',file],signal);
    const result=await inspect(file,signal);
    const tolerance=Math.max(0.1,2/plan.fps);
    const invalidAudio=plan.audio
      ?result.audioCodec!=='aac'||!result.audioDuration||Math.abs(result.audioDuration-plan.duration)>0.1
      :result.audio!==null;
    if(result.videoCodec!=='h264'||Math.abs(result.fps-plan.fps)>.01||result.width!==plan.width||result.height!==plan.height||
      invalidAudio||Math.abs(result.duration-plan.duration)>tolerance)
      throw Error('Uitvoercontrole mislukt. Controleer de beeldmaat, speelduur en het geluid.');
    await chmod(file,0o600);
    // Atomic create-if-absent, including if another export finished meanwhile.
    if(report){
      const summary=join(temp,'report.json');
      await writeFile(summary,JSON.stringify(report,null,2),{mode:0o600});
      await link(summary,sidecar);
      try{await link(file,target)}
      catch(e){await rm(sidecar);throw e}
      return {result,report};
    }
    await link(file,target);
    return {result};
  }finally{await rm(temp,{recursive:true,force:true})}
}

export async function videoJob({path,output,settings,autoCrop,detectOnly,profile,signal}){
  const input=await realpath(path);
  if(!(await stat(input)).isFile())throw Error('Kies een lokaal videobestand.');
  const source=await inspect(input,signal);
  let plan=editPlan(source,settings);
  const borders=autoCrop||detectOnly?await detect(input,source,plan,signal):undefined;
  if(!output)return {source,borders};
  if(autoCrop){
    if(!['stable','full'].includes(borders.status))
      throw Error('Geen stabiele beeldrand. Gebruik --inspect --detect en kies zelf een uitsnede.');
    settings={...settings,crop:borders.crop};
    plan=editPlan(source,settings);
  }
  const exported=await exportMp4(input,output,source,plan,profile,signal);
  return {source,borders,...exported};
}
