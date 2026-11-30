export const songs = [
 ['Snooze','SZA','R&B'],['Damage','H.E.R.','R&B'],['Get You','Daniel Caesar feat. Kali Uchis','R&B'],
 ['Weak','SWV','Old School R&B'],['Can We Talk','Tevin Campbell','Old School R&B'],['On & On','Erykah Badu','Old School R&B'],
 ['Alright','Kendrick Lamar','Hip-Hop/Rap'],['Work It','Missy Elliott','Hip-Hop/Rap'],['Ms. Jackson','Outkast','Hip-Hop/Rap'],
 ['Levitating','Dua Lipa','Pop'],['Espresso','Sabrina Carpenter','Pop'],['Style','Taylor Swift','Pop'],
 ['Dreams','Fleetwood Mac','Rock'],['Everlong','Foo Fighters','Rock'],['Misery Business','Paramore','Rock']
].map(([title,artist,genre],i)=>({id:'demo:'+(i+1),title,artist,genre,source:'demo',store_url:''}));
export function makeSearch(fetcher=fetch){
 const cache=new Map(); let last=0;
 return async term=>{
  const key=term.toLowerCase(), existing=cache.get(key);
  if(existing&&Date.now()-existing.time<300000)return existing.data;
  if(Date.now()-last<3100)throw Object.assign(Error('Wait a few seconds before searching again.'),{status:429});
  last=Date.now();
  const params=new URLSearchParams({term,media:'music',entity:'song',country:'US',limit:'50'});
  const r=await fetcher('https://itunes.apple.com/search?'+params,{signal:AbortSignal.timeout(6000)});
  if(!r.ok)throw Error('Catalog request failed');
  const body=await r.json(), map=new Map();
  for(const x of body.results||[])if(x.trackId&&x.trackName&&x.artistName){
   const id='itunes:'+x.trackId;
   map.set(id,{id,title:x.trackName,artist:x.artistName,genre:x.primaryGenreName||'Other',store_url:x.trackViewUrl||'',source:'itunes'});
  }
  const data={songs:[...map.values()],message:'iTunes catalog results. Availability varies by country.'};
  if(cache.size>100)cache.clear();cache.set(key,{time:Date.now(),data});return data;
 }
}

