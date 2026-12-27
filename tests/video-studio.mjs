import {test} from 'node:test';
import assert from 'node:assert/strict';
import {request} from 'node:http';
import {dirname} from 'node:path';
import {existsSync} from 'node:fs';
import {readFile,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {startStudio} from '../tools/video/studio.mjs';

const settings={version:1,height:1080,enhance:{ai:true,deblock:true,color:true,stabilize:true,fps60:true}};
const sample=Buffer.from('000000106674797069736f6d00000000','hex');
async function open(t,job){
  const studio=await startStudio(job);
  t.after(studio.close);
  const {origin,hash}=new URL(studio.url);
  const headers={origin,'content-type':'application/octet-stream',
    'x-h4-token':hash.slice(1),'x-h4-recipe':JSON.stringify(settings)};
  const send=(change={},data=sample,signal)=>fetch(origin+'/export',{
    method:'POST',headers:{...headers,...change},body:data,signal
  });
  return {origin,headers,send};
}

test('loopback serves editor only and enforces host, origin and token',async t=>{
  const {origin,headers,send}=await open(t,()=>assert.fail('onverwacht exportverzoek'));
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  for(const path of ['/','/styles.css','/editor.js','/editor.css','/bridge.js']){
    const page=await fetch(origin+path);
    assert.equal(page.status,200);
    assert.ok(!page.headers.has('access-control-allow-origin'));
    assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.ok(!(await page.text()).includes(headers['x-h4-token']));
  }
  for(const path of ['/package.json','/host','/api/room','/export']){
    assert.equal((await fetch(origin+path)).status,404);
  }
  assert.equal((await send({'x-h4-token':''})).status,403);
  assert.equal((await send({'x-h4-token':'a'.repeat(43)})).status,403);
  assert.equal((await send({origin:'null'})).status,403);
  assert.equal((await send({origin:'https://example.org'})).status,403);
  const status=await new Promise((resolve,reject)=>{
    request(origin,{headers:{host:'example.org'}},res=>resolve(res.statusCode)).on('error',reject).end();
  });
  assert.equal(status,403);
});

test('rejects invalid input without starting a job',async t=>{
  let called=false;
  const {origin,headers,send}=await open(t,()=>{called=true});
  for(const json of ['{','{}','[]',JSON.stringify({...settings,speed:5}),
    JSON.stringify({...settings,output:'test'}),JSON.stringify({...settings,enhance:{ai:true}})]){
    assert.equal((await send({'x-h4-recipe':json})).status,400);
  }
  assert.equal((await send({'content-type':'text/plain'})).status,415);
  assert.equal((await send({},Buffer.from('not a video'))).status,415);
  const status=await new Promise((resolve,reject)=>{
    request(origin+'/export',{method:'POST',headers:{...headers,'content-length':512*1024**2+1}},
      res=>resolve(res.statusCode)).on('error',reject).end();
  });
  assert.equal(status,413);
  assert.equal(called,false);
});

test('returns MP4 with summary, excludes paths, removes temporary files',async t=>{
  let folder;
  const {send}=await open(t,async ({path,output,settings:recipe})=>{
    folder=dirname(path);
    assert.deepEqual(recipe,settings);
    assert.deepEqual(await readFile(path),sample);
    await writeFile(output,sample);
    await writeFile(output+'.json','{}');
    return {report:{version:1,frames:25,models:['FSRCNN_x2'],warnings:['Scène één'],
      path,extra:'x'.repeat(10240)}};
  });
  const result=await send();
  assert.equal(result.status,200);
  assert.equal(result.headers.get('content-type'),'video/mp4');
  const summary=JSON.parse(Buffer.from(result.headers.get('x-h4-report'),'base64'));
  assert.deepEqual(summary,{version:1,frames:25,models:['FSRCNN_x2'],warnings:['Scène één']});
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),sample);
  await cleaned(folder);
});

async function cleaned(folder){
  assert.ok(folder);
  for(let i=0;i<80&&existsSync(folder);i++)await delay(25);
  assert.equal(existsSync(folder),false);
}

test('one render at a time, disconnect cancels and cleans up',async t=>{
  const controller=new AbortController();
  const started=Promise.withResolvers();
  let folder,aborted=false;
  const {send}=await open(t,async ({path,signal})=>{
    folder=dirname(path);
    started.resolve();
    await new Promise(resolve=>signal.addEventListener('abort',resolve,{once:true}));
    aborted=true;
    throw Error('cancelled');
  });
  const request=send({},sample,controller.signal);
  await started.promise;
  assert.equal((await send()).status,409);
  controller.abort();
  await assert.rejects(request,{name:'AbortError'});
  await cleaned(folder);
  assert.ok(aborted);
});

test('failure leaves no private files and no error details',async t=>{
  let folder;
  const {send}=await open(t,({path})=>{
    folder=dirname(path);
    throw Error('confidential '+path);
  });
  const res=await send();
  assert.equal(res.status,422);
  assert.doesNotMatch(await res.text(),/confidential|h4-video/);
  await cleaned(folder);
});
