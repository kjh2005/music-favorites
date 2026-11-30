import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createApp} from '../../../../../Downloads/Music_Favorites_Search_Confirmation_Fix/express-app/server.js';
const searchCode=readFileSync(new URL('../public/catalog-search.js',import.meta.url),'utf8');
function browser(fetcher, reply){
 let scripts=0,removed=0;const window={};
 const context={window,fetch:fetcher,URLSearchParams,AbortSignal,Date,Math,Map,Promise,Error,
 setTimeout(fn,ms){return {fn,ms}},clearTimeout(){},
 document:{createElement(){return {remove(){removed++}}},head:{append(script){scripts++;const url=new URL(script.src);assert.equal(url.origin,'https://itunes.apple.com');reply(window,url,script)}}}};
 vm.runInNewContext(searchCode,context);return {search:window.MusicCatalog.search,get scripts(){return scripts},get removed(){return removed}};
}
test('Render failure falls back to Apple, deduplicates tracks, caches, and preserves favorite IDs',async()=>{
 let requests=0;
 const b=browser(async()=>{requests++;return {ok:false,status:502,json:async()=>({error:'unavailable'})}},(w,url)=>{
  assert.equal(url.searchParams.get('term'),'SWV');
  w[url.searchParams.get('callback')]({results:[{trackId:123,trackName:'Weak',artistName:'SWV'},{trackId:123,trackName:'Weak',artistName:'SWV'},{}]});
 });
 const data=await b.search('SWV');assert.equal(data.songs.length,1);assert.equal(data.songs[0].id,'itunes:123');
 await b.search('swv');assert.equal(requests,1);assert.equal(b.scripts,1);assert.equal(b.removed,1);
});
test('server success and rate limiting do not launch a fallback; failed fallback rejects',async()=>{
 const b=browser(async()=>({ok:true,json:async()=>({songs:[],message:'OK'})}),()=>assert.fail());
 assert.equal((await b.search('SWV')).message,'OK');assert.equal(b.scripts,0);
 const limited=browser(async()=>({ok:false,status:429,json:async()=>({error:'Wait'})}),()=>assert.fail());
 await assert.rejects(limited.search('SWV'),/Wait/);assert.equal(limited.scripts,0);
 const failed=browser(async()=>{throw Error('Network')},(w,u,s)=>s.onerror());
 await assert.rejects(failed.search('SWV'),/could not be reached/);assert.equal(failed.removed,1);
});
test('confirmation route exists and signup requests the deployed confirmation URL',async()=>{
 let redirect;
 const app=createApp({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test',RENDER_EXTERNAL_URL:'https://music-favorites.onrender.com'}, {admin:{},authFactory:()=>({auth:{signUp:async args=>{redirect=args.options.emailRedirectTo;return {data:{session:null}}}}})});
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const page=await fetch(base+'/auth/confirmed');assert.equal(page.status,200);assert.equal(page.headers.get('referrer-policy'),'no-referrer');assert((await page.text()).includes('history.replaceState'));
  await fetch(base+'/api/auth/signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'test@example.com',password:'testpassword'})});
  assert.equal(redirect,'https://music-favorites.onrender.com/auth/confirmed');
 }finally{await new Promise(r=>server.close(r))}
});
test('confirmation page separates success, expired links, and direct visits and clears tokens',()=>{
 const html=readFileSync(new URL('../public/confirmed.html',import.meta.url),'utf8');
 const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 for(const [hash,expected] of [['#access_token=test&type=signup','Your email is confirmed!'],['#error=access_denied&error_code=otp_expired','This confirmation link could not be used'],['',null]]){
  const elements={};let cleared=false;
  vm.runInNewContext(script,{URLSearchParams,location:{hash,search:'',pathname:'/auth/confirmed'},history:{replaceState(){cleared=true}},document:{getElementById(id){return elements[id]??={}}}});
  assert.equal(elements.title?.textContent??null,expected);assert(cleared);
 }
});
