/* Apple public catalog only: authentication and favorites still use Express. */
(function(root){
 const cache=new Map(), pending=new Map(); let lastDirect=0;
 function directSearch(term){
  if(Date.now()-lastDirect<3100)return Promise.reject(Error('Wait a few seconds before searching again.'));
  lastDirect=Date.now();
  return new Promise((resolve,reject)=>{
   const name='musicCatalog_'+Date.now()+'_'+Math.random().toString(36).slice(2);
   const script=document.createElement('script');let timer,finished=false;
   const finish=(error,body)=>{
    if(finished)return;finished=true;clearTimeout(timer);script.remove();
    // A timed-out script may arrive late. Keep a harmless callback briefly.
    root[name]=()=>{};setTimeout(()=>delete root[name],60000);
    if(error)return reject(error);
    if(!Array.isArray(body?.results))return reject(Error('The music catalog returned an invalid response.'));
    const tracks=new Map();
    for(const x of body.results){
     if(!Number.isSafeInteger(x.trackId)||!x.trackName||!x.artistName)continue;
     const id='itunes:'+x.trackId;
     tracks.set(id,{id,title:x.trackName,artist:x.artistName,genre:x.primaryGenreName||'Other',store_url:x.trackViewUrl||'',source:'itunes'});
    }
    resolve({songs:[...tracks.values()],message:'iTunes catalog results. Availability varies by country.'});
   };
   root[name]=body=>finish(null,body);
   script.onerror=()=>finish(Error('Apple’s catalog could not be reached. Try again shortly or use the starter collection.'));
   const params=new URLSearchParams({term,media:'music',entity:'song',country:'US',limit:'50',callback:name});
   script.src='https://itunes.apple.com/search?'+params;script.referrerPolicy='no-referrer';
   timer=setTimeout(()=>finish(Error('Apple’s catalog took too long. Try again or use the starter collection.')),12000);
   document.head.append(script);
  });
 }
 async function request(term){
  try{
   const r=await fetch('/api/search?q='+encodeURIComponent(term),{signal:AbortSignal.timeout(8000)});
   const data=await r.json();
   if(!r.ok){const e=Error(data.error||'Catalog search failed.');e.status=r.status;throw e}
   if(!Array.isArray(data.songs))throw Error('Invalid catalog response.');return data;
  }catch(e){
   // Validation and rate-limit responses should remain visible, without bypass.
   if(e.status&&e.status<500)throw e;
   return directSearch(term);
  }
 }
 root.MusicCatalog={search(term){
  term=term.trim();if(term.length<2||term.length>100)return Promise.reject(Error('Enter between 2 and 100 characters.'));
  const key=term.toLowerCase(), saved=cache.get(key);
  if(saved&&Date.now()-saved.time<300000)return Promise.resolve(saved.data);
  if(pending.has(key))return pending.get(key);
  const task=request(term).then(data=>{if(cache.size>=100)cache.clear();cache.set(key,{time:Date.now(),data});return data}).finally(()=>pending.delete(key));
  pending.set(key,task);return task;
 }};
})(window);
