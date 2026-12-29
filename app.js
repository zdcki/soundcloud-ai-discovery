const $=id=>document.getElementById(id);
const TRACK_KEY='radar-tracks',FOUND_KEY='radar-found',VOTE_KEY='radar-query-votes',MODE_KEY='radar-mode';
const FEED_KEY='radar-dynamic-feed-v6',FEED_TIME_KEY='radar-dynamic-feed-time-v6',FEEDBACK_KEY='radar-dynamic-feedback-v1',FEED_PAGE_KEY='radar-dynamic-feed-page-v6',SC_MATCH_KEY='radar-soundcloud-matches-v4';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function readStore(key,fallback){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v??fallback}catch{return fallback}}
function listify(value){
 if(Array.isArray(value))return value.map(x=>String(x).trim()).filter(Boolean);
 if(typeof value!=='string')return [];
 const raw=value.trim();
 if(!raw)return [];
 if(raw.startsWith('[')){
  try{const parsed=JSON.parse(raw);if(Array.isArray(parsed))return parsed.map(x=>String(x).trim()).filter(Boolean)}catch{}
 }
 return raw.split(/[;,|]/).map(x=>x.trim()).filter(Boolean);
}
function migrateTrack(t){
 const tags=listify(t.tags||t.tag_list||t.track?.tags||t.track?.tag_list);
 return{
  title:String(t.title||t.track_title||t.name||''),
  uploader:String(t.uploader||t.artist||t.username||t.user?.username||''),
  credit:String(t.credit||t.credited_artist||''),
  url:String(t.url||t.permalink_url||''),
  trackId:String(t.trackId||t.track_id||''),
  genre:String(t.genre||t.track?.genre||''),
  mood:String(t.mood||t.track?.mood||''),
  tags,
  description:String(t.description||t.track?.description||''),
  rating:t.rating||''
 };
}
let tracks=readStore(TRACK_KEY,[]).map(migrateTrack).filter(t=>t.title||t.uploader);
let found=readStore(FOUND_KEY,[]);
let votes=readStore(VOTE_KEY,{});
let mode=readStore(MODE_KEY,'balanced');
let feed=readStore(FEED_KEY,[]);
let feedUpdated=Number(localStorage.getItem(FEED_TIME_KEY)||0);
let feedPage=Number(localStorage.getItem(FEED_PAGE_KEY)||0);
let feedback=readStore(FEEDBACK_KEY,{});
let scMatches=readStore(SC_MATCH_KEY,{});
let scResolvingIds=new Set();
let scErrors={};
let feedLoading=false;
let visibleFeedCount=12;
const markerDefs=[
{id:'remix',label:'Ремиксы / flip',re:/\bremix\b|\bflip\b/i},
{id:'mylancore',label:'Mylancore',re:/mylancore/i},
{id:'slowed',label:'Slowed',re:/slowed/i},
{id:'hoodtrap',label:'Hoodtrap',re:/hoodtrap/i},
{id:'jerk',label:'Jerk',re:/\bjerk\b/i},
{id:'melancore',label:'Melancore',re:/melancore/i},
{id:'cover',label:'Cover',re:/\bcover\b/i},
{id:'mashup',label:'Mashup',re:/mashup/i},
{id:'alt',label:'Alt version',re:/\balt(?:ernate)?\s*ver\b/i}
];
function parseCSV(input){
 const text=input.replace(/^\uFEFF/,'');const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'){if(text[i+1]==='"'){field+='"';i++}else quoted=false}else field+=ch}else if(ch==='"')quoted=true;else if(ch===','){row.push(field);field=''}else if(ch==='\n'){row.push(field);rows.push(row);row=[];field=''}else if(ch!=='\r')field+=ch}
 if(field.length||row.length){row.push(field);rows.push(row)}
 const headers=(rows.shift()||[]).map(x=>x.trim().toLowerCase());
 return rows.filter(r=>r.some(x=>x.trim())).map(r=>{const o={};headers.forEach((h,i)=>o[h]=(r[i]||'').trim());return o});
}
function normaliseRows(data){
 if(!Array.isArray(data))data=data.collection||data.tracks||data.likes||data.items||data.data||[];
 return data.map(x=>migrateTrack({title:x.title||x.track_title||x.name||x.track?.title||'',uploader:x.uploader||x.artist||x.username||x.user?.username||x.track?.user?.username||'',credit:x.credited_artist||x.credit||'',url:x.permalink_url||x.url||x.track?.permalink_url||'',trackId:x.track_id||x.id||x.track?.id||'',genre:x.genre||x.track?.genre||'',mood:x.mood||x.track?.mood||'',tags:x.tags||x.tag_list||x.track?.tags||x.track?.tag_list||[],description:x.description||x.track?.description||''})).filter(t=>t.title||t.uploader);
}
function uniqueTracks(list){
 const seen=new Set(),out=[];
 list.forEach(t=>{const key=t.trackId?'id:'+t.trackId:t.url?'url:'+t.url.split('?')[0]:'text:'+t.title.toLowerCase()+'|'+t.uploader.toLowerCase();if(!seen.has(key)){seen.add(key);out.push(t)}});
 return{tracks:out,duplicates:list.length-out.length};
}
function save(){localStorage.setItem(TRACK_KEY,JSON.stringify(tracks));localStorage.setItem(FOUND_KEY,JSON.stringify(found));localStorage.setItem(VOTE_KEY,JSON.stringify(votes));localStorage.setItem(MODE_KEY,JSON.stringify(mode));localStorage.setItem(FEED_KEY,JSON.stringify(feed));localStorage.setItem(FEEDBACK_KEY,JSON.stringify(feedback));localStorage.setItem(FEED_TIME_KEY,String(feedUpdated));localStorage.setItem(FEED_PAGE_KEY,String(feedPage));localStorage.setItem(SC_MATCH_KEY,JSON.stringify(scMatches))}
function wordCount(){const counts={};markerDefs.forEach(m=>counts[m.id]=tracks.filter(t=>m.re.test(t.title)).length);return counts}
function uploaderCounts(){const c={};tracks.forEach(t=>{const u=t.uploader.trim();if(u&&u!=='.'&&u!=='†')c[u]=(c[u]||0)+1});return Object.entries(c).sort((a,b)=>b[1]-a[1])}
function renderProfile(){
 const markers=wordCount(),uploaders=uploaderCounts(),active=markerDefs.filter(m=>markers[m.id]>0).sort((a,b)=>markers[b.id]-markers[a.id]);
 $('trackCount').textContent=tracks.length+' ТРЕКОВ';
 $('uploaderCount').textContent=uploaders.length;
 $('creditCount').textContent=tracks.filter(t=>t.credit.trim()).length;
 $('foundCount').textContent=found.length;
 if(!tracks.length){$('profileSummary').textContent='Добавь лайки, чтобы построить профиль.';$('markerList').innerHTML='<div class="empty">Пока нет данных.</div>';$('uploaderList').innerHTML='';$('profileNote').textContent='';return}
 const strongest=active.slice(0,3).map(m=>m.label.toLowerCase()+' ('+markers[m.id]+')');
 $('profileSummary').textContent=strongest.length?'В названиях чаще всего встречаются: '+strongest.join(', ')+'. Это явные текстовые сигналы твоей библиотеки, не определение жанра по звучанию.':'В названиях пока мало явных жанровых и remix-маркеров. Для лучшего профиля понадобится ручная разметка нескольких треков.';
 const max=Math.max(1,...active.map(m=>markers[m.id]));
 $('markerList').innerHTML=active.length?active.map(m=>'<div class="marker-row"><span class="marker-label">'+esc(m.label)+'</span><span class="bar"><span style="width:'+(markers[m.id]/max*100)+'%"></span></span><span class="marker-value">'+markers[m.id]+'</span></div>').join(''):'<div class="empty">Явные маркеры в названиях не найдены.</div>';
 $('uploaderList').innerHTML=uploaders.filter(x=>x[1]>1).slice(0,14).map(x=>'<span class="chip">'+esc(x[0])+' <small>×'+x[1]+'</small></span>').join('')||'<span class="empty">Нет повторяющихся аккаунтов загрузчиков.</span>';
 $('profileNote').textContent='Важно: «Аккаунт загрузчика» взят из поля artist экспортированного CSV. Это не обязательно исполнитель, автор бита или ремиксер. Уточнённых артистов можно вписать вручную в списке лайков.';
}
function makeRecommendations(){
 const m=wordCount(),list=[];
 function add(id,title,description,query,evidence,novelty){list.push({id,title,description,query,evidence,novelty})}
 if(m.mylancore)add('mylancore','Рядом с Mylancore','В твоих лайках есть несколько таких пометок. Ищем смежную меланхоличную интернет-сцену, но не ограничиваемся теми же загрузчиками.','mylancore adjacent melancholic underground soundcloud producers',m.mylancore,2);
 if(m.hoodtrap)add('hoodtrap','Hoodtrap и новые продюсеры','Есть прямые упоминания hoodtrap. Пробуем найти новые имена и необычную ритмику.','hoodtrap experimental rap independent soundcloud producers',m.hoodtrap,4);
 if(m.slowed)add('slowed','Замедленное и атмосферное','Slowed-версии повторяются в лайках. Ищем атмосферный альтернативный рэп и более мелодичные биты.','atmospheric slowed alternative rap soundcloud new artists',m.slowed,3);
 if(m.jerk)add('jerk','Ломаные ритмы','Есть отдельное упоминание jerk. Это слабый сигнал, поэтому маршрут уводит в смежные экспериментальные ритмы.','jerk inspired experimental rap underground soundcloud',m.jerk,5);
 if(m.remix)add('remix','Flips, ремиксы и новые версии','Ремиксов и flips много. Ищем небольших продюсеров и неожиданные переработки, а не повторяем уже знакомые треки.','russian underground remix flip mashup independent producers soundcloud',m.remix,2);
 if(m.melancore)add('melancore','Меланхоличный андеграунд','Встречается прямой маркер melancore. Проверяем родственные сцены, не зацикливаясь на одном теге.','melancholic internet rap alternative underground soundcloud',m.melancore,3);
 add('cloud','Мелодичный интернет-рэп','Уходим от точных тегов: мелодичный вокал, воздушные биты и независимые артисты.','melodic cloud rap alternative underground soundcloud',0,4);
 add('newscene','Новые имена русского SoundCloud','Широкий поиск по независимой сцене, без привязки к аккаунтам из твоих лайков.','russian underground soundcloud rap new artists',0,5);
 add('leftfield','Неочевидные соседние жанры','Проверяем сочетания альтернативного рэпа, электроники и экспериментального продакшена.','leftfield alternative rap experimental electronic soundcloud',0,5);
 const score=q=>(q.evidence*(mode==='balanced'?3:1))+q.novelty*(mode==='balanced'?1:4)+(votes[q.id]==='like'?30:0)-(votes[q.id]==='skip'?100:0);
 return list.filter(q=>mode==='explore'||votes[q.id]!=='skip').sort((a,b)=>score(b)-score(a));
}


