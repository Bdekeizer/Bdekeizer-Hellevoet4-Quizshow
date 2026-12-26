const enc=new TextEncoder();
export const randomHex=(n=24)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
export async function hash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value))),x=>x.toString(16).padStart(2,'0')).join('')}
export function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
async function sign(value,secret){const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);const buf=await crypto.subtle.sign('HMAC',key,enc.encode(value));return Array.from(new Uint8Array(buf),x=>x.toString(16).padStart(2,'0')).join('')}
export async function hostToken(secret,now){const data=(now+43200000)+'.'+randomHex();return data+'.'+await sign(data,secret)}
export async function validHost(token,secret,now){if(!token||!secret)return false;const m=/^(\d+)\.([a-f0-9]{48})\.([a-f0-9]{64})$/.exec(token);return !!m&&Number(m[1])>now&&equal(m[3],await sign(m[1]+'.'+m[2],secret))}
export function cookie(req,name){return (req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(name+'='))?.slice(name.length+1)||''}
export const setCookie=(name,value,maxAge=43200)=>name+'='+value+'; Path=/; Max-Age='+maxAge+'; HttpOnly; Secure; SameSite=Strict';
export function sameOrigin(req){return req.headers.get('Origin')===new URL(req.url).origin}
export async function jsonBody(req){const text=await req.text();if(text.length>4096)throw Object.assign(new Error('PAYLOAD_TOO_LARGE'),{status:413});try{const data=JSON.parse(text);if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data}catch{throw Object.assign(new Error('INVALID_JSON'),{status:400})}}
