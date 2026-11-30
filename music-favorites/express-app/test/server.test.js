import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server.js';
import {makeSearch} from '../catalog.js';
const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'test-public',SUPABASE_SERVICE_ROLE_KEY:'test-secret',APP_ORIGIN:'http://localhost:5001'};
function mocks(){
 const rows=[];
 const authFactory=()=>({auth:{
  signInWithPassword:async({email,password})=>password==='wrong'?{error:{message:'Invalid login credentials'}}:{data:{user:{id:email,email},session:{access_token:email,refresh_token:'refresh:'+email,expires_at:Math.floor(Date.now()/1000)+3600}}},
  signUp:async()=>({data:{user:null,session:null}}),
  getUser:async token=>token==='bad'?{error:{message:'invalid'}}:{data:{user:{id:token,email:token}}},
  refreshSession:async()=>({error:{message:'expired'}})
 }});
 const admin={from:table=>{
  assert.equal(table,'music_favorites');let action='select';const conditions=[];
  const query={
   select(){return query},
   delete(){action='delete';return query},
   eq(k,v){conditions.push([k,v]);return query},
   order(){return Promise.resolve({data:rows.filter(r=>conditions.every(([k,v])=>r[k]===v)),error:null})},
   then(resolve,reject){if(action==='delete')for(let i=rows.length-1;i>=0;i--)if(conditions.every(([k,v])=>rows[i][k]===v))rows.splice(i,1);return Promise.resolve({error:null}).then(resolve,reject)},
   insert(row){if(rows.some(r=>r.user_id===row.user_id&&r.track_id===row.track_id))return Promise.resolve({error:{code:'23505'}});rows.push({...row});return Promise.resolve({error:null})}
  };return query
 }};
 return {admin,authFactory,search:async()=>({songs:[],message:'test'})};
}
async function withServer(app,fn){const s=app.listen(0,'127.0.0.1');await new Promise(resolve=>s.once('listening',resolve));try{await fn('http://127.0.0.1:'+s.address().port)}finally{await new Promise(resolve=>s.close(resolve))}}
test('two users, verified ownership, duplicate prevention, reload, logout, and hidden keys',async()=>{
 await withServer(createApp(env,mocks()),async base=>{
  const req=async(path,{method='GET',body,cookie,origin}={})=>{
   const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...(origin?{Origin:origin}:{})},body:body?JSON.stringify(body):undefined});
   return {status:r.status,data:r.headers.get('Content-Type')?.includes('json')?await r.json():await r.text(),cookie:r.headers.get('Set-Cookie')?.split(';')[0]};
  };
  const song={id:'itunes:123',title:'Weak',artist:'SWV',genre:'R&B',user_id:'attacker'};
  assert.equal((await req('/api/favorites')).status,401);
  const a=await req('/api/auth/login',{method:'POST',body:{email:'a@test.com',password:'password'}});
  assert.equal(a.status,200);assert.equal(a.data.user.id,'a@test.com');assert(!JSON.stringify(a.data).includes('access_token'));
  const b=await req('/api/auth/login',{method:'POST',body:{email:'b@test.com',password:'password'}});
  for(let i=0;i<2;i++)assert.equal((await req('/api/favorites',{method:'POST',body:song,cookie:a.cookie})).status,200);
  assert.equal((await req('/api/favorites',{cookie:a.cookie})).data.length,1);
  assert.equal((await req('/api/favorites',{cookie:b.cookie})).data.length,0);
  await req('/api/favorites/itunes%3A123',{method:'DELETE',cookie:b.cookie});
  assert.equal((await req('/api/favorites',{cookie:a.cookie})).data.length,1);
  assert.equal((await req('/api/favorites',{cookie:'music_session=forged'})).status,401);
  assert.equal((await req('/api/favorites',{method:'POST',cookie:a.cookie,body:song,origin:'https://other.example'})).status,403);
  await req('/api/favorites/itunes%3A123',{method:'DELETE',cookie:a.cookie});
  assert.equal((await req('/api/favorites',{cookie:a.cookie})).data.length,0);
  await req('/api/auth/logout',{method:'POST',cookie:a.cookie});
  assert.equal((await req('/api/favorites',{cookie:a.cookie})).status,401);
  for(const p of ['/.env','/server.js','/config.js','/supabase-setup.sql'])assert.equal((await req(p)).status,404);
  assert.equal((await req('/api/auth/login',{method:'POST',body:{email:'a@test.com',password:'wrong'}})).status,400);
  assert((await req('/')).data.includes('Your music. Your space.'));
 });
});
test('missing settings produce a usable page and explicit setup status',async()=>{
 await withServer(createApp({}),async base=>{
  assert.equal((await fetch(base+'/')).status,200);
  assert.deepEqual(await (await fetch(base+'/api/health')).json(),{configured:false});
  assert.equal((await fetch(base+'/api/favorites')).status,503);
 });
});
test('catalog mapping gives stable track IDs and caches repeated terms',async()=>{
 let calls=0;
 const search=makeSearch(async()=>{calls++;return {ok:true,json:async()=>({results:[{trackId:123,trackName:'Weak',artistName:'SWV',primaryGenreName:'R&B'}]})}});
 assert.equal((await search('SWV')).songs[0].id,'itunes:123');await search('swv');assert.equal(calls,1);
 await assert.rejects(()=>search('another'),e=>e.status===429);
});