const AUDIUS_BASES=['https://discoveryprovider.audius.co/v1','https://api.audius.co/v1'];
const FEED_TTL=6*60*60*1000;
const SAFE_FEATURES=[
 {id:'mylancore',label:'mylancore',re:/mylancore/i},
 {id:'melancore',label:'melancore',re:/melancore/i},
 {id:'hoodtrap',label:'hoodtrap',re:/hoodtrap/i},
 {id:'slowed',label:'slowed',re:/slowed/i},
 {id:'jerk',label:'jerk',re:/\bjerk\b/i},
 {id:'remix',label:'remix / flip',re:/\bremix\b|\bflip\b/i},
 {id:'alt',label:'alternative',re:/\balt(?:ernate)?\b|alternative/i},
 {id:'cloud',label:'cloud rap',re:/cloud\s?rap/i}
];
function cleanText(s){return String(s||'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
function safeAudiusUrl(value){
 let raw=String(value||'').trim();
 if(!raw)return '';
 if(raw.startsWith('//'))raw='https:'+raw;
 else if(/^audius\.co\//i.test(raw))raw='https://'+raw;
 else if(!/^https?:\/\//i.test(raw)){
  if(/^[a-z][a-z0-9+.-]*:/i.test(raw))return '';
  raw='https://audius.co/'+raw.replace(/^\/+/, '');
 }
 const match=raw.match(/^https?:\/\/([^/?#]+)([^\s]*)$/i);
 if(!match)return '';
 const authority=match[1].toLowerCase();
 if(authority.includes('@')||/:\d+$/.test(authority))return '';
 if(authority!=='audius.co'&&!authority.endsWith('.audius.co'))return '';
 return 'https://'+authority+match[2];
}

function safeSoundCloudUrl(value){
 const raw=String(value||'').trim();
 if(!raw)return '';
 let parsed;
 try{parsed=new URL(raw)}catch{return ''}
 const host=parsed.hostname.toLowerCase();
 const allowed=['soundcloud.com','www.soundcloud.com','m.soundcloud.com','on.soundcloud.com'];
 if(parsed.protocol!=='https:'||!allowed.includes(host)||parsed.username||parsed.password||parsed.port)return '';
 if(host==='on.soundcloud.com')return 'https://on.soundcloud.com'+parsed.pathname;
 const parts=parsed.pathname.split('/').filter(Boolean);
 if(parts.length<2)return '';
 return 'https://soundcloud.com'+parsed.pathname.replace(/\/$/,'');
}
function soundCloudSearchUrl(title,artist){
 const query='"'+String(title||'').trim()+'" '+String(artist||'').trim();
 return 'https://soundcloud.com/search?q='+encodeURIComponent(query.trim());
}
function soundCloudBrowserSearchUrl(title,artist){
 const query='site:soundcloud.com "'+String(title||'').trim()+'"';
 return 'https://www.google.com/search?q='+encodeURIComponent(query);
}
function soundCloudTrackUrl(value){
 const safe=safeSoundCloudUrl(value);
 if(!safe)return '';
 let parsed;
 try{parsed=new URL(safe)}catch{return ''}
 if(parsed.hostname!=='soundcloud.com')return '';
 const parts=parsed.pathname.split('/').filter(Boolean);
 const reserved=new Set(['search','discover','stream','you','upload','pages','settings','charts','tags','artists','playlists','groups','stations','feed','library','terms-of-use','imprint','tracks','likes','reposts','followers','following','sets','albums']);
 if(parts.length!==2||reserved.has(parts[0].toLowerCase())||reserved.has(parts[1].toLowerCase()))return '';
 return safe;
}
function titleTokens(value){
 const stop=new Set(['official','audio','video','visualizer','lyrics','lyric','soundcloud','free','download','prod','by']);
 return cleanText(value).split(' ').filter(x=>x.length>1&&!stop.has(x));
}
function scoreSoundCloudResult(title,resultText){
 const target=titleTokens(title);
 if(!target.length)return 0;
 const haystack=cleanText(resultText);
 const matches=target.filter(token=>haystack.includes(token)).length;
 const ratio=matches/target.length;
 const full=haystack.includes(cleanText(title));
 if(target.length===1)return full?1:0;
 return full?1:ratio;
}
async function readSearchEnginePage(engine,title){
 const query='site:soundcloud.com "'+String(title||'').trim()+'"';
 const searchUrl=new URL(engine==='bing'?'https://www.bing.com/search':'https://www.google.com/search');
 searchUrl.searchParams.set('q',query);
 const readerUrl='https://r.jina.ai/'+searchUrl.toString();
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),22000);
 try{
  const response=await fetch(readerUrl,{method:'GET',cache:'no-store',signal:controller.signal});
  if(!response.ok)throw new Error('Веб-поиск вернул HTTP '+response.status);
  const raw=await response.text();
  try{
   const payload=JSON.parse(raw);
   if(typeof payload.content==='string')return payload.content;
   if(typeof payload.data?.content==='string')return payload.data.content;
  }catch{}
  return raw;
 }finally{
  clearTimeout(timeout);
 }
}
function parseSoundCloudResultLabel(label,url){
 let value=String(label||'').trim();
 value=value.replace(/^\s*(?:Stream|Listen to)\s+/i,'');
 value=value.replace(/\s*\|\s*(?:Listen|Stream).*$/i,'').replace(/\s+on SoundCloud.*$/i,'').trim();
 let artist='';
 const by=value.match(/^(.*?)\s+by\s+(.+)$/i);
 if(by){value=by[1].trim();artist=by[2].trim()}
 if(!value||value.length<2)value=decodeURIComponent(url.split('/').pop()||'').replace(/[-_]+/g,' ');
 return{title:value.slice(0,180),artist:artist.slice(0,100)};
}
function stableTrackId(value){
 let hash=2166136261;
 for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);
 return 'sc-'+(hash>>>0).toString(36);
}
function extractSoundCloudCandidates(query,body,queryInfo){
 const matches=new Map();
 const push=(rawUrl,label,context)=>{
  const url=soundCloudTrackUrl(rawUrl);
  if(!url)return;
  const text=String(label||'')+' '+String(context||'');
  const score=scoreSoundCloudResult(query,text);
  if(score<0.58)return;
  const parsed=parseSoundCloudResultLabel(label,url);
  if(!parsed.title)return;
  const id=stableTrackId(url);
  const track={
   id,title:parsed.title,artist:parsed.artist||'',
   uploader:parsed.artist||url.split('/')[3]||'',
   url,artwork:'',genre:'',mood:'',
   tags:[query],description:String(context||'').slice(0,700),
   duration:0,plays:0,favorites:0,reposts:0,score:0,
   bucket:queryInfo.bucket||'core',reason:''
  };
  const existing=matches.get(url);
  if(!existing||score>existing.matchScore)matches.set(url,{track,query:queryInfo,matchScore:score});
 };
 const markdown=/\[([^\]]{2,300})\]\((https?:\/\/[^)\s]+)\)/g;
 let match;
 while((match=markdown.exec(body))!==null){
  const context=body.slice(Math.max(0,match.index-220),Math.min(body.length,match.index+680));
  push(match[2].replace(/&amp;/g,'&'),match[1],context);
 }
 const raw=/https?:\/\/(?:www\.)?soundcloud\.com\/[^\s)\]>]+/g;
 while((match=raw.exec(body))!==null){
  const context=body.slice(Math.max(0,match.index-260),Math.min(body.length,match.index+700));
  push(match[0].replace(/[.,;]+$/,''),'',context);
 }
 return [...matches.values()];
}
function findSoundCloudCandidateInText(title,body){
 const matches=extractSoundCloudCandidates(title,body,{query:title,bucket:'core',label:'Точное название трека'});
 matches.sort((a,b)=>b.matchScore-a.matchScore);
 return matches[0]?{url:matches[0].track.url,score:matches[0].matchScore,label:matches[0].track.title}:null;
}
async function searchSoundCloudTaste(queryInfo){
 const engines=['google','bing'];
 let lastError=null;
 for(const engine of engines){
  try{
   const body=await readSearchEnginePage(engine,queryInfo.query);
   const results=extractSoundCloudCandidates(queryInfo.query,body,queryInfo);
   if(results.length)return results;
  }catch(error){lastError=error}
 }
 if(lastError)throw lastError;
 return[];
}

