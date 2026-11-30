import express from 'express';
import {createClient} from '@supabase/supabase-js';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';
import {songs,makeSearch} from './catalog.js';
const ROOT=path.dirname(fileURLToPath(import.meta.url));
dotenv.config({path:path.join(ROOT,'.env'),quiet:true});
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(url,init={})=>{
 const timeout=AbortSignal.timeout(12000);
 return fetch(url,{...init,signal:init.signal?AbortSignal.any([init.signal,timeout]):timeout});
}}};
function favoritesFailure(error){
 if(['PGRST205','42P01'].includes(error?.code))return 'The music_favorites table is missing. Run supabase-setup.sql in your Supabase SQL Editor, then click Retry favorites.';
 if(error?.code==='PGRST204'||error?.code==='42703')return 'The favorites table columns do not match this app. Check supabase-setup.sql against the table in your Supabase project.';
 if(error?.code==='42501')return 'Supabase denied database access. Check that the server .env uses the service-role/secret key from the same project as music_favorites, then restart Express.';
 if(error?.message==='Invalid API key'||error?.code==='PGRST301')return 'The server database key was rejected. Check SUPABASE_SERVICE_ROLE_KEY and restart Express.';
 return 'Supabase could not load favorites. Check that music_favorites exists in the project from .env and that SUPABASE_SERVICE_ROLE_KEY is that project’s service-role/secret key, then retry.';
}
const asyncRoute=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
function storeUrl(value){try{const u=new URL(value);return u.protocol==='https:'&&['music.apple.com','itunes.apple.com'].includes(u.hostname)?u.href:''}catch{return ''}}

