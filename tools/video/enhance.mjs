import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {once} from 'node:events';

const script=fileURLToPath(new URL('./hd/render.py',import.meta.url));
export async function renderHD(job,signal){
  if(job.plan.inputWidth*job.plan.inputHeight>16_777_216||job.plan.duration*job.plan.inputFps>216000)
    throw Error('Kies voor HD een korter fragment of een kleinere uitsnede.');
  const env={...process.env,OPENBLAS_NUM_THREADS:'1',OMP_NUM_THREADS:'1',MKL_NUM_THREADS:'1'};
  const child=spawn('python3',['-B',script],{signal,env,stdio:['pipe','pipe','pipe']});
  let result='',errors='';
  child.stdout.on('data',chunk=>{if(result.length<65536)result+=chunk});
  child.stderr.on('data',chunk=>{if(errors.length<4096)errors+=chunk});
  child.stdin.on('error',()=>{ /* report child exit below */ });
  const done=once(child,'close');
  child.stdin.end(JSON.stringify(job));
  let code;
  try{[code]=await done}
  catch(error){
    if(signal?.aborted)throw Error('Bewerking gestopt.');
    if(error.code==='ENOENT')throw Error('Installeer Python 3.11 of hoger voor HD-export.');
    throw Error('Kan de lokale HD-export niet starten.');
  }
  if(code===3)throw Error('Controleer de AI-modellen met python3 tools/video/hd/models.py --install');
  if(code!==0){
    if(errors.includes('ModuleNotFoundError'))
      throw Error('Installeer de lokale videopakketten met python3 -m pip install -r tools/video/hd/requirements.txt');
    throw Error('HD-export mislukt. Controleer de bron, vrije schijfruimte en FFmpeg-installatie.');
  }
  const report=JSON.parse(result);
  if(!report?.frames||report.version!==1)throw Error('Onvolledige uitvoercontrole.');
  return report;
}
