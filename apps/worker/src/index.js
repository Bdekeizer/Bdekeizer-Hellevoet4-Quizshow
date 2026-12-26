import {mediaResponse} from './media.js';
import {LOCAL} from './private-manifest.js';
import {QuizRoom} from './room.js';
import {randomHex,hash,equal,hostToken,validHost,displayCookie,displayExpiry,cookie,setCookie,sameOrigin,jsonBody} from './security.js';
import {qrSvg} from '../../../vendor/qr.js';
import {PHOTOS} from './private-photos.js';
import {ASSETS} from './ui-assets.js';
export {QuizRoom};
const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}});
const unauthorized=()=>json({error:'NOT_AUTHORIZED'},403);
const wrongMethod=()=>json({error:'METHOD_NOT_ALLOWED'},405);
const security={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' wss:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};

const postOnly=new Set(['join','vote','command','pair','claim']);
const hostOnly=new Set(['command','results','pair']);
const screenOnly=new Set(['qr','media-manifest']);
const roomPattern=/^\/api\/room\/([A-F0-9]{10})\/(join|snapshot|ws|vote|command|results|qr|pair|claim|media-manifest|intro-photos|media\/([a-z0-9-]+\.(?:mp4|webp)))$/;

async function roomRequest(req,env,u,match,hostUntil){
  const [,code,route,name]=match;
  const action=name?'media':route;
  const post=postOnly.has(action);
  if(post?req.method!=='POST':req.method!=='GET'&&!(name&&req.method==='HEAD'))return wrongMethod();
  const stub=env.ROOM.get(env.ROOM.idFromName(code));
  if(action==='intro-photos'){
    const access=await stub.fetch('https://internal/intro-access');
    return access.ok?json({photos:PHOTOS},200,security):access
  }

  // Never accept client-controlled role or expiry headers. A display can only
  // request a read-only projection of the room in which its cookie was issued.
  let role='player',expiresAt=0;
  if(hostOnly.has(action))role='host';
  if(screenOnly.has(action))role='display';
  if(action==='ws'||action==='snapshot'){
    const requested=u.searchParams.get('role');
    if(requested==='host'||requested==='display')role=requested;
  }
  if(role==='host'){
    if(!hostUntil)return unauthorized();
    expiresAt=hostUntil;
  }
  if(role==='display'||name){
    expiresAt=hostUntil||await displayExpiry(req,code,env.HOST_KEY,Date.now());
    if(expiresAt)role='display';
    else if(!name)return unauthorized();
  }
  const headers=new Headers({'x-role':role,'x-expires-at':String(expiresAt)});
  if(role==='player')headers.set('x-player-token',cookie(req,'p_'+code));
  if(action==='join'||action==='claim')headers.set('x-client',await hash(req.headers.get('CF-Connecting-IP')||'local'));
  if(action==='ws'){
    if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'UPGRADE_REQUIRED'},426);
    headers.set('Upgrade','websocket');
  }
  if(name)headers.set('x-media',name);
  const body=post?await req.text():undefined;
  if(body&&body.length>4096)return json({error:'PAYLOAD_TOO_LARGE'},413);
  const endpoint=screenOnly.has(action)?'screen-access':action;
  const response=await stub.fetch('https://internal/'+endpoint,{method:post?'POST':'GET',headers,body});
  if(action==='ws'||!response.ok)return response;
  if(action==='qr'){
    return new Response(qrSvg(u.origin+'/join/'+code),{headers:{'Content-Type':'image/svg+xml','Cache-Control':'no-store',...security}})
  }
  if(action==='media-manifest')return json(LOCAL);
  if(name){
    const data=await env.MEDIA?.get('v2/'+name,'arrayBuffer');
    if(!data)return json({error:'MEDIA_NOT_FOUND'},404);
    return mediaResponse(data,name,req)
  }
  if(action==='claim'){
    const {expiresAt}=await response.json();
    const tv=await displayCookie(code,env.HOST_KEY,expiresAt,Date.now());
    return json({ok:true},200,{'Set-Cookie':tv})
  }
  if(action==='join'){
    const b=await response.json();
    return json({id:b.id},200,{'Set-Cookie':setCookie('p_'+code,b.token,86400)})
  }
  return response
}

export default {async fetch(req,env){
  const u=new URL(req.url),path=u.pathname,now=Date.now(),isPost=req.method==='POST';
  try {
    if(isPost&&!sameOrigin(req))return json({error:'BAD_ORIGIN'},403);
    if(req.headers.get('Upgrade')?.toLowerCase()==='websocket'&&!sameOrigin(req))return json({error:'BAD_ORIGIN'},403);
    if(path==='/api/health')return json({ok:true,version:'0.4.1'});
    if(isPost&&Number(req.headers.get('Content-Length')||0)>4096)return json({error:'PAYLOAD_TOO_LARGE'},413);
    if(path==='/api/logout'&&isPost)return json({ok:true},200,{'Set-Cookie':setCookie('host','',0)});
    if(path==='/api/login'&&isPost){
      const limiter=env.ROOM.get(env.ROOM.idFromName('auth:'+await hash(req.headers.get('CF-Connecting-IP')||'local')));
      const lr=await limiter.fetch('https://internal/limit');
      if(!(await lr.json()).allowed)return json({error:'RATE_LIMIT'},429);
      const b=await jsonBody(req);
      if(typeof b.password!=='string'||!env.HOST_KEY||!equal(await hash(b.password),await hash(env.HOST_KEY)))return unauthorized();
      return json({ok:true},200,{'Set-Cookie':setCookie('host',await hostToken(env.HOST_KEY,now))});
    }
    const token=cookie(req,'host');
    const host=await validHost(token,env.HOST_KEY,now);
    if(path==='/api/host/session')return json({authenticated:host});
    if(path==='/api/host/create'&&isPost){
      if(!host)return unauthorized();
      const b=await jsonBody(req);const code=randomHex(5).toUpperCase();
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://internal/create',{method:'POST',headers:{'x-role':'host'},body:JSON.stringify({code,mode:b.mode})})
    }
    if(path==='/api/host/media'){
      if(!host)return unauthorized();
      return json(LOCAL)
    }
    const match=roomPattern.exec(path);
    if(match)return await roomRequest(req,env,u,match,host?Number(token.split('.')[0]):0);
    if(path.startsWith('/api/'))return json({error:'NOT_FOUND'},404);
    if(req.method!=='GET'&&req.method!=='HEAD')return wrongMethod();
    const asset=ASSETS[path]||((path==='/'||path==='/host'||/^\/(join|play|display)\/[A-F0-9]{10}$/.test(path))?ASSETS['/index.html']:null);
    if(!asset)return new Response('Not found',{status:404,headers:security});
    return new Response(asset.body,{headers:{...security,'Content-Type':asset.type,'Cache-Control':'no-store'}})
  }catch(e){return json({error:e.status?e.message:'INTERNAL_ERROR'},e.status||500)}
}};
