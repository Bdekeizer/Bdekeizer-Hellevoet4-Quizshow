import {mediaResponse} from './media.js';
import {LOCAL} from './private-manifest.js';
import {QuizRoom} from './room.js';
import {randomHex,hash,equal,hostToken,validHost,cookie,setCookie,sameOrigin,jsonBody} from './security.js';
import {qrSvg} from '../../../vendor/qr.js';
import {PHOTOS} from './private-photos.js';
import {ASSETS} from './ui-assets.js';
export {QuizRoom};
const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}});

const security={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' wss:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
export default {async fetch(req,env){
  const u=new URL(req.url),path=u.pathname,now=Date.now(),isPost=req.method==='POST';
  try {
    if(isPost&&!sameOrigin(req))return json({error:'BAD_ORIGIN'},403);
    if(req.headers.get('Upgrade')?.toLowerCase()==='websocket'&&!sameOrigin(req))return json({error:'BAD_ORIGIN'},403);
    if(path==='/api/health')return json({ok:true,version:'0.2.0'});
    if(path==='/api/login'&&isPost){
      const limiter=env.ROOM.get(env.ROOM.idFromName('auth:'+await hash(req.headers.get('CF-Connecting-IP')||'local')));
      const lr=await limiter.fetch('https://internal/limit');
      if(!(await lr.json()).allowed)return json({error:'RATE_LIMIT'},429);
      const b=await jsonBody(req);
      if(typeof b.password!=='string'||!env.HOST_KEY||!equal(await hash(b.password),await hash(env.HOST_KEY)))return json({error:'NOT_AUTHORIZED'},403);
      return json({ok:true},200,{'Set-Cookie':setCookie('host',await hostToken(env.HOST_KEY,now))});
    }
    if(isPost&&Number(req.headers.get('Content-Length')||0)>4096)return json({error:'PAYLOAD_TOO_LARGE'},413);
    const host=await validHost(cookie(req,'host'),env.HOST_KEY,now);
    if(path==='/api/host/session')return json({authenticated:host});
    if(path==='/api/host/create'&&isPost){
      if(!host)return json({error:'NOT_AUTHORIZED'},403);
      const b=await jsonBody(req);const code=randomHex(5).toUpperCase();
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://internal/create',{method:'POST',headers:{'x-role':'host'},body:JSON.stringify({code,mode:b.mode})})
    }
    if(path==='/api/host/media'){
      if(!host)return json({error:'NOT_AUTHORIZED'},403);
      return json(LOCAL)
    }
    const media=/^\/api\/room\/([A-F0-9]{10})\/media\/([a-z0-9-]+\.(?:mp4|webp))$/.exec(path);
    if(media){
      if(!['GET','HEAD'].includes(req.method))return json({error:'METHOD_NOT_ALLOWED'},405);
      const [,code,name]=media;
      const headers={'x-role':host?'host':'player','x-media':name,'x-player-token':cookie(req,'p_'+code)};
      const check=await env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://internal/media',{headers});
      if(!check.ok)return check;
      const data=await env.MEDIA?.get('v2/'+name,'arrayBuffer');
      if(!data)return json({error:'MEDIA_NOT_FOUND'},404);
      return mediaResponse(data,name,req)
    }
    const photos=/^\/api\/room\/([A-F0-9]{10})\/intro-photos$/.exec(path);
    if(photos){
      if(req.method!=='GET')return json({error:'METHOD_NOT_ALLOWED'},405);
      const access=await env.ROOM.get(env.ROOM.idFromName(photos[1])).fetch('https://internal/intro-access');
      if(!access.ok)return access;
      return json({photos:PHOTOS},200,security)
    }
    const match=/^\/api\/room\/([A-F0-9]{10})\/(join|snapshot|ws|vote|command|results|qr)$/.exec(path);
    if(match){
      const [,code,action]=match;
      const role=['command','results','qr'].includes(action)?'host':u.searchParams.get('role')==='host'?'host':u.searchParams.get('role')==='display'?'display':'player';
      if(action==='qr'){
        if(!host)return json({error:'NOT_AUTHORIZED'},403);
        return new Response(qrSvg(u.origin+'/join/'+code),{headers:{'Content-Type':'image/svg+xml','Cache-Control':'no-store',...security}})
      }
      if(['host','display'].includes(role)&&!host)return json({error:'NOT_AUTHORIZED'},403);
      if(['join','vote','command'].includes(action)&&!isPost)return json({error:'METHOD_NOT_ALLOWED'},405);
      const headers=new Headers();headers.set('x-role',role);headers.set('x-player-token',cookie(req,'p_'+code));
      headers.set('x-client',await hash(req.headers.get('CF-Connecting-IP')||'local'));
      if(action==='ws'){headers.set('Upgrade','websocket')}
      const stub=env.ROOM.get(env.ROOM.idFromName(code));
      const body=isPost?await req.text():undefined;if(body&&body.length>4096)return json({error:'PAYLOAD_TOO_LARGE'},413);
      const response=await stub.fetch('https://internal/'+action,{method:req.method,headers,body});
      if(action==='join'&&response.ok){const b=await response.json();return json({id:b.id},200,{'Set-Cookie':setCookie('p_'+code,b.token,86400)})}
      return response
    }
    if(path.startsWith('/api/'))return json({error:'NOT_FOUND'},404);
    if(req.method!=='GET'&&req.method!=='HEAD')return json({error:'METHOD_NOT_ALLOWED'},405);
    const asset=ASSETS[path]||((path==='/'||path==='/host'||/^\/(join|play|display)\/[A-F0-9]{10}$/.test(path))?ASSETS['/index.html']:null);
    if(!asset)return new Response('Not found',{status:404,headers:security});
    return new Response(asset.body,{headers:{...security,'Content-Type':asset.type,'Cache-Control':'no-store'}})
  }catch(e){return json({error:e.status?e.message:'INTERNAL_ERROR'},e.status||500)}
}};
