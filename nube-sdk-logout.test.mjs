import test from 'node:test';
import assert from 'node:assert/strict';

const key='dcarela_nube_session_v1';
const store=new Map([[key,JSON.stringify({idToken:'permiso-vencido',refreshToken:'r'.repeat(43),expiresAt:0,user:{uid:'ficticio'}})]]);
globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
globalThis.DCARELA_NUBE_URL='https://fixture.test';

test('cerrar sesión sin permiso vigente envía el token de renovación para poder revocar',async()=>{
  const calls=[];
  globalThis.fetch=async(url,init)=>{
    const path=new URL(url).pathname;
    calls.push({path,body:init.body?JSON.parse(init.body):null,authorization:init.headers.Authorization});
    return path==='/v1/auth/refresh'
      ?Response.json({error:'sin comprobar',code:'offline_session_unverifiable'},{status:503})
      :Response.json({ok:true,offline:true});
  };
  const {logout}=await import('./nube-sdk/core.mjs');
  await logout();
  const sent=calls.find(c=>c.path==='/v1/auth/logout');
  assert.ok(sent,'la salida llega a la entrada');
  assert.equal(sent.body.refreshToken,'r'.repeat(43));
  assert.equal(sent.authorization,'Bearer permiso-vencido');
  assert.equal(store.has(key),false,'el dispositivo olvida la sesión');
});
