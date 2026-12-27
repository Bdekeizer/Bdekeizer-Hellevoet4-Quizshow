const enc=new TextEncoder();
export const randomHex=(n=24)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
export function randomRoomCode(){
  let code='';
  for(;;){
    for(const byte of crypto.getRandomValues(new Uint8Array(16))){
      // Exactly 25 possible byte values per digit. Keep leading zeros.
      if(byte>=250)continue;
      code+=byte%10;
      if(code.length===10)return code;
    }
  }
}
export async function hash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))),x=>x.toString(16).padStart(2,'0')).join('')}
export function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
async function sign(value,secret){const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const buf=await crypto.subtle.sign('HMAC',key,enc.encode(value));return Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('')}
export async function hostToken(secret,now){const data=(now+43200000)+'.'+randomHex();return data+'.'+await sign(data,secret)}
export async function validHost(token,secret,now){if(!token||!secret)return false;const m=/^(\d+)\.([a-f0-9]{48})\.([a-f0-9]{64})$/.exec(token);return !!m&&Number(m[1])>now&&equal(m[3],await sign(m[1]+'.'+m[2],secret))}
export function cookie(req,name){return (req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||''}
export const setCookie=(name,value,maxAge=43200)=>name+'='+value+'; Path=/; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict';
export function sameOrigin(req){return req.headers.get('Origin')===new URL(req.url).origin}
export async function jsonBody(req){const text=await req.text();if(text.length>4096)throw Object.assign(new Error('PAYLOAD_TOO_LARGE'),{status:413});try{const data=JSON.parse(text);if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data}catch{throw Object.assign(new Error('INVALID_JSON'),{status:400})}}

// Bind the TV's capability to its role, room and expiry. It cannot be used as a host cookie.
export async function displayCookie(code,secret,expiresAt,now){
  const payload=expiresAt+'.'+randomHex();
  const token=payload+'.'+await sign('display:'+code+':'+payload,secret);
  const maxAge=Math.max(0,Math.ceil((expiresAt-now)/1000));
  return 'tv_'+code+'='+token+'; Path=/api/room/'+code+'/; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict';
}
export async function displayExpiry(req,code,secret,now){
  if(!secret)return 0;
  const token=cookie(req,'tv_'+code);
  const m=/^(\d{13})\.([a-f0-9]{48})\.([a-f0-9]{64})$/.exec(token);
  if(!m||Number(m[1])<=now)return 0;
  const expected=await sign('display:'+code+':'+m[1]+'.'+m[2],secret);
  return equal(m[3],expected)?Number(m[1]):0;
}

// These are separate capabilities. An invitation creates sandbox rooms only.
// The browser operating a sandbox gets a cookie bound to that single code.
export async function trialPass(scope,secret,until){
  const hex=await sign('trial:'+scope+':'+until,secret);
  const mac=btoa(String.fromCharCode(...hex.match(/../g).map(pair=>parseInt(pair,16))));
  return until+'.'+mac.replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}
export async function trialExpiry(value,scope,secret,now){
  if(typeof value!=='string'||!secret||!/^\d{13}\.[A-Za-z0-9_-]{43}$/.test(value))return 0;
  const until=Number(value.slice(0,13));
  if(until<=now)return 0;
  return equal(value,await trialPass(scope,secret,until))?until:0;
}
