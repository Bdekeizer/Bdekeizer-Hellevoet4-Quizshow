// Requires local FFmpeg and ffprobe. Fixtures live only in a temporary directory.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cli=fileURLToPath(new URL('../tools/video/index.mjs',import.meta.url));
const run=(...args)=>JSON.parse(execFileSync(process.execPath,[cli,...args],{encoding:'utf8'}));
function fail(expected,...args){
  const job=spawnSync(process.execPath,[cli,...args],{encoding:'utf8'});
  assert.equal(job.status,1);
  assert.match(job.stderr,expected);
  assert.equal(job.stdout,'');
}
function ffmpeg(...args){
  execFileSync('ffmpeg',['-v','error','-nostdin','-filter_threads','2',...args]);
}
function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'h4-test-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return {dir,src:join(dir,'test 1 (origineel).mp4'),out:join(dir,'nieuw.mp4'),recipe:join(dir,'recept.json')};
}
const input=['-f','lavfi','-i','testsrc2=size=128x72:duration=2:rate=25'];
test('synthetic letterbox, recipe with sound, trim, slow playback, colour, dry inspection and faststart',t=>{
  const {src,out,recipe}=setup(t);
  ffmpeg(...input,'-f','lavfi','-i','sine=d=2','-vf','pad=160:96:8:10:black','-c:v','libx264','-c:a','aac',src);
  const {source,borders}=run('--inspect',src,'--detect');
  assert.deepEqual([source.width,source.height,source.audioCodec],[160,96,'aac']);
  assert.deepEqual(borders.crop,{x:8,y:10,width:128,height:72});
  assert.equal(borders.frames,50);
  writeFileSync(recipe,JSON.stringify({version:1,start:0.2,end:1.6,speed:0.5,crop:null,height:0,
    muted:false,brightness:1.1,contrast:0.95,saturation:0.9,denoise:true,sharpen:true}));
  const {result}=run(src,out,'--crop','auto','--recipe',recipe);
  assert.deepEqual([result.width,result.height,result.videoCodec,result.audioCodec],[128,72,'h264','aac']);
  const bytes=readFileSync(out);
  assert.ok(bytes.indexOf('moov')>0&&bytes.indexOf('moov')<bytes.indexOf('mdat'));
  const {streams}=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=duration,nb_frames','-of','json',out]));
  assert.equal(Number(streams[0].nb_frames),35);
  for(const s of streams)assert.ok(Math.abs(Number(s.duration)-2.8)<0.04);
  ffmpeg('-xerror','-i',out,'-f','null','-');
});
test('rotation, crop with odd offsets, mobile export and silent input',t=>{
  const {src,out,dir}=setup(t);
  const rotated=join(dir,'telefoon.mov');
  ffmpeg(...input,'-c:v','libx264',src);
  ffmpeg('-display_rotation:v:0','90','-i',src,'-c','copy',rotated);
  const {source,result}=run(rotated,out,'--crop','1,3,69,115','--profile','mobile','--speed','2');
  assert.deepEqual([source.width,source.height],[72,128]);
  assert.deepEqual([result.width,result.height,result.rotation,result.audio,result.sar],[324,540,0,null,1]);
  assert.ok(Math.abs(result.duration-1)<0.04);
});
test('variable black borders require a manual crop, muting removes the audio stream',t=>{
  const {src,out}=setup(t);
  ffmpeg(...input,'-f','lavfi','-i','sine=d=2','-vf',"drawbox=64:0:64:72:black:fill:enable='gte(t,1)'",
    '-c:v','libx264','-c:a','aac',src);
  assert.equal(run('--inspect',src,'--detect').borders.status,'variable');
  fail(/Geen stabiele beeldrand/,src,out,'--crop','auto');
  const {result}=run(src,out,'--crop','0,0,64,72','--muted');
  assert.deepEqual([result.audioCodec,result.width,result.height],[null,64,72]);
});
test('invalid recipes, malformed crops, existing files and source overwrite are rejected',t=>{
  const {dir,src,out,recipe}=setup(t);
  ffmpeg(...input,'-c:v','libx264',src);
  const before=readFileSync(src);
  writeFileSync(out,'Bestaande inhoud');
  writeFileSync(recipe,'{"version":1,"unknown":true}');
  fail(/Onbekende instelling/,src,out,'--recipe',recipe);
  fail(/uitsnede/,src,out,'--crop','100,0,80,40');
  fail(/getallen/,src,out,'--crop','1,0,80,40;test');
  fail(/bestaat al/,src,out);
  fail(/bestaat al/,src,src);
  assert.deepEqual(readFileSync(src),before);
  assert.equal(readFileSync(out,'utf8'),'Bestaande inhoud');
  assert.equal(readdirSync(dir).length,3);
});
test('a long recording receives suggestions only, limiting detection samples',t=>{
  const {src,out}=setup(t);
  ffmpeg('-f','lavfi','-i','testsrc2=size=64x36:duration=81:rate=25','-vf','pad=128:36:0:0:black','-c:v','libx264',src);
  const {borders}=run('--inspect',src,'--detect');
  assert.equal(borders.status,'sampled');
  assert.equal(borders.crop,null);
  assert.ok(borders.frames>250&&borders.frames<350);
  fail(/Geen stabiele beeldrand/,src,out,'--crop','auto');
});
