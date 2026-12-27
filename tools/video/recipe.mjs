// The browser uses pixel coordinates after phone rotation. FFmpeg applies that
// same rotation before filtering. The encoder writes square pixels afterwards.
const defaults={version:1,start:0,end:null,crop:null,speed:1,brightness:1,
  contrast:1,saturation:1,height:0,muted:false,denoise:false,sharpen:false,enhance:null};
const ratio=text=>{
  const [a,b]=String(text).split(/[/:]/).map(Number);
  return a>0&&b>0&&Number.isFinite(a/b)?a/b:0;
};
function check(valid,message){if(!valid)throw Error(message)}
function fields(value,keys){
  check(value&&typeof value==='object'&&!Array.isArray(value),'Verwacht een JSON-object.');
  check(Object.keys(value).every(key=>Object.hasOwn(keys,key)),'Onbekende instelling in het recept.');
}

export function streamInfo({streams=[],format={}}){
  const v=streams.find(s=>s.codec_type==='video'&&!s.disposition?.attached_pic);
  const a=streams.find(s=>s.codec_type==='audio');
  check(v&&v.width>0&&v.height>0,'Geen leesbaar videobeeld gevonden.');
  const rotation=Number(v.side_data_list?.find(s=>s.rotation!=null)?.rotation??v.tags?.rotate??0);
  check(rotation%90===0,'Alleen draaiingen van 90, 180 of 270 graden worden ondersteund.');
  const swap=rotation%180!==0;
  const sar=ratio(v.sample_aspect_ratio)||1;
  const duration=Number(v.duration)||Number(format.duration);
  check(Number.isFinite(duration)&&duration>0,'Geen geldige speelduur gevonden.');
  return {video:v.index,audio:a?.index??null,videoCodec:v.codec_name,audioCodec:a?.codec_name??null,
    width:swap?v.height:v.width,height:swap?v.width:v.height,sar:swap?1/sar:sar,rotation,
    fps:ratio(v.avg_frame_rate)||ratio(v.r_frame_rate),duration,audioDuration:Number(a?.duration)||null};
}

// Conservative union of inclusive x1..x2/y1..y2. Treat a large change on even
// one frame as a reason to require a human decision.
export function analyseBorders(source,metadata){
  const frames=metadata.split(/^frame:/m).slice(1);
  const edges=frames.map(frame=>Object.fromEntries(
    Array.from(frame.matchAll(/^lavfi\.cropdetect\.([xy][12])=(-?\d+)/gm),m=>[m[1],Number(m[2])])
  )).filter(({x1,x2,y1,y2})=>x1>=0&&y1>=0&&x1<x2&&y1<y2&&x2<source.width&&y2<source.height);
  const report={status:'unknown',frames:frames.length,usable:edges.length,bounds:null,crop:null};
  if(edges.length<3||edges.length<frames.length*0.85)return report;
  const min=k=>Math.min(...edges.map(e=>e[k])),max=k=>Math.max(...edges.map(e=>e[k]));
  const x=min('x1'),y=min('y1'),width=max('x2')-x+1,height=max('y2')-y+1;
  report.bounds={x,y,width,height};
  if(['x1','x2','y1','y2'].some(k=>max(k)-min(k)>2)){
    report.status='variable';
  }else if(width===source.width&&height===source.height){
    report.status='full';
  }else{
    report.status='stable';report.crop=report.bounds;
  }
  return report;
}

function colours({brightness,contrast,saturation}){
  if(brightness===1&&contrast===1&&saturation===1)return [];
  // Match brightness(), contrast(), saturate() in the preview, in that order.
  const filters=['format=rgb24'];
  if(brightness!==1||contrast!==1){
    const expr='(clip(val*'+brightness+'\\,0\\,255)-127.5)*'+contrast+'+127.5';
    filters.push('lutrgb=r='+expr+':g='+expr+':b='+expr);
  }
  if(saturation!==1){
    const mix=[0.213,0.715,0.072].flatMap((_,i,weights)=>
      weights.map((w,j)=>((1-saturation)*w+(i===j?saturation:0)).toFixed(6)).concat(0));
    filters.push('colorchannelmixer='+mix.join(':'));
  }
  return filters;
}