export function createApp(env=process.env, services={}){
 const app=express();app.disable('x-powered-by');
 const configured=!!(env.SUPABASE_URL?.startsWith('https://')&&env.SUPABASE_SERVICE_ROLE_KEY&&!env.SUPABASE_SERVICE_ROLE_KEY.startsWith('YOUR_'));
 const authFactory=services.authFactory||(()=>createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,options));
 // The elevated database client is separate from clients used for password login.
 const admin=services.admin||(configured?createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,options):null);
 const search=services.search||makeSearch();
 const sessions=new Map(), attempts=new Map(), ttl=7*24*60*60*1000;
 const production=env.NODE_ENV==='production', cookieName='music_session';
 const origin=env.APP_ORIGIN||env.RENDER_EXTERNAL_URL||'http://localhost:'+(env.PORT||5001);
 const cookie=(res,id,clear=false)=>res.append('Set-Cookie',cookieName+'='+id+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(clear?0:ttl/1000)+(production?'; Secure':''));
 const sessionId=req=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 const trimSessions=()=>{for(const [id,s] of sessions)if(Date.now()-s.created>ttl)sessions.delete(id)};
 app.use(express.json({limit:'12kb'}));
 app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');next()});
 app.use((req,res,next)=>{
  if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin&&req.headers.origin!==origin)return res.status(403).json({error:'Open the app at '+origin+' and try again.'});
  next();
 });
 const needsConfig=(req,res,next)=>configured?next():res.status(503).json({error:'Fill in the Supabase URL and service-role key in the server .env file, then restart npm start.'});
 function createSession(req,res,data){
  trimSessions();const old=sessionId(req);if(old)sessions.delete(old);
  if(sessions.size>=1000)throw Object.assign(Error('Demo session capacity reached. Restart the server.'),{status:503});
  const id=randomBytes(32).toString('hex');sessions.set(id,{created:Date.now(),tokens:data.session,refreshing:null});cookie(res,id);
  return {id:data.user.id,email:data.user.email};
 }
 const requireUser=asyncRoute(async(req,res,next)=>{
  const id=sessionId(req), entry=id&&sessions.get(id);
  if(!entry||Date.now()-entry.created>ttl){if(id)sessions.delete(id);cookie(res,'',true);return res.status(401).json({error:'Please log in.'})}
  const auth=authFactory().auth;
  if(entry.tokens.expires_at&&entry.tokens.expires_at*1000<Date.now()+60000){
   if(!entry.refreshing)entry.refreshing=auth.refreshSession({refresh_token:entry.tokens.refresh_token}).finally(()=>{entry.refreshing=null});
   const {data,error}=await entry.refreshing;
   if(error||!data.session){sessions.delete(id);cookie(res,'',true);return res.status(401).json({error:'Your session expired. Log in again.'})}
   entry.tokens=data.session;
  }
  // Verify the identity with Supabase; never trust user_id from browser input.
  const {data,error}=await auth.getUser(entry.tokens.access_token);
  if(error||!data.user){sessions.delete(id);cookie(res,'',true);return res.status(401).json({error:'Please log in again.'})}
  req.musicUser=data.user;next();
 });
 const loginLimit=(req,res,next)=>{
  const now=Date.now();for(const [ip,x] of attempts)if(now-x.start>60000)attempts.delete(ip);
  const item=attempts.get(req.ip)||{start:now,count:0};item.count++;attempts.set(req.ip,item);
  if(item.count>12)return res.status(429).json({error:'Too many login attempts. Wait a minute.'});next();
 };
 app.get('/api/health',(req,res)=>res.json({configured}));
 app.get('/api/songs',(req,res)=>res.json(songs));
 app.get('/api/search',asyncRoute(async(req,res)=>{
  const q=typeof req.query.q==='string'?req.query.q.trim():'';
  if(q.length<2||q.length>100)return res.status(400).json({error:'Enter between 2 and 100 characters.'});
  try{res.json(await search(q))}catch(e){console.warn('Catalog search failed:',e.status||e.cause?.code||e.name); res.status(e.status||502).json({error:e.status?e.message:'The music catalog is unavailable. Try again or use the starter collection.'})}
 }));
 for(const [route,signup] of [['login',false],['signup',true]])app.post('/api/auth/'+route,needsConfig,loginLimit,asyncRoute(async(req,res)=>{
  const email=typeof req.body?.email==='string'?req.body.email.trim():'';
  const password=typeof req.body?.password==='string'?req.body.password:'';
  if(!email.includes('@')||email.length>254||password.length<1||password.length>500)return res.status(400).json({error:'Enter an email and password.'});
  const auth=authFactory().auth;
  const result=signup?await auth.signUp({email,password,options:{emailRedirectTo:origin.replace(/\/$/,'')+'/auth/confirmed'}}):await auth.signInWithPassword({email,password});
  if(result.error)return res.status(400).json({error:result.error.message});
  const {data}=result;
  if(!data.session)return res.json({user:null,confirmationRequired:true});
  res.json({user:createSession(req,res,data),confirmationRequired:false});
 }));
 app.get('/api/auth/session',needsConfig,requireUser,(req,res)=>res.json({user:{id:req.musicUser.id,email:req.musicUser.email}}));
 app.post('/api/auth/logout',(req,res)=>{const id=sessionId(req);if(id)sessions.delete(id);cookie(res,'',true);res.json({ok:true})});
 app.get('/api/favorites',needsConfig,requireUser,asyncRoute(async(req,res)=>{
  const {data,error}=await admin.from('music_favorites').select('track_id,title,artist,genre,store_url,created_at').eq('user_id',req.musicUser.id).order('created_at',{ascending:false});
  if(error)throw Object.assign(Error(favoritesFailure(error)),{status:502});
  res.json(data.map(x=>({id:x.track_id,title:x.title,artist:x.artist,genre:x.genre,store_url:x.store_url})));
 }));
 app.post('/api/favorites',needsConfig,requireUser,asyncRoute(async(req,res)=>{
  const s=req.body;
  if(!s||typeof s.id!=='string'||!(/^(demo|itunes):\d+$/.test(s.id))||s.id.length>150||typeof s.title!=='string'||!s.title.trim()||s.title.length>1000||typeof s.artist!=='string'||!s.artist.trim()||s.artist.length>1000||typeof s.genre!=='string'||s.genre.length>200)return res.status(400).json({error:'Invalid song information.'});
  const {error}=await admin.from('music_favorites').insert({user_id:req.musicUser.id,track_id:s.id,title:s.title,artist:s.artist,genre:s.genre,store_url:storeUrl(s.store_url)});
  if(error&&error.code!=='23505')throw Object.assign(Error('Could not save this favorite. Check the table setup.'),{status:502});
  res.json({ok:true});
 }));
 app.delete('/api/favorites/:id',needsConfig,requireUser,asyncRoute(async(req,res)=>{
  const id=req.params.id;if(!/^(demo|itunes):\d+$/.test(id)||id.length>150)return res.status(400).json({error:'Invalid track ID.'});
  const {error}=await admin.from('music_favorites').delete().eq('user_id',req.musicUser.id).eq('track_id',id);
  if(error)throw Object.assign(Error('Could not remove the favorite.'),{status:502});res.json({ok:true});
 }));
 // Only this directory is served. .env, server.js and SQL are outside public/.
 app.get('/auth/confirmed',(req,res)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});res.sendFile(path.join(ROOT,'public','confirmed.html'))});
 app.use(express.static(path.join(ROOT,'public'),{dotfiles:'deny'}));
 app.use((req,res)=>res.status(404).json({error:'Not found'}));
 app.use((err,req,res,next)=>res.status(err.status||500).json({error:err.status?err.message:'Server request failed. Check your configuration and try again.'}));
 return app;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||5001);createApp().listen(port,'0.0.0.0',()=>console.log('Music Favorites: '+(process.env.APP_ORIGIN||'http://localhost:'+port)));
}