async function findSoundCloudPermalink(title){
 let lastError=null;
 for(const engine of ['google','bing']){
  try{
   const body=await readSearchEnginePage(engine,title);
   const match=findSoundCloudCandidateInText(title,body);
   if(match)return match;
  }catch(error){lastError=error}
 }
 if(lastError)throw new Error('Автопоиск SoundCloud временно недоступен: '+(lastError.message||'ошибка сети'));
 return null;
}
async function resolveSoundCloudEmbed(value){
 const permalink=soundCloudTrackUrl(value);
 if(!permalink)throw new Error('Поиск не вернул прямую ссылку на отдельный трек SoundCloud.');
 const endpoint=new URL('https://soundcloud.com/oembed');
 endpoint.searchParams.set('format','json');
 endpoint.searchParams.set('maxheight','166');
 endpoint.searchParams.set('color','ff784f');
 endpoint.searchParams.set('url',permalink);
 const response=await fetch(endpoint.toString(),{headers:{Accept:'application/json'},cache:'no-store'});
 if(!response.ok)throw new Error('SoundCloud не разрешил встроить этот трек (HTTP '+response.status+').');
 const payload=await response.json();
 const match=String(payload.html||'').match(/<iframe\b[^>]*\bsrc=(?:"([^"]+)"|'([^']+)')/i);
 if(!match)throw new Error('SoundCloud не вернул код плеера. Возможно, автор отключил встраивание.');
 const rawEmbed=(match[1]||match[2]).replace(/&amp;/g,'&');
 let embed;
 try{embed=new URL(rawEmbed)}catch{throw new Error('SoundCloud вернул некорректный адрес плеера.')}
 if(embed.protocol!=='https:'||embed.hostname!=='w.soundcloud.com'||!embed.pathname.startsWith('/player/'))throw new Error('SoundCloud вернул неподдерживаемый адрес плеера.');
 return {url:permalink,embedSrc:embed.toString(),title:String(payload.title||'')};
}
async function resolveRecommendationOnSoundCloud(id){
 const track=feed.find(t=>String(t.id)===String(id));
 if(!track||scResolvingIds.has(id))return;
 scResolvingIds.add(id);
 scErrors[id]='';
 renderRecommendations();
 try{
  const directUrl=soundCloudTrackUrl(track.url);
  const foundLink=directUrl?{url:directUrl}:await findSoundCloudPermalink(track.title);
  if(!foundLink)throw new Error('Не удалось получить прямую страницу SoundCloud. Открой поиск по ссылке ниже.');
  const embed=await resolveSoundCloudEmbed(foundLink.url);
  scMatches[id]=embed;
  save();
 }catch(error){
  scErrors[id]=error?.message||'Не удалось найти встроенный плеер.';
 }finally{
  scResolvingIds.delete(id);
  renderRecommendations();
 }
}
function trackMeta(t){
 const user=t.user&&typeof t.user==='object'?t.user:{};
 const rawTags=Array.isArray(t.tags)?t.tags:(typeof t.tags==='string'?t.tags.split(','):[]);
 return {
  id:String(t.id||t.track_id||''),
  title:String(t.title||t.name||'').trim(),
  artist:String(user.name||user.handle||t.artist||''),
  uploader:String(user.name||user.handle||''),
  handle:String(user.handle||''),
  url:safeAudiusUrl(t.permalink||t.permalink_url||t.url),
  artwork:String(t.artwork?.['480x480']||t.artwork?._480x480||t.artwork?.['150x150']||t.artwork?._150x150||''),
  genre:String(t.genre||''),
  mood:String(t.mood||''),
  tags:rawTags.map(x=>String(x).trim()).filter(Boolean),
  description:String(t.description||''),
  releaseDate:String(t.releaseDate||t.release_date||''),
  duration:Number(t.duration||0),
  plays:Number(t.playCount||t.play_count||0),
  favorites:Number(t.favoriteCount||t.favorite_count||0),
  reposts:Number(t.repostCount||t.repost_count||0),
  bucket:'core',score:0,reason:''
 };
}
function isSafeMediaTrack(t){
 const text=cleanText([t.title,t.artist,t.genre,t.mood].join(' '));
 const excluded=/\b(weed|marijuana|cannabis|cocaine|heroin|fentanyl|meth|methamphetamine|xanax|percocet|oxy|lean|opium|alcohol|vodka|beer|wine|tobacco|nicotine|vape|cigarette|pills|drug|drugs|gun|guns|pistol|rifle|knife|suicide|self harm)\b/i;
 return !excluded.test(text);
}
function audiusStreamUrl(trackId,providerIndex=0){
 const bases=['https://discoveryprovider.audius.co/v1','https://api.audius.co/v1'];
 const base=bases[Math.min(providerIndex,bases.length-1)];
 return base+'/tracks/'+encodeURIComponent(String(trackId))+'/stream?app_name=SoundRadar';
}
document.addEventListener('error',event=>{
 const audio=event.target;
 if(!(audio instanceof HTMLAudioElement)||!audio.matches('audio[data-audius-player]'))return;
 const status=audio.parentElement?.querySelector('.audio-status');
 if(audio.dataset.streamFallback!=='1'){
  audio.dataset.streamFallback='1';
  audio.src=audiusStreamUrl(audio.dataset.audiusPlayer,1);
  audio.load();
  if(status)status.textContent='Первый поток недоступен. Переключил на резервный адрес, нажми Play ещё раз.';
 }else if(status){
  status.textContent='Этот трек сейчас не удалось воспроизвести. Попробуй другой трек или открой его страницу Audius.';
 }
},true);
async function extractAudiusTracks(response){
 const payload=await response.json();
 const options=[payload?.data,payload?.data?.data,payload?.data?.tracks,payload?.data?.items,payload?.tracks,payload?.results];
 for(const value of options)if(Array.isArray(value))return value;
 return [];
}
async function audiusGet(path){
 let lastError=null;
 for(const base of AUDIUS_BASES){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),14000);
  try{
   const response=await fetch(base+path,{method:'GET',headers:{Accept:'application/json'},cache:'no-store',signal:controller.signal});
   if(!response.ok)throw new Error('HTTP '+response.status+' от '+new URL(base).hostname);
   const data=await extractAudiusTracks(response);
   if(data.length)return data;
   lastError=new Error('Пустой ответ от '+new URL(base).hostname);
  }catch(error){
   lastError=error;
  }finally{
   clearTimeout(timeout);
  }
 }
 throw lastError||new Error('Музыкальный каталог пока недоступен');
}
async function audiusSearchTracks(query,offset){
 const params=new URLSearchParams({query,limit:'35',sort_method:'relevant',offset:String(offset)});
 try{return await audiusGet('/tracks/search?'+params.toString())}
 catch{
  const fallback=new URLSearchParams({query,kind:'tracks',limit:'35',sort_method:'relevant',offset:String(offset)});
  return await audiusGet('/search/full?'+fallback.toString());
 }
}

