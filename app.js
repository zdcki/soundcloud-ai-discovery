const $=id=>document.getElementById(id);
const TRACK_KEY='radar-tracks',FOUND_KEY='radar-found';
const ACTIVE_SEED_KEY='radar-recommendation-seed-v1',EMBED_CACHE_KEY='radar-recommendation-embeds-v1';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function readStore(key,fallback){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v??fallback}catch{return fallback}}
function migrateTrack(t){return{title:String(t.title||t.track_title||t.name||''),uploader:String(t.uploader||t.artist||t.username||t.user?.username||''),credit:String(t.credit||t.credited_artist||''),url:String(t.url||t.permalink_url||''),trackId:String(t.trackId||t.track_id||''),rating:t.rating||''}}
let tracks=readStore(TRACK_KEY,[]).map(migrateTrack).filter(t=>t.title||t.uploader);
let found=readStore(FOUND_KEY,[]);
let activeSeedUrl=String(readStore(ACTIVE_SEED_KEY,'')||'');
let embedCache=readStore(EMBED_CACHE_KEY,{});
let recommendationWidget=null,recommendationWidgetReady=false,currentWidgetTrack=null,embedLoadToken=0;
const markerDefs=[
{id:'remix',label:'Ремиксы / flip',re:/\bremix\b|\bflip\b/i},
{id:'mylancore',label:'Mylancore',re:/mylancore/i},
{id:'slowed',label:'Slowed',re:/slowed/i},
{id:'hoodtrap',label:'Hoodtrap',re:/hoodtrap/i},
{id:'opium',label:'Мрачный remix-тег',re:/opium/i},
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
 return data.map(x=>migrateTrack({title:x.title||x.track_title||x.name||x.track?.title||'',uploader:x.uploader||x.artist||x.username||x.user?.username||x.track?.user?.username||'',credit:x.credited_artist||x.credit||'',url:x.permalink_url||x.url||x.track?.permalink_url||'',trackId:x.track_id||x.id||x.track?.id||''})).filter(t=>t.title||t.uploader);
}
function uniqueTracks(list){
 const seen=new Set(),out=[];
 list.forEach(t=>{const key=t.trackId?'id:'+t.trackId:t.url?'url:'+t.url.split('?')[0]:'text:'+t.title.toLowerCase()+'|'+t.uploader.toLowerCase();if(!seen.has(key)){seen.add(key);out.push(t)}});
 return{tracks:out,duplicates:list.length-out.length};
}
function save(){localStorage.setItem(TRACK_KEY,JSON.stringify(tracks));localStorage.setItem(FOUND_KEY,JSON.stringify(found));localStorage.setItem(ACTIVE_SEED_KEY,JSON.stringify(activeSeedUrl));localStorage.setItem(EMBED_CACHE_KEY,JSON.stringify(embedCache))}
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
function cleanText(s){return String(s||'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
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
function cleanText(s){return String(s||'').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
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
function isSafeRecommendationSeed(track){
 const searchable=cleanText([track.title,track.uploader,track.credit].join(' '));
 const excluded=/\b(weed|marijuana|cannabis|cocaine|heroin|fentanyl|meth|methamphetamine|xanax|percocet|oxy|lean|opium|alcohol|vodka|beer|wine|tobacco|nicotine|vape|cigarette|pills|drug|drugs|gun|guns|pistol|rifle|knife|suicide|self harm)\b/i;
 return !excluded.test(searchable);
}
function getRecommendationSeeds(){
 const counts=wordCount(),features=markerDefs.filter(m=>m.id!=='opium'),seen=new Set();
 const ranked=tracks.map((track,index)=>{
  const url=safeSoundCloudUrl(track.url);
  if(!url||!track.title||!isSafeRecommendationSeed(track)||seen.has(url))return null;
  seen.add(url);
  const hits=features.filter(m=>m.re.test(track.title));
  const score=hits.reduce((sum,m)=>sum+Math.min(7,1.5+(counts[m.id]||1)*0.45),0);
  return {url,title:track.title,uploader:track.uploader||'',index,score,hits:hits.map(m=>m.label)};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||a.index-b.index);
 const chosen=[],uploaders=new Set(),urls=new Set();
 for(const item of ranked){
  const uploader=cleanText(item.uploader);
  if(urls.has(item.url)||(uploader&&uploaders.has(uploader)))continue;
  chosen.push(item);urls.add(item.url);if(uploader)uploaders.add(uploader);
  if(chosen.length>=8)break;
 }
 if(chosen.length<8)for(const item of ranked){
  if(urls.has(item.url))continue;
  chosen.push(item);urls.add(item.url);
  if(chosen.length>=8)break;
 }
 return chosen;
}
async function resolveRecommendationEmbed(value){
 const permalink=safeSoundCloudUrl(value);
 if(!permalink)throw new Error('В исходном лайке нет корректной ссылки SoundCloud.');
 const endpoint='https://soundcloud.com/oembed?format=json&maxheight=450&color=ff784f&url='+encodeURIComponent(permalink);
 const response=await fetch(endpoint,{headers:{Accept:'application/json'},cache:'no-store'});
 if(!response.ok)throw new Error('SoundCloud не смог создать плеер (HTTP '+response.status+').');
 const payload=await response.json();
 const match=String(payload.html||'').match(/<iframe\b[^>]*\bsrc=(?:"([^"]+)"|'([^']+)')/i);
 if(!match)throw new Error('SoundCloud не вернул встроенный плеер. Возможно, у трека отключено встраивание.');
 const rawEmbed=(match[1]||match[2]).replace(/&amp;/g,'&');
 let embed;
 try{embed=new URL(rawEmbed)}catch{throw new Error('SoundCloud вернул некорректную ссылку плеера.')}
 if(embed.protocol!=='https:'||embed.hostname!=='w.soundcloud.com'||!embed.pathname.startsWith('/player/'))throw new Error('Получена недопустимая ссылка плеера.');
 embed.searchParams.set('hide_related','false');
 embed.searchParams.set('show_comments','false');
 embed.searchParams.set('show_user','true');
 embed.searchParams.set('auto_play','false');
 embed.searchParams.set('visual','true');
 return embed.toString();
}
function updateRecommendationActions(){
 const enabled=!!(currentWidgetTrack&&currentWidgetTrack.title);
 ['recommendationSaveCurrent','recommendationLikeCurrent','recommendationSkipCurrent'].forEach(id=>{const el=$(id);if(el)el.disabled=!enabled});
}
function syncCurrentWidgetTrack(){
 if(!recommendationWidget||!recommendationWidgetReady)return;
 try{recommendationWidget.getCurrentSound(sound=>{
  if(!sound)return;
  const title=String(sound.title||'').trim();
  const artist=String(sound.user?.username||sound.publisher_metadata?.artist||'').trim();
  const url=safeSoundCloudUrl(sound.permalink_url||sound.permalinkUrl||'');
  if(!title)return;
  currentWidgetTrack={title,artist,url};
  $('recommendationNowTitle').textContent=title;
  $('recommendationNowMeta').textContent=url?'Сейчас играет в плеере SoundCloud'+(artist?' · '+artist:''):'Текущий трек SoundCloud · прямая ссылка недоступна';
  updateRecommendationActions();
 })}catch{}
}
function bindRecommendationWidget(){
 const iframe=$('recommendationPlayerFrame');
 recommendationWidget=null;recommendationWidgetReady=false;currentWidgetTrack=null;updateRecommendationActions();
 if(!iframe||!window.SC||!window.SC.Widget){
  $('recommendationStatus').textContent='Плеер SoundCloud загружен, но управление находками недоступно.';
  return;
 }
 try{
  recommendationWidget=window.SC.Widget(iframe);
  recommendationWidget.bind(window.SC.Widget.Events.READY,()=>{
   recommendationWidgetReady=true;
   $('recommendationStatus').textContent='Плеер готов. После прослушивания SoundCloud покажет похожие композиции.';
   syncCurrentWidgetTrack();
  });
  recommendationWidget.bind(window.SC.Widget.Events.PLAY,()=>{
   $('recommendationStatus').textContent='Воспроизводится SoundCloud. Похожие треки доступны в самом плеере.';
   syncCurrentWidgetTrack();
  });
  recommendationWidget.bind(window.SC.Widget.Events.FINISH,()=>{
   $('recommendationStatus').textContent='Трек закончился. SoundCloud может показать похожие композиции в плеере.';
   syncCurrentWidgetTrack();
  });
  recommendationWidget.bind(window.SC.Widget.Events.ERROR,()=>{
   $('recommendationStatus').textContent='SoundCloud не смог воспроизвести этот трек. Выбери другой лайк.';
  });
 }catch{
  recommendationWidget=null;recommendationWidgetReady=false;updateRecommendationActions();
  $('recommendationStatus').textContent='Не удалось подключить управление плеером.';
 }
}
function loadRecommendationPlayer(seed){
 const token=++embedLoadToken;
 currentWidgetTrack=null;recommendationWidget=null;recommendationWidgetReady=false;updateRecommendationActions();
 $('recommendationPlayerHost').innerHTML='<div class="empty">Подключаю плеер SoundCloud…</div>';
 $('recommendationNowTitle').textContent=seed.title;
 $('recommendationNowMeta').textContent='Отправной лайк из твоей библиотеки'+(seed.uploader?' · аккаунт: '+seed.uploader:'');
 $('recommendationOpenLink').href=seed.url;$('recommendationOpenLink').hidden=false;
 $('recommendationStatus').textContent='Получаю официальный встроенный плеер…';
 (async()=>{
  try{
   let src=embedCache[seed.url];
   if(!src){src=await resolveRecommendationEmbed(seed.url);embedCache[seed.url]=src;save()}
   if(token!==embedLoadToken)return;
   $('recommendationPlayerHost').innerHTML='<iframe id="recommendationPlayerFrame" data-seed-url="'+esc(seed.url)+'" title="SoundCloud: '+esc(seed.title)+'" loading="eager" scrolling="no" frameborder="0" allow="autoplay" src="'+esc(src)+'"></iframe>';
   $('recommendationStatus').textContent='Трек загружен. SoundCloud подберёт похожие композиции внутри плеера.';
   requestAnimationFrame(bindRecommendationWidget);
  }catch(error){
   if(token!==embedLoadToken)return;
   $('recommendationPlayerHost').innerHTML='<div class="empty">Не удалось встроить этот трек. Открой его напрямую в SoundCloud или выбери другой лайк.</div>';
   $('recommendationStatus').textContent=error?.message||'Ошибка загрузки SoundCloud.';
  }
 })();
}
function selectRecommendationSeed(url){
 activeSeedUrl=url;save();renderRecommendations();
}
function saveCurrentWidgetTrack(rating){
 if(!currentWidgetTrack||!currentWidgetTrack.title)return;
 const item={title:currentWidgetTrack.title,artist:currentWidgetTrack.artist||'',url:currentWidgetTrack.url||'',rating:rating||''};
 const existing=found.find(x=>(item.url&&safeSoundCloudUrl(x.url)===item.url)||(!item.url&&cleanText(x.title)===cleanText(item.title)&&cleanText(x.artist)===cleanText(item.artist)));
 if(existing){if(rating)existing.rating=rating}
 else found.unshift(item);
 save();renderFound();renderProfile();
 $('recommendationStatus').textContent=rating==='like'?'Отметил трек как понравившийся и сохранил в находки.':rating==='skip'?'Сохранил оценку «не моё».':'Сохранил трек в находки.';
}
function renderRecommendations(){
 const count=$('recommendationCount'),list=$('recommendationList');
 if(!count||!list)return;
 if(!tracks.length){
  count.textContent='НУЖЕН ИМПОРТ';
  $('recommendationNowTitle').textContent='Сначала добавь свои лайки';
  $('recommendationNowMeta').textContent='';
  $('recommendationOpenLink').hidden=true;
  $('recommendationPlayerHost').innerHTML='<div class="empty">Импортируй CSV или JSON с лайками SoundCloud.</div>';
  $('recommendationStatus').textContent='Жду импорт библиотеки.';
  list.innerHTML='<div class="empty">Здесь появятся отправные треки из твоей библиотеки.</div>';
  return;
 }
 const all=getRecommendationSeeds();
 count.textContent=all.length+' ОТПРАВНЫХ ЛАЙКОВ';
 if(!all.length){
  $('recommendationNowTitle').textContent='Нет ссылок SoundCloud';
  $('recommendationNowMeta').textContent='';
  $('recommendationOpenLink').hidden=true;
  $('recommendationPlayerHost').innerHTML='<div class="empty">В импорте не нашлось общедоступных ссылок на треки SoundCloud. Для плеера нужна ссылка на сам трек.</div>';
  $('recommendationStatus').textContent='Проверь, что экспорт содержит permalink_url.';
  list.innerHTML='<div class="empty">Не удалось выбрать отправные треки.</div>';
  return;
 }
 let selected=all.find(item=>item.url===activeSeedUrl);
 if(!selected){selected=all[0];activeSeedUrl=selected.url;localStorage.setItem(ACTIVE_SEED_KEY,JSON.stringify(activeSeedUrl))}
 const currentFrame=$('recommendationPlayerFrame');
 if(!currentFrame||currentFrame.dataset.seedUrl!==selected.url)loadRecommendationPlayer(selected);
 else{
  $('recommendationNowTitle').textContent=selected.title;
  $('recommendationNowMeta').textContent='Отправной лайк из твоей библиотеки'+(selected.uploader?' · аккаунт: '+selected.uploader:'');
  $('recommendationOpenLink').href=selected.url;$('recommendationOpenLink').hidden=false;
 }
 list.innerHTML=all.map((item,index)=>{
  const active=item.url===selected.url;
  const details=item.hits.length?item.hits.slice(0,3).join(' · '):'Подбор похожих композиций по этому лайку';
  return '<button type="button" class="recommendation-seed'+(active?' active':'')+'" data-seed-select="'+esc(item.url)+'" aria-pressed="'+(active?'true':'false')+'"><span class="recommendation-seed-top"><span class="recommendation-seed-tag">ОТПРАВНОЙ ЛАЙК</span><span class="recommendation-seed-index">'+String(index+1).padStart(2,'0')+'</span></span><span class="recommendation-seed-title">'+esc(item.title)+'</span><span class="recommendation-seed-uploader">'+(item.uploader?'Аккаунт: '+esc(item.uploader):'Аккаунт не указан')+'</span><span class="recommendation-seed-meta">'+esc(details)+'</span><span class="recommendation-seed-action">'+(active?'Выбран':'Подобрать похожее')+' ↗</span></button>';
 }).join('');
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
  const link=direct?'<div class="track-links"><a target="_blank" rel="noopener" href="'+esc(direct)+'">Открыть в SoundCloud ↗</a></div>':'<div class="track-meta">Прямая ссылка SoundCloud не сохранена.</div>';
  return '<div class="track"><div class="track-main"><div class="track-title">'+esc(t.title)+'</div><div class="track-meta">'+esc(t.artist||'Артист не указан')+(t.rating==='like'?' · понравился':t.rating==='skip'?' · не зашёл':t.rating==='maybe'?' · на потом':'')+'</div>'+link+'</div><div class="track-tools"><div class="found-rating"><button data-found-vote="'+i+'" data-value="like" class="'+(t.rating==='like'?'selected':'')+'">♥</button><button data-found-vote="'+i+'" data-value="skip" class="'+(t.rating==='skip'?'selected':'')+'">×</button></div><button data-found-remove="'+i+'">Убрать</button></div></div>';
 }).join(''):'<div class="empty">Пока нет сохранённых находок.</div>';
}
function render(){renderProfile();renderRecommendations();renderTracks();renderFound()}
$('recommendationSaveCurrent').addEventListener('click',()=>saveCurrentWidgetTrack(''));
$('recommendationLikeCurrent').addEventListener('click',()=>saveCurrentWidgetTrack('like'));
$('recommendationSkipCurrent').addEventListener('click',()=>saveCurrentWidgetTrack('skip'));
$('fileInput').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  const raw=await file.text();let data;
  if(file.name.toLowerCase().endsWith('.csv'))data=parseCSV(raw);else data=JSON.parse(raw);
  const normal=normaliseRows(data);
  if(!normal.length)throw new Error('В файле не нашёл строк с названиями треков.');
  const unique=uniqueTracks(normal);tracks=unique.tracks;activeSeedUrl='';save();render();
  $('importStatus').textContent='Импортировано '+tracks.length+' треков'+(unique.duplicates?' · повторов убрано: '+unique.duplicates:'')+'.';
 }catch(err){$('importStatus').textContent='Ошибка импорта: '+err.message}
});
$('analyzeBtn').onclick=render;
$('trackFilter').addEventListener('input',renderTracks);
$('addTrack').onclick=()=>{
 const title=$('manualTitle').value.trim();if(!title)return;
 tracks.unshift(migrateTrack({title,uploader:$('manualUploader').value.trim(),credit:$('manualCredit').value.trim(),url:$('manualUrl').value.trim()}));
 activeSeedUrl='';
 $('manualTitle').value='';$('manualUploader').value='';$('manualCredit').value='';$('manualUrl').value='';
 save();render();
};
$('addFound').onclick=()=>{
 const title=$('foundTitle').value.trim();if(!title)return;
 found.unshift({title,artist:$('foundArtist').value.trim(),url:$('foundUrl').value.trim(),rating:''});
 $('foundTitle').value='';$('foundArtist').value='';$('foundUrl').value='';
 save();renderFound();renderProfile();
};
document.addEventListener('click',e=>{
 const seedButton=e.target.closest('[data-seed-select]');
 if(seedButton){selectRecommendationSeed(seedButton.dataset.seedSelect);return}
 const target=e.target;
 if(target.dataset.remove!==undefined){tracks.splice(Number(target.dataset.remove),1);activeSeedUrl='';save();render()}
 if(target.dataset.saveCredit!==undefined){
  const i=Number(target.dataset.saveCredit),input=document.querySelector('.credit-input[data-index="'+i+'"]');
  if(input&&tracks[i]){tracks[i].credit=input.value.trim();save();render()}
 }
 if(target.dataset.foundVote!==undefined){
  const i=Number(target.dataset.foundVote);
  found[i].rating=found[i].rating===target.dataset.value?'':target.dataset.value;
  save();renderFound();
 }
 if(target.dataset.foundRemove!==undefined){found.splice(Number(target.dataset.foundRemove),1);save();renderFound();renderProfile()}
});
save();render();
