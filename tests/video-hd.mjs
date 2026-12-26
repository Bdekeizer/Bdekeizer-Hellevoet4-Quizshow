import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {videoJob} from '../tools/video/ffmpeg.mjs';

const enhance={ai:true,color:true,stabilize:true,deblock:true,fps60:true};
function inputs(t){
  const dir=mkdtempSync(join(tmpdir(),'h4-hd-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const path=join(dir,'fixture.mp4'),output=join(dir,'export.mp4');
  execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=red:s=128x72:r=24:d=0.5',
    '-f','lavfi','-i','color=blue:s=128x72:r=24:d=0.5','-f','lavfi','-i','sine=d=1',
    '-filter_complex','[0:v][1:v]concat=n=2:v=1:a=0[v]','-map','[v]','-map','2:a','-c:v','libx264','-c:a','aac',path]);
  return {path,output,settings:{height:720,enhance}};
}
test('scene-aware export preserves hard cuts, audio and duration with a separate report',async t=>{
  const job=inputs(t);
  const {result,report}=await videoJob(job);
  assert.deepEqual([result.width,result.height,result.fps,result.audioCodec],[1280,720,60,'aac']);
  assert.ok(Math.abs(result.duration-1)<.01);
  assert.deepEqual(report,JSON.parse(readFileSync(job.output+'.json')));
  assert.equal(report.frames,60);
  assert.equal(report.scenes,2);
  assert.equal(report.blackFrames,0);
  assert.ok(report.models.length>0);
  assert.ok(!JSON.stringify(report).includes(job.path));
  const raw=execFileSync('ffmpeg',['-v','error','-i',job.output,'-vf','scale=1:1','-pix_fmt','rgb24','-f','rawvideo','-']);
  for(let i=0;i<60;i++) assert.ok(raw[i*3+(i<30?0:2)]>185,'scene '+i);
});
test('HD reports never overwrite earlier files',async t=>{
  const job=inputs(t);
  writeFileSync(job.output+'.json','behouden');
  await assert.rejects(videoJob(job),/bestaat al/);
  assert.ok(!existsSync(job.output));
  assert.equal(readFileSync(job.output+'.json','utf8'),'behouden');
});
test('HD trim, odd crop, speed, 4K and silent mode do not need model files when AI is off',async t=>{
  const job=inputs(t);
  job.settings={start:.25,end:.75,height:2160,muted:true,speed:2,
    crop:{x:1,y:3,width:112,height:63},enhance:{...enhance,ai:false,fps60:false}};
  const {result,report}=await videoJob(job);
  assert.deepEqual([result.width,result.height,result.fps,result.audio],[3840,2160,48,null]);
  assert.ok(Math.abs(result.duration-.25)<.025);
  assert.deepEqual(report.models,[]);
  assert.equal(report.frames,12);
});
test('HD cancelled before inspection never creates either output',async t=>{
  const job=inputs(t);
  await assert.rejects(videoJob({...job,signal:AbortSignal.abort()}),/gestopt/);
  assert.ok(!existsSync(job.output)&&!existsSync(job.output+'.json'));
});