const BLOCKED_DISCOVERY_TERMS=new Set(['opium','weed','marijuana','cannabis','cocaine','heroin','fentanyl','meth','methamphetamine','xanax','percocet','oxy','lean','alcohol','vodka','beer','wine','tobacco','nicotine','vape','cigarette','pills','drug','drugs','gun','guns','pistol','rifle','knife','suicide','self','harm']);
function isAllowedDiscoveryQuery(value){const words=cleanText(value).split(' ');return words.length>0&&words.every(word=>word&&!BLOCKED_DISCOVERY_TERMS.has(word))}
const TASTE_STOP_WORDS=new Set([
 'the','and','for','with','from','into','this','that','you','your','are','was','not','but','feat','ft','prod','by',
 'official','audio','video','lyrics','lyric','free','download','original','track','soundcloud','music','version',
 'edit','mix','instrumental','intro','outro','remaster','remastered','reupload','full','slowed','remix','flip','cover','mashup',
 'https','www','com','featuring','prodby','beat','type','typebeat'
]);
function tasteProfile(){
 const terms={},tags={},genres={},moods={},negative={};
 const add=(map,value,weight=1)=>{
  const words=cleanText(value).split(' ').filter(x=>x.length>=3&&!TASTE_STOP_WORDS.has(x)&&!BLOCKED_DISCOVERY_TERMS.has(x)&&!(/^\d+$/.test(x)));
  new Set(words).forEach(word=>map[word]=(map[word]||0)+weight);
 };
 tracks.forEach(t=>{
  add(terms,t.title,1);
  add(tags,t.tags,1.8);
  add(genres,t.genre,2.4);
  add(moods,t.mood,1.7);
  markerDefs.forEach(marker=>{
   if(marker.re.test([t.title,...(t.tags||[]),t.genre,t.mood].join(' ')))add(tags,marker.id,2.2);
  });
 });
 Object.values(feedback).forEach(item=>{
  const positive=item.value==='like'?2.8:item.value==='okay'?0.9:0;
  const negativeWeight=item.value==='dislike'?2.6:0;
  const fields=[...(item.tags||[]),item.genre,item.mood,item.title].filter(Boolean);
  fields.forEach(value=>{
   if(positive)add(tags,value,positive);
   else if(negativeWeight)add(negative,value,negativeWeight);
  });
 });
 Object.keys(terms).forEach(key=>{if(terms[key]<2)delete terms[key]});
 return{terms,tags,genres,moods,negative};
}
function wordCount(){
 const counts={};
 markerDefs.forEach(m=>counts[m.id]=tracks.filter(t=>m.re.test([t.title,...(t.tags||[]),t.genre,t.mood].join(' '))).length);
 return counts;
}
function getDiscoveryQueries(){
 const counts=wordCount();
 const profile=tasteProfile();
 const queries=[];
 const add=(q,bucket,label)=>{
  const query=String(q||'').trim();
  if(isAllowedDiscoveryQuery(query)&&!queries.some(x=>x.query.toLowerCase()===query.toLowerCase()))queries.push({query,bucket,label});
 };
 const explicit=[
  {id:'mylancore',query:'mylancore',label:'Mylancore'},
  {id:'hoodtrap',query:'hoodtrap',label:'Hoodtrap'},
  {id:'melancore',query:'melancore',label:'Melancore'},
  {id:'slowed',query:'slowed alternative hip hop',label:'Slowed / atmospheric'},
  {id:'jerk',query:'jerk rap',label:'Jerk'},
  {id:'remix',query:'underground remix flip',label:'Remix / flip'},
  {id:'alt',query:'alternative hip hop',label:'Alternative hip-hop'},
  {id:'cloud',query:'cloud rap',label:'Cloud rap'}
 ];
 explicit.filter(x=>counts[x.id]>0).sort((a,b)=>counts[b.id]-counts[a.id]).forEach(x=>add(x.query,'core',x.label));
 Object.entries(profile.genres).sort((a,b)=>b[1]-a[1]).slice(0,2).forEach(([term])=>add(term,'core','Жанр из твоих лайков: '+term));
 Object.entries(profile.tags).sort((a,b)=>b[1]-a[1]).slice(0,3).forEach(([term])=>add(term,'core','Тег из твоих лайков: '+term));
 Object.entries(profile.terms).sort((a,b)=>b[1]-a[1]).slice(0,2).forEach(([term])=>add(term,'core','Повторяется в названиях лайков: '+term));
 // Keep these as low-priority fallback routes, matching the old 0.6 discovery behaviour.
 add('alternative hip hop','core','Alternative hip-hop');
 add('experimental hip hop','adjacent','Experimental hip-hop');
 add('leftfield electronic','try','Необычная электроника');
 add('alternative rock','try','Альтернативный рок');
 return queries.slice(0,8);
}
function profileFeedbackWeights(){
 const weights={tags:{},genres:{},moods:{},artists:{}};
 Object.values(feedback).forEach(item=>{
  const value=item.value;
  const amount=value==='like'?3.2:value==='okay'?0.75:value==='dislike'?-3.8:0;
  if(!amount)return;
  (item.tags||[]).forEach(tag=>{const key=cleanText(tag);if(key)weights.tags[key]=(weights.tags[key]||0)+amount});
  if(item.genre){const key=cleanText(item.genre);weights.genres[key]=(weights.genres[key]||0)+amount}
  if(item.mood){const key=cleanText(item.mood);weights.moods[key]=(weights.moods[key]||0)+amount}
  if(item.artist){const key=cleanText(item.artist);weights.artists[key]=(weights.artists[key]||0)+amount}
 });
 return weights;
}
function scoreDynamicTrack(t,query,weights,profile){
 const searchable=cleanText([t.title,t.artist,t.genre,t.mood,...t.tags].join(' '));
 const words=new Set(searchable.split(' '));
 let score=query.bucket==='core'?8:query.bucket==='adjacent'?4:1;
 const counts=wordCount();
 SAFE_FEATURES.forEach(feature=>{
  if(counts[feature.id]>0&&feature.re.test(searchable))score+=Math.min(5,1.8+counts[feature.id]*0.55);
 });
 Object.entries(profile.terms).forEach(([term,value])=>{if(words.has(term))score+=Math.min(4,value*0.75)});
 Object.entries(profile.tags).forEach(([term,value])=>{if(words.has(term))score+=Math.min(5,value*0.8)});
 Object.entries(profile.genres).forEach(([term,value])=>{if(cleanText(t.genre).includes(term)||words.has(term))score+=Math.min(5,value*0.9)});
 Object.entries(profile.moods).forEach(([term,value])=>{if(cleanText(t.mood).includes(term)||words.has(term))score+=Math.min(3,value*0.8)});
 Object.entries(weights.tags).forEach(([tag,value])=>{if(tag&&searchable.includes(tag))score+=value});
 Object.entries(weights.genres).forEach(([genre,value])=>{if(genre&&cleanText(t.genre).includes(genre))score+=value});
 Object.entries(weights.moods).forEach(([mood,value])=>{if(mood&&cleanText(t.mood).includes(mood))score+=value});
 Object.entries(profile.negative).forEach(([term,value])=>{if(words.has(term))score-=Math.min(6,value)});
 score+=weights.artists[cleanText(t.artist)]||0;
 const date=Date.parse(t.releaseDate);
 if(Number.isFinite(date)){const ageDays=(Date.now()-date)/86400000;if(ageDays>=0&&ageDays<45)score+=1.2;else if(ageDays<180)score+=0.5}
 score+=Math.min(1.2,Math.log10(1+t.favorites)*0.25);
 return score;
}
function buildTrackReason(t,query){
 const all=cleanText([t.title,t.genre,t.mood,...t.tags].join(' '));
 const hits=SAFE_FEATURES.filter(x=>wordCount()[x.id]>0&&x.re.test(all)).map(x=>x.label);
 if(hits.length)return 'Совпали музыкальные маркеры из твоей библиотеки: '+hits.slice(0,3).join(', ')+'.';
 if(query.label)return 'Подборка по сигналу из твоих лайков: '+query.label+'.';
 if(query.bucket==='adjacent')return 'Смежное звучание по тегам и настроениям из твоей библиотеки.';
 return 'Найден по повторяющимся признакам твоих лайков.';
}

