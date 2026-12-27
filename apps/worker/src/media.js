/** Authorize against live room state. File names never choose a role or a question. */
export function mayRead(s, role, name) {
  if (!['player','host','display'].includes(role)) return false;
  if (/^team(?:[0-9]|1[0-4])\.webp$/.test(name)) return true;
  if (s.answerPad && role==='player') return false;
  if (name==='intro.mp4') return role!=='player' && s.phase==='LOBBY';
  if (name==='kamp.mp4') return ['BREAK','FINISHED'].includes(s.phase);
  const clip=s.bank.questions[s.index]?.media;
  if (!clip) return false;
  const target=name.replace(/^s-(?=\d\d[ab]\.mp4$)/,'');
  if (role==='player' && /^\d\d[ab]\.mp4$/.test(name)) return false;
  if (['OUTCOME','REVEALED'].includes(s.phase)) return target===(clip.after || clip.before);
  return ['MEDIA','OPEN','PAUSED','CLOSED'].includes(s.phase) && target===clip.before;
}

export function mediaResponse(data,name,request) {
  const size=data.byteLength;
  const headers={
    'Content-Type':name.endsWith('.webp')?'image/webp':'video/mp4',
    'Cache-Control':'private, no-store', 'Accept-Ranges':'bytes',
    'X-Content-Type-Options':'nosniff', 'X-Robots-Tag':'noindex',
    'Cross-Origin-Resource-Policy':'same-origin'
  };
  const range=request.headers.get('Range');
  let first=0,last=size-1;
  if (range) {
    const m=/^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && m[1]) {
      first=Number(m[1]);
      if(m[2])last=Math.min(last,Number(m[2]));
    } else if (m && m[2]) first=Math.max(0,size-Number(m[2]));
    else first=size;
    if (first>last || first>=size) return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+size}});
    headers['Content-Range']='bytes '+first+'-'+last+'/'+size;
  }
  headers['Content-Length']=String(last-first+1);
  const body=request.method==='HEAD'?null:new Uint8Array(data,first,last-first+1);
  return new Response(body,{status:range?206:200,headers});
}