export function editPlan(source,recipe){
  fields(recipe,defaults);
  const settings={...defaults,...recipe};
  const {start,end,speed,crop,muted,height:target,enhance}=settings;
  if(enhance!==null){
    const choices={ai:true,deblock:true,stabilize:true,color:true,fps60:true};
    fields(enhance,choices);
    for(const key of Object.keys(choices))
      check(typeof enhance[key]==='boolean', 'Controleer de opties voor HD-export.');
  }
  check(settings.version===1,'Gebruik versie 1 van het recept.');
  for(const key of ['muted','denoise','sharpen'])check(typeof settings[key]==='boolean',key+' moet true of false zijn.');
  for(const key of ['brightness','contrast','saturation','speed']){
    check(Number.isFinite(settings[key])&&settings[key]>=(key==='speed'?0.5:0)&&settings[key]<=2,
      'Waarde van '+key+' buiten bereik.');
  }
  check([0,540,720,1080,2160].includes(target),'Kies hoogte 0, 540, 720, 1080 of 2160.');
  check(Number.isFinite(start)&&start>=0&&start<source.duration,'Ongeldige begintijd.');
  check(end===null||(Number.isFinite(end)&&end>start&&end<=source.duration+0.1),'Ongeldige eindtijd.');
  const length=Math.min(end??source.duration,source.duration)-start;
  check(length>=0.1-1e-6,'Kies een fragment van minstens 0,1 seconde.');
  const duration=length/speed;
  const inputFps=Math.min(120,(source.fps||25)*speed);
  const ntsc=[15000/1001,24000/1001,30000/1001,60000/1001].some(v=>Math.abs(v-inputFps)<.001);
  const fps=enhance?.fps60 ? (ntsc ? 60000/1001 : 60) : inputFps;
  const filters=[];
  if(crop!==null){
    fields(crop,{x:0,y:0,width:0,height:0});
    const {x,y,width,height}=crop;
    check([x,y,width,height].every(Number.isSafeInteger)&&x>=0&&y>=0&&width>=2&&height>=2&&
      x+width<=source.width&&y+height<=source.height,'De uitsnede past niet in de bron.');
    filters.push('crop='+[width,height,x,y].join(':')+':exact=1');
  }
  const input=crop??source;
  const even=v=>Math.max(2,2*Math.round(v/2));
  const height=target||even(input.height);
  const width=even(height*input.width*source.sar/input.height);
  check(width<=8192&&height<=8192&&width*height<=33554432,'Uitvoer te groot. Kies een lagere hoogte.');
  if(speed!==1)filters.push('settb=AVTB','setpts=PTS/'+speed);
  if(enhance?.deblock)filters.push('deblock=filter=weak:block=8:alpha=.065:beta=.035:gamma=.035:delta=.035');
  if(settings.denoise)filters.push('hqdn3d=1.5:1.5:3:3');
  filters.push(...colours(settings));
  const prepare=[...filters,'fps='+inputFps.toFixed(8)+':start_time=0:round=near'].join(',');
  filters.push('scale='+width+':'+height+':flags=lanczos','setsar=1','format=yuv420p');
  if(settings.sharpen)filters.push('unsharp=5:5:0.45:5:5:0');
  // Keep the relative start of the audio, including any silence at the cut.
  const seconds=duration.toFixed(6);
  const audio=muted||source.audio===null?null:
    ['aresample=48000:async=1:first_pts=0','atempo='+speed,'apad=whole_dur='+seconds,'atrim=duration='+seconds].join(',');
  if(enhance){
    check(input.width*input.height<=33554432&&input.width<=8192&&input.height<=8192,
      'Maak eerst een kleinere uitsnede voor HD-export.');
    return {start,length,duration,width,height,fps,inputFps,inputWidth:input.width,inputHeight:input.height,
      prepare,enhance,sharpen:settings.sharpen,audio};
  }
  return {start,length,duration,width,height,fps,video:filters.join(','),audio};
}
