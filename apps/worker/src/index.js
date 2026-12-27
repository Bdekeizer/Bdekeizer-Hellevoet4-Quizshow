import {mediaResponse} from './media.js';
import {LOCAL} from './private-manifest.js';
import {QuizRoom,studioProgram} from './room.js';
import {trialPass,trialExpiry,randomRoomCode,hash,equal,hostToken,validHost,displayCookie,displayExpiry,cookie,setCookie,sameOrigin,jsonBody} from './security.js';
import {qrSvg} from '../../../vendor/qr.js';
import {PHOTOS} from './private-photos.js';
import {ASSETS} from './ui-assets.js';
export {QuizRoom};
const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}});
const unauthorized=()=>json({error:'NOT_AUTHORIZED'},403);
const wrongMethod=()=>json({error:'METHOD_NOT_ALLOWED'},405);
const security={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self' wss:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};

const postOnly=new Set(['join','vote','command','pair','claim']);
const hostOnly=new Set(['command','results','pair','roster']);
const screenOnly=new Set(['qr','media-manifest']);
// Older sessions can still have letters A-F in their links and cookies.
const roomPattern=/^\/api\/room\/([A-F0-9]{10})\/(join|snapshot|ws|vote|command|results|roster|qr|pair|claim|media-manifest|intro-photos|media\/([a-z0-9-]+\.(?:mp4|webp)))$/;

async function createSession(env,settings){
  for(let attempt=1;;attempt++){
    const code=randomRoomCode();
    const result=await env.ROOM.get(env.ROOM.idFromName(code)).fetch('https://internal/create',{
      method:'POST',headers:{'x-role':'host'},body:JSON.stringify({...settings,code})
    });
    if(result.status!==409||attempt===3)return result;
    const conflict=await result.json();
    if(conflict.error!=='ROOM_EXISTS')return json(conflict,409);
  }
}

// Inspect key names only. Playback and content checks stay in the actual player.
const clips=Array.from({length:10},(_,i)=>[i+41+'a.mp4',i+41+'b.mp4']).flat();
const expectedFiles=['intro.mp4','kamp.mp4','video1.mp4','video2.mp4','video3.mp4',
  ...clips,...clips.map(file=>'s-'+file),...Array.from({length:15},(_,i)=>'team'+i+'.webp')];
async function mediaInventory(media){
  const expected=expectedFiles.length,prefix='v2/';
  const pending=new Set(expectedFiles);
  let cursor;
  try{
    do{
      const page=await media.list(cursor?{prefix,cursor}:{prefix});
      for(const {name} of page.keys)if(name.startsWith(prefix))pending.delete(name.slice(prefix.length));
      if(page.list_complete||!pending.size)break;
      if(!page.cursor||page.cursor===cursor)throw Error('Incomplete inventory');
      cursor=page.cursor;
    }while(cursor);
    return {available:true,expected,found:expected-pending.size,missing:[...pending]};
  }catch{
    return {available:false,expected,found:null,missing:[]};
  }
}

const day=86400000;
// Signed invitations can only create a new room of their own kind. Keep the
// existing trial scopes stable so previously issued test links still work.
const invitations={
  test:{cookie:'trial',scope:'',trial:true},
  night:{cookie:'night',scope:'night:',trial:false}
};
async function invitationRequest(req,env,kind,action,host,now){
  const {cookie:prefix,scope,trial}=invitations[kind];
  if(req.method!==(action==='session'?'GET':'POST'))return wrongMethod();
  if(action==='invite'){
    if(!host)return unauthorized();
    const expiresAt=now+30*day;
    return json({invite:await trialPass(scope+'invite',env.HOST_KEY,expiresAt),expiresAt});
  }
  if(action==='access'){
    const {invite}=await jsonBody(req);
    const until=await trialExpiry(invite,scope+'invite',env.HOST_KEY,now);
    if(!until)return unauthorized();
    const ticket=await trialPass(scope+'create',env.HOST_KEY,until);
    return json({ok:true},200,{'Set-Cookie':setCookie(prefix+'_access',ticket,Math.ceil((until-now)/1000))});
  }
  const allowed=host||!!await trialExpiry(cookie(req,prefix+'_access'),scope+'create',env.HOST_KEY,now);
  if(action==='session')return json({allowed});
  if(action!=='start'||!allowed)return unauthorized();
  const client=await hash(req.headers.get('CF-Connecting-IP')||'local');
  const limiter=env.ROOM.get(env.ROOM.idFromName(prefix+'-start:'+client));
  const quota=await limiter.fetch('https://internal/limit');
  if(!(await quota.json()).allowed)return json({error:'RATE_LIMIT'},429);
  const result=await createSession(env,{mode:'individual',studio:true,trial});
  if(!result.ok)return result;
  const {code}=await result.json();
  const pass=await trialPass(scope+'room:'+code,env.HOST_KEY,now+day);
  return json({code},200,{'Set-Cookie':prefix+'_'+code+'='+pass+'; Path=/api/room/'+code+'/; Max-Age=86400; HttpOnly; Secure; SameSite=Strict'});
}

async function roomRequest(req,env,u,match,hostUntil){
  const [,code,route,name]=match;
  const action=name?'media':route;
  const post=postOnly.has(action);
  if(post?req.method!=='POST':req.method!=='GET'&&!(name&&req.method==='HEAD'))return wrongMethod();
  const stub=env.ROOM.get(env.ROOM.idFromName(code));
  if(action==='intro-photos'){
    const expiresAt=hostUntil||await displayExpiry(req,code,env.HOST_KEY,Date.now());
    const access=await stub.fetch('https://internal/intro-access',{headers:{'x-expires-at':String(expiresAt)}});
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
  const trialUntil=hostUntil?0:await trialExpiry(cookie(req,'trial_'+code),'room:'+code,env.HOST_KEY,Date.now());
  const nightUntil=hostUntil||trialUntil?0:await trialExpiry(cookie(req,'night_'+code),'night:room:'+code,env.HOST_KEY,Date.now());
  const presenterUntil=trialUntil||nightUntil;
  if(role==='host'){
    if(!hostUntil&&!(presenterUntil&&['command','roster','results'].includes(action)))return unauthorized();
    expiresAt=hostUntil||presenterUntil;
  }
  if(role==='display'||name){
    expiresAt=hostUntil||presenterUntil||await displayExpiry(req,code,env.HOST_KEY,Date.now());
    if(expiresAt)role='display';
    else if(!name)return unauthorized();
  }
  const headers=new Headers({'x-role':role,'x-expires-at':String(expiresAt)});
  if(trialUntil&&role!=='player')headers.set('x-trial-only','1');
  if(nightUntil&&role!=='player')headers.set('x-night-only','1');
  if(role==='player')headers.set('x-player-token',cookie(req,'p_'+code));
  if(action==='join'||action==='claim')headers.set('x-client',await hash(req.headers.get('CF-Connecting-IP')||'local'));
  if(action==='ws'){
    if(req.headers.get('Upgrade')?.toLowerCase()!=='websocket')return json({error:'UPGRADE_REQUIRED'},426);
    headers.set('Upgrade','websocket');
  }
  if(name){
    headers.set('x-media',name);
    if(req.headers.has('Range'))headers.set('Range',req.headers.get('Range'));
  }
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
    if(response.headers.get('Content-Type')==='video/mp4')
      return req.method==='HEAD'?new Response(null,{status:response.status,headers:response.headers}):response;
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
    if(path==='/api/health')return json({ok:true,version:'0.11.0'});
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
    const invite=/^\/api\/host\/(test|night)-invite$/.exec(path);
    if(invite)return await invitationRequest(req,env,invite[1],'invite',host,now);
    const session=/^\/api\/(test|night)\/(access|session|start)$/.exec(path);
    if(session)return await invitationRequest(req,env,session[1],session[2],host,now);
    if(path==='/api/host/session')return json({
      authenticated:host,canPresent:!!await trialExpiry(cookie(req,'night_access'),'night:create',env.HOST_KEY,now)
    });
    if(path==='/api/host/create'&&isPost){
      if(!host)return unauthorized();
      const {mode,studio,practice}=await jsonBody(req);
      return await createSession(env,{mode,studio,practice});
    }
    if(path==='/api/host/preflight'||path==='/api/host/program'){
      if(!host)return unauthorized();
      if(req.method!=='GET')return wrongMethod();
      return json(path==='/api/host/program'?studioProgram():await mediaInventory(env.MEDIA));
    }
    if(path==='/api/host/media'){
      if(!host)return unauthorized();
      return json(LOCAL)
    }
    const match=roomPattern.exec(path);
    if(match)return await roomRequest(req,env,u,match,host?Number(token.split('.')[0]):0);
    if(path.startsWith('/api/'))return json({error:'NOT_FOUND'},404);
    if(req.method!=='GET'&&req.method!=='HEAD')return wrongMethod();
    const asset=ASSETS[path]||((path==='/'||path==='/host'||path==='/video'||path==='/test'||path==='/avond'||/^\/(test|avond)\/[A-F0-9]{10}$/.test(path)||/^\/(join|play|display)\/[A-F0-9]{10}$/.test(path))?ASSETS['/index.html']:null);
    if(!asset)return new Response('Not found',{status:404,headers:security});
    return new Response(asset.body,{headers:{...security,'Content-Type':asset.type,'Cache-Control':'no-store'}})
  }catch(e){return json({error:e.status?e.message:'INTERNAL_ERROR'},e.status||500)}
}};