async function refreshFeed(force=false){
 if(feedLoading||!tracks.length)return;
 if(!force&&feed.length&&Date.now()-feedUpdated<FEED_TTL)return;
 feedLoading=true;renderRecommendations();
 const queries=getDiscoveryQueries();
 const pageOffset=(feedPage%5)*20;
 feedPage=(feedPage+1)%5;
 const tasks=queries.map(async query=>{
  const data=await audiusSearchTracks(query.query,pageOffset);
  return data.map(raw=>({raw,query}));
 });
 // Restore the 0.6.1 safety net, but keep trending in lower-priority buckets.
 tasks.push(audiusGet('/tracks/trending/underground?limit=80&offset='+pageOffset).then(data=>
  data.map(raw=>({raw,query:{bucket:'adjacent',label:'Underground trending'}}))
 ));
 tasks.push(audiusGet('/tracks/trending?limit=60&time=week&offset='+pageOffset).then(data=>
  data.map(raw=>({raw,query:{bucket:'try',label:'Свежие релизы недели'}}))
 ));
 try{
  const results=await Promise.allSettled(tasks);
  const items=results.filter(result=>result.status==='fulfilled').flatMap(result=>result.value||[]);
  if(!items.length){
   const failures=results.filter(result=>result.status==='rejected').length;
   throw new Error(failures===tasks.length?'Музыкальный каталог сейчас недоступен.':'Каталог не вернул треки по этим направлениям.');
  }
  const weights=profileFeedbackWeights();
  const profile=tasteProfile();
  const oldSeen=new Set(feed.map(track=>track.id));
  const ownedTitles=new Set(tracks.map(track=>cleanText(track.title)).filter(Boolean));
  const ownedUrls=new Set(tracks.map(track=>safeSoundCloudUrl(track.url)).filter(Boolean));
  const dedup=new Map();
  const stats={received:items.length,noId:0,noTitle:0,noLink:0,unsafe:0,owned:0,feedback:0};
  items.forEach(item=>{
   const track=trackMeta(item.raw);
   if(!track.id){stats.noId++;return}
   if(!track.title){stats.noTitle++;return}
   if(!track.url){stats.noLink++;return}
   if(!isSafeMediaTrack(track)){stats.unsafe++;return}
   const titleKey=cleanText(track.title);
   const canonicalUrl=safeAudiusUrl(track.url);
   if(ownedTitles.has(titleKey)||ownedUrls.has(canonicalUrl)||found.some(saved=>cleanText(saved.title)===titleKey)){stats.owned++;return}
   if(Object.values(feedback).some(value=>value.trackId===track.id&&['dislike','heard'].includes(value.value))){stats.feedback++;return}
   track.score=scoreDynamicTrack(track,item.query,weights,profile);
   track.bucket=item.query.bucket||'core';
   track.reason=buildTrackReason(track,item.query);
   if(oldSeen.has(track.id))track.score-=2.5;
   const previous=dedup.get(track.id);
   if(!previous||track.score>previous.score)dedup.set(track.id,track);
  });
  const ranked=[...dedup.values()].sort((a,b)=>b.score-a.score);
  const perUploader={};
  const diverse=[];
  for(const track of ranked){
   const key=cleanText(track.uploader||track.artist)||track.id;
   const maximum=track.bucket==='core'?3:2;
   if((perUploader[key]||0)>=maximum)continue;
   perUploader[key]=(perUploader[key]||0)+1;
   diverse.push(track);
  }
  if(!diverse.length){
   throw new Error('Каталог вернул '+stats.received+' треков, но после фильтрации не осталось новых. Уже в лайках/находках: '+stats.owned+', скрыто фильтром: '+stats.unsafe+', ранее оценено: '+stats.feedback+'.');
  }
  feed=diverse.slice(0,80);
  feedUpdated=Date.now();
  visibleFeedCount=12;
  save();
  $('feedStatus').textContent='Найдено '+feed.length+' новых кандидатов · '+new Date(feedUpdated).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
 }catch(error){
  $('feedStatus').textContent=feed.length
   ?'Не удалось обновить каталог. Показываю предыдущую подборку: '+(error?.message||'ошибка сети')
   :(error?.message||'Не удалось получить рекомендации. Проверь соединение и попробуй ещё раз.');
 }finally{
  feedLoading=false;
  renderRecommendations();
 }
}
function renderRecommendations(){
 const count=$('recommendationCount'),list=$('recommendationList');
 if(!count||!list)return;
 if(!tracks.length){count.textContent='НУЖЕН ИМПОРТ';list.innerHTML='<div class="empty">Сначала импортируй лайки SoundCloud.</div>';return}
 count.textContent=feed.length+' КАНДИДАТОВ';
 if(feedLoading)$('feedStatus').textContent='Ищу свежие треки в музыкальном каталоге…';
 else if(feedUpdated&&!$('feedStatus').textContent)$('feedStatus').textContent='Последнее обновление: '+new Date(feedUpdated).toLocaleString('ru-RU');
 const filtered=feed.filter(t=>!feedback[t.id]||!['like','okay','dislike','heard','later'].includes(feedback[t.id].value));
 const shown=filtered.slice(0,visibleFeedCount);
 list.innerHTML=shown.length?shown.map(t=>{
  const id=String(t.id);
  const category=t.bucket==='core'?'ПОХОЖЕ НА ТВОЁ':t.bucket==='adjacent'?'СМЕЖНОЕ ЗВУЧАНИЕ':'СТОИТ ПОПРОБОВАТЬ';
  const image=String(t.artwork||'').startsWith('https://')?'<img loading="lazy" src="'+esc(t.artwork)+'" alt="">':'<div class="rec-placeholder">◉</div>';
  const audiusPage=safeAudiusUrl(t.url)||'https://audius.co/';
  const soundcloudSearch=soundCloudSearchUrl(t.title,t.artist);
  const tags=[t.genre,t.mood,...(t.tags||[])].filter(Boolean).slice(0,4).join(' · ');
  const streamUrl=audiusStreamUrl(id,0);
  const player='<div class="audius-player"><audio controls preload="none" playsinline data-audius-player="'+esc(id)+'" src="'+esc(streamUrl)+'"></audio><p class="audio-status" role="status">Встроенный плеер Audius · при ошибке попробуем резервный поток.</p></div>';
  const uploader=t.uploader||t.artist||'не указан';
  return '<article class="dynamic-rec"><div class="dynamic-rec-art">'+image+'</div><div class="dynamic-rec-main"><div class="rec-tag">'+category+'</div><div class="rec-title">'+esc(t.title)+'</div><div class="rec-artist">Аккаунт загрузчика: '+esc(uploader)+'</div><div class="rec-meta">'+esc(tags||t.reason)+'</div><p class="rec-reason">'+esc(t.reason)+'</p><div class="rec-actions"><a class="rec-open" target="_blank" rel="noopener" href="'+esc(audiusPage)+'">Страница Audius ↗</a><a class="rec-browser" target="_blank" rel="noopener" href="'+esc(soundcloudSearch)+'">Найти в SoundCloud ↗</a></div>'+player+'<div class="rec-feedback"><button data-feed-vote="'+esc(id)+'" data-value="like">Зашло</button><button data-feed-vote="'+esc(id)+'" data-value="okay" class="rec-secondary">Норм</button><button data-feed-vote="'+esc(id)+'" data-value="dislike" class="rec-secondary">Не моё</button><button data-feed-vote="'+esc(id)+'" data-value="heard" class="rec-secondary">Уже слышал</button><button data-feed-vote="'+esc(id)+'" data-value="later" class="rec-secondary">На потом</button></div></div></article>';
 }).join(''):'<div class="empty">'+(feedLoading?'Подбираю свежие треки…':'Пока всё просмотрено. Обнови ленту, чтобы найти новые композиции.')+'</div>';
 $('showMoreFeed').hidden=filtered.length<=visibleFeedCount;
}
function autoRefreshFeed(){
 if(tracks.length&&(!feed.length||!feedUpdated||Date.now()-feedUpdated>FEED_TTL))refreshFeed(false);
}

