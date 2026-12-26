import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const js=readFileSync(new URL('../apps/web/src/framing.js',import.meta.url),'utf8');
const {widthAt,create}=runInNewContext(js+'\nframing');
test('kijkvragen volgen de rechterrand op het eerste frame van de nieuwe scène',()=>{
  for(const [name,rate,shots] of [
    ['video1.mp4',30000/1001,[[0,458],[20,726],[35,451],[58,488],[112,458]]],
    ['video2.mp4',24000/1001,[[0,449],[11,678],[21,449],[33,540],[44,471],[53,444],[67,490],
      [81,449],[120,491],[132,459],[142,449],[151,476],[160,449],[173,496],[190,449],
      [218,547],[231,609],[246,449],[268,458],[285,449],[299,468],[313,466],[326,830],
      [339,509],[352,460],[367,454],[385,449]]]
  ]){
    for(const [i,[start,width]] of shots.entries()){
      assert.equal(widthAt(name,start/rate,true),width);
      assert.equal(widthAt(name,(start+.95)/rate),width);
      if(i)assert.equal(widthAt(name,(start-1)/rate,true),shots[i-1][1]);
    }
  }
});
test('vraag 8 behoudt beide helften en de overige video’s gebruiken de gewone speler',()=>{
  for(let n=0;n<763;n++)assert.equal(widthAt('video3.mp4',n/60,true),950);
  for(const name of ['intro.mp4','kamp.mp4','41a.mp4','s-50b.mp4','anders.mp4',undefined])
    assert.equal(create(name,{}),null);
});
