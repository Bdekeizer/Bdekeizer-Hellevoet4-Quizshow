import {test} from 'node:test';
import assert from 'node:assert/strict';
import {editPlan, analyseBorders, streamInfo} from '../tools/video/recipe.mjs';

const source={width:950,height:250,sar:1,duration:12,fps:25,audio:1};
test('video recipe uses exact pixels and keeps display shape and timing',()=>{
  const plan=editPlan(source,{version:1,start:1,end:10,crop:{x:1,y:0,width:458,height:250},
    speed:1.5,height:720,brightness:1.2,contrast:1.2,saturation:0.6,denoise:true,sharpen:true});
  assert.equal(plan.duration,6);
  assert.equal(plan.width,1320);
  assert.equal(plan.height,720);
  assert.match(plan.video,/crop=458:250:1:0:exact=1/);
  assert.match(plan.video,/scale=1320:720/);
  assert.match(plan.video,/setsar=1/);
  assert.match(plan.audio,/atempo=1.5/);
  assert.equal(editPlan(source,{muted:true}).audio,null);
  assert.equal(editPlan({...source,audio:null},{}).audio,null);
  assert.equal(editPlan({...source,width:720,height:576,sar:16/15},{}).width,768);
});
test('video recipes reject typos, out-of-bounds inputs and arbitrary filter syntax',()=>{
  for(const recipe of [null,[],{version:2},{filter:'video'},{brightness:NaN},{contrast:'1'},
    {speed:0},{speed:'1;movie=test'},{speed:Infinity},{start:-2},{start:12},{start:6,end:3},{end:14},
    {muted:1},{height:361},{start:1,end:1.04},{crop:{x:500,y:0,width:460,height:248}},
    {crop:{x:0,y:0.1,width:16,height:25}},{crop:{x:0,y:0,width:10,height:20,key:3}}]){
    assert.throws(()=>editPlan(source,recipe));
  }
});
test('video input ignores album art and respects quarter-turn metadata',()=>{
  const result=streamInfo({streams:[
    {index:0,codec_type:'video',disposition:{attached_pic:1}},
    {index:1,codec_type:'audio',codec_name:'aac'},
    {index:2,codec_type:'video',width:320,height:240,duration:'4.4',
      side_data_list:[{rotation:-90}],sample_aspect_ratio:'4:3',avg_frame_rate:'25/1'}]});
  assert.deepEqual([result.width,result.height,result.sar,result.video,result.audio],[240,320,0.75,2,1]);
  assert.throws(()=>streamInfo({streams:[{codec_type:'audio'}]}));
});
test('border detection takes the union, withholds automatic removal for dark or variable frames',()=>{
  const frame=(x2,y2=249)=>'frame:0\nlavfi.cropdetect.x1=0\nlavfi.cropdetect.x2='+x2+
    '\nlavfi.cropdetect.y1=0\nlavfi.cropdetect.y2='+y2+'\n';
  assert.deepEqual(analyseBorders(source,frame(457)+frame(458)+frame(457)).crop,
    {x:0,y:0,width:459,height:250});
  const variable=analyseBorders(source,frame(457).repeat(100)+frame(725));
  assert.equal(variable.status,'variable');
  assert.equal(variable.crop,null);
  assert.equal(variable.bounds.width,726);
  assert.equal(analyseBorders(source,frame(0,0).repeat(5)).status,'unknown');
  assert.equal(analyseBorders(source,frame(949).repeat(5)).status,'full');
});
test('HD profiles preserve source timing and validate every enhanced option',()=>{
  const enhance={ai:true,deblock:true,color:true,stabilize:true,fps60:true};
  const hd=editPlan({...source,width:320,height:180,fps:30000/1001},{height:1080,enhance});
  assert.equal(hd.fps,60000/1001);
  assert.equal(hd.duration,12);
  assert.equal(hd.width,1920);
  assert.equal(hd.inputWidth,320);
  assert.match(hd.prepare,/deblock/);
  assert.doesNotMatch(hd.prepare,/scale=1920/);
  for(const opt of [{},true,{...enhance,modelUrl:'test'},{...enhance,ai:'true'}])
    assert.throws(()=>editPlan(source,{enhance:opt}));
  const cropped=editPlan(source,{crop:{x:1,y:2,width:320,height:180},speed:1.5,enhance});
  assert.equal(cropped.inputFps,37.5);
  assert.equal(cropped.fps,60);
  assert.equal(cropped.inputWidth,320);
  assert.equal(cropped.duration,8);
});