function renderQueries(){
 if(!tracks.length){$('queryList').innerHTML='<div class="empty">Сначала импортируй библиотеку.</div>';return}
 const list=makeRecommendations();
 $('balancedMode').classList.toggle('active',mode==='balanced');$('exploreMode').classList.toggle('active',mode==='explore');
 $('queryList').innerHTML=list.map(q=>'<div class="query '+(votes[q.id]==='skip'?'query-muted':'')+'"><div><div class="query-title">'+esc(q.title)+'</div><div class="query-desc">'+esc(q.description)+'</div></div><div class="query-actions"><a target="_blank" rel="noopener" href="https://soundcloud.com/search?q='+encodeURIComponent(q.query)+'">Искать ↗</a><button data-vote="'+esc(q.id)+'" data-value="like" class="'+(votes[q.id]==='like'?'selected':'')+'">Больше такого</button><button data-vote="'+esc(q.id)+'" data-value="skip" class="'+(votes[q.id]==='skip'?'selected':'')+'">Не моё</button></div></div>').join('');
}
function renderSeeds(){
 const markers=wordCount();
 const score=t=>markerDefs.reduce((n,m)=>n+(m.re.test(t.title)?(markers[m.id]||1):0),0);
 const candidates=tracks.filter(t=>t.url).map(t=>({t,s:score(t)})).sort((a,b)=>b.s-a.s);
 const picked=[],seen=new Set();
 for(const item of candidates){const key=item.t.title.toLowerCase();if(!seen.has(key)){seen.add(key);picked.push(item.t)}if(picked.length>=6)break}
 $('seedCount').textContent=picked.length+' ТРЕКОВ';
 $('seedTracks').innerHTML=picked.map(t=>'<div class="seed"><div class="seed-main"><div class="seed-title">'+esc(t.title)+'</div><div class="seed-meta">Твой лайк · аккаунт загрузчика: '+esc(t.uploader||'не указан')+'</div></div><div class="seed-links"><a target="_blank" rel="noopener" href="'+esc(t.url)+'">Открыть ↗</a><a target="_blank" rel="noopener" href="https://soundcloud.com/search?q='+encodeURIComponent(t.title+' similar tracks')+'">Похожие ↗</a></div></div>').join('')||'<div class="empty">Для поиска нужны треки со ссылками.</div>';
}
function renderTracks(){
 const filter=$('trackFilter').value.trim().toLowerCase();
 const filtered=tracks.map((t,i)=>({t,i})).filter(({t})=>(t.title+' '+t.uploader+' '+t.credit).toLowerCase().includes(filter));
 $('shownCount').textContent=filtered.length+' / '+tracks.length+' ПОКАЗАНО';
 $('trackList').innerHTML=filtered.length?filtered.map(({t,i})=>'<div class="track"><div class="track-main"><div class="track-title">'+esc(t.title)+'</div><div class="track-meta">Загрузил: '+esc(t.uploader||'не указан')+(t.credit?' · Артист: '+esc(t.credit):' · Исполнитель не подтверждён')+'</div>'+(t.url?'<div class="track-links"><a target="_blank" rel="noopener" href="'+esc(t.url)+'">Открыть в SoundCloud ↗</a></div>':'')+'<details class="credit-editor"><summary>Уточнить артиста / исполнителя</summary><input class="credit-input" data-index="'+i+'" placeholder="Кто именно исполняет трек?" value="'+esc(t.credit)+'"><button data-save-credit="'+i+'">Сохранить</button></details></div><div class="track-tools"><button data-remove="'+i+'">Убрать</button></div></div>').join(''):'<div class="empty">Ничего не найдено.</div>';
}
function renderFound(){
 $('foundCount').textContent=found.length;
 $('foundList').innerHTML=found.length?found.map((t,i)=>{
  const direct=safeSoundCloudUrl(t.url);
  const dest=direct||soundCloudSearchUrl(t.title,t.artist);
  const label=direct?'Открыть в SoundCloud ↗':'Найти в SoundCloud ↗';
  return '<div class="track"><div class="track-main"><div class="track-title">'+esc(t.title)+'</div><div class="track-meta">'+esc(t.artist||'Артист не указан')+(t.rating==='like'?' · понравился':t.rating==='skip'?' · не зашёл':t.rating==='maybe'?' · на потом':'')+'</div><div class="track-links"><a target="_blank" rel="noopener" href="'+esc(dest)+'">'+label+'</a></div></div><div class="track-tools"><div class="found-rating"><button data-found-vote="'+i+'" data-value="like" class="'+(t.rating==='like'?'selected':'')+'">♥</button><button data-found-vote="'+i+'" data-value="skip" class="'+(t.rating==='skip'?'selected':'')+'">×</button></div><button data-found-remove="'+i+'">Убрать</button></div></div>';
 }).join(''):'<div class="empty">Пока нет сохранённых находок.</div>';
}
function render(){renderProfile();renderRecommendations();renderQueries();renderSeeds();renderTracks();renderFound()}
$('refreshFeed').addEventListener('click',()=>refreshFeed(true));
$('showMoreFeed').addEventListener('click',()=>{visibleFeedCount+=12;renderRecommendations()});
$('fileInput').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{const raw=await file.text();let data;if(file.name.toLowerCase().endsWith('.csv'))data=parseCSV(raw);else data=JSON.parse(raw);
 const normal=normaliseRows(data);if(!normal.length)throw new Error('В файле не нашёл строк с названиями треков.');
 const unique=uniqueTracks(normal);tracks=unique.tracks;save();render();refreshFeed(true);
 $('importStatus').textContent='Импортировано '+tracks.length+' треков'+(unique.duplicates?' · повторов убрано: '+unique.duplicates:'')+'.';
 }catch(err){$('importStatus').textContent='Ошибка импорта: '+err.message}
});
$('analyzeBtn').onclick=render;$('trackFilter').addEventListener('input',renderTracks);
$('balancedMode').onclick=()=>{mode='balanced';save();renderQueries()};$('exploreMode').onclick=()=>{mode='explore';save();renderQueries()};
$('addTrack').onclick=()=>{
 const title=$('manualTitle').value.trim();if(!title)return;
 tracks.unshift(migrateTrack({title,uploader:$('manualUploader').value.trim(),credit:$('manualCredit').value.trim(),url:$('manualUrl').value.trim()}));
 $('manualTitle').value='';$('manualUploader').value='';$('manualCredit').value='';$('manualUrl').value='';save();render();
};
$('addFound').onclick=()=>{
 const title=$('foundTitle').value.trim();if(!title)return;
 found.unshift({title,artist:$('foundArtist').value.trim(),url:$('foundUrl').value.trim(),rating:''});
 $('foundTitle').value='';$('foundArtist').value='';$('foundUrl').value='';save();renderFound();renderProfile();
};
document.addEventListener('click',e=>{
 const target=e.target.closest('[data-sc-resolve]')||e.target;
 if(target.dataset.scResolve){return}
 if(target.dataset.feedVote){
  const item=feed.find(t=>t.id===target.dataset.feedVote);
  const value=target.dataset.value;
  if(item){
   feedback[item.id]={value,trackId:item.id,title:item.title,artist:item.artist,genre:item.genre,mood:item.mood,tags:item.tags||[],at:Date.now()};
   if(value==='like'||value==='later'){
    if(!found.some(x=>x.title===item.title&&x.artist===item.artist))found.unshift({title:item.title,artist:item.artist,url:'',rating:value==='like'?'like':'maybe'});
   }
   save();renderRecommendations();renderFound();renderProfile();
   if(value==='like'||value==='okay'||value==='dislike')refreshFeed(true);
  }
 }
 if(target.dataset.remove!==undefined){tracks.splice(Number(target.dataset.remove),1);save();render()}
 if(target.dataset.saveCredit!==undefined){const i=Number(target.dataset.saveCredit),input=document.querySelector('.credit-input[data-index="'+i+'"]');if(input&&tracks[i]){tracks[i].credit=input.value.trim();save();render()}}
 if(target.dataset.vote){const id=target.dataset.vote,val=target.dataset.value;votes[id]=votes[id]===val?'':val;save();renderQueries()}
 if(target.dataset.foundVote!==undefined){const i=Number(target.dataset.foundVote);found[i].rating=found[i].rating===target.dataset.value?'':target.dataset.value;save();renderFound()}
 if(target.dataset.foundRemove!==undefined){found.splice(Number(target.dataset.foundRemove),1);save();renderFound();renderProfile()}
});
save();render();autoRefreshFeed();
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js?v=0.9.7').catch(()=>{}));