const $=id=>document.getElementById(id);
const TRACK_KEY='radar-tracks',FOUND_KEY='radar-found';
const STATION_OFFSET_KEY='radar-station-offset-v1',ACTIVE_STATION_KEY='radar-station-active-v1';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function readStore(key,fallback){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v??fallback}catch{return fallback}}
function migrateTrack(t){return{title:String(t.title||t.track_title||t.name||''),uploader:String(t.uploader||t.artist||t.username||t.user?.username||''),credit:String(t.credit||t.credited_artist||''),url:String(t.url||t.permalink_url||''),trackId:String(t.trackId||t.track_id||''),rating:t.rating||''}}
let tracks=readStore(TRACK_KEY,[]).map(migrateTrack).filter(t=>t.title||t.uploader);
let found=readStore(FOUND_KEY,[]);
let stationOffset=Number(readStore(STATION_OFFSET_KEY,0))||0;
let activeStationId=String(readStore(ACTIVE_STATION_KEY,'')||'');
let stationWidget=null,stationWidgetReady=false,stationPlaying=false;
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
function save(){localStorage.setItem(TRACK_KEY,JSON.stringify(tracks));localStorage.setItem(FOUND_KEY,JSON.stringify(found));localStorage.setItem(STATION_OFFSET_KEY,JSON.stringify(stationOffset));localStorage.setItem(ACTIVE_STATION_KEY,JSON.stringify(activeStationId))}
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
function stationUrlForTrack(track){
 const id=String(track.trackId||'').trim();
 if(!/^\d+$/.test(id))return '';
 return 'https://soundcloud.com/discover/sets/track-stations:'+id;
}
function isSafeStationSeed(track){
 const searchable=cleanText([track.title,track.uploader,track.credit].join(' '));
 const excluded=/\b(weed|marijuana|cannabis|cocaine|heroin|fentanyl|meth|methamphetamine|xanax|percocet|oxy|lean|opium|alcohol|vodka|beer|wine|tobacco|nicotine|vape|cigarette|pills|drug|drugs|gun|guns|pistol|rifle|knife|suicide|self harm)\b/i;
 return !excluded.test(searchable);
}
function getStationCandidates(){
 const counts=wordCount(),features=markerDefs.filter(m=>m.id!=='opium'),seen=new Set();
 return tracks.map((track,index)=>{
  const stationUrl=stationUrlForTrack(track);
  const trackUrl=safeSoundCloudUrl(track.url);
  if(!stationUrl||!trackUrl||!isSafeStationSeed(track))return null;
  const id=String(track.trackId);
  if(seen.has(id))return null;
  seen.add(id);
  const hits=features.filter(m=>m.re.test(track.title));
  const score=hits.reduce((sum,m)=>sum+Math.min(7,1.5+(counts[m.id]||1)*0.45),0);
  return {id,title:track.title,uploader:track.uploader||'',stationUrl,trackUrl,score,index,hits:hits.map(m=>m.label)};
 }).filter(Boolean).sort((a,b)=>b.score-a.score||a.index-b.index);
}
function getVisibleStations(all){
 if(!all.length)return [];
 const count=Math.min(8,all.length),start=stationOffset%all.length;
 const rotated=all.slice(start).concat(all.slice(0,start)),chosen=[],uploaders=new Set(),ids=new Set();
 for(const item of rotated){
  const uploader=cleanText(item.uploader);
  if(ids.has(item.id)||(uploader&&uploaders.has(uploader)))continue;
  chosen.push(item);ids.add(item.id);if(uploader)uploaders.add(uploader);
  if(chosen.length>=count)break;
 }
 if(chosen.length<count)for(const item of rotated){if(ids.has(item.id))continue;chosen.push(item);ids.add(item.id);if(chosen.length>=count)break}
 return chosen;
}
function stationWidgetUrl(trackId){
 const trackResource='https://api.soundcloud.com/tracks/'+encodeURIComponent(String(trackId));
 const params=new URLSearchParams({url:trackResource,color:'ff784f',auto_play:'false',hide_related:'true',show_comments:'false',show_user:'true',show_reposts:'false',show_artwork:'true',visual:'true',sharing:'true',download:'false'});
 return 'https://w.soundcloud.com/player/?'+params.toString();
}
function updateStationControls(){
 const play=$('stationPlayPause');
 const canSwitch=getStationCandidates().length>1;
 if(play){play.disabled=!stationWidgetReady;play.textContent=stationPlaying?'Пауза':'Воспроизвести'}
 const prev=$('stationPrev'),next=$('stationNext');
 if(prev)prev.disabled=!canSwitch;
 if(next)next.disabled=!canSwitch;
}
function updateStationNowPlaying(){
 if(!stationWidget||!stationWidgetReady)return;
 try{stationWidget.getCurrentSound(sound=>{
  if(!sound)return;
  $('stationNowTitle').textContent=sound.title||'Станция SoundCloud';
  const artist=sound.user?.username||sound.publisher_metadata?.artist||'';
  $('stationNowMeta').textContent=artist?'Сейчас играет · '+artist:'Сейчас играет в радиостанции';
 })}catch{}
}
function bindStationWidget(){
 const iframe=$('stationPlayerFrame');
 stationWidget=null;stationWidgetReady=false;stationPlaying=false;updateStationControls();
 if(!iframe||!window.SC||!window.SC.Widget){
  $('stationStatus').textContent='Встроенное управление не загрузилось. Сам плеер SoundCloud остаётся доступен выше.';
  return;
 }
 try{
  stationWidget=window.SC.Widget(iframe);
  stationWidget.bind(window.SC.Widget.Events.READY,()=>{
   stationWidgetReady=true;updateStationControls();updateStationNowPlaying();
   $('stationStatus').textContent='Встроенный плеер SoundCloud готов.';
  });
  stationWidget.bind(window.SC.Widget.Events.PLAY,()=>{stationPlaying=true;updateStationControls();updateStationNowPlaying()});
  stationWidget.bind(window.SC.Widget.Events.PAUSE,()=>{stationPlaying=false;updateStationControls()});
  stationWidget.bind(window.SC.Widget.Events.FINISH,()=>{stationPlaying=false;updateStationControls()});
  stationWidget.bind(window.SC.Widget.Events.ERROR,()=>{$('stationStatus').textContent='SoundCloud не смог загрузить этот трек. Открой его напрямую или выбери другой лайк.'});
 }catch{
  stationWidget=null;stationWidgetReady=false;updateStationControls();
  $('stationStatus').textContent='Не удалось подключить управление плеером.';
 }
}
function selectStation(id){activeStationId=id;save();renderRecommendations()}
function moveStation(direction){
 const all=getStationCandidates();
 if(all.length<2)return;
 let index=all.findIndex(item=>item.id===activeStationId);
 if(index<0)index=0;
 const next=all[(index+direction+all.length)%all.length];
 activeStationId=next.id;save();renderRecommendations();
}
function renderRecommendations(){
 const count=$('recommendationCount'),list=$('recommendationList');
 if(!count||!list)return;
 if(!tracks.length){
  count.textContent='НУЖЕН ИМПОРТ';
  $('stationPlayerHost').innerHTML='<div class="empty">Импортируй лайки SoundCloud, чтобы собрать радиостанции.</div>';
  $('stationNowTitle').textContent='Трек пока не выбран';$('stationNowMeta').textContent='';
  $('stationOpenLink').hidden=true;$('stationTrackLink').hidden=true;list.innerHTML='<div class="empty">Здесь появятся станции на основе твоих лайков.</div>';
  $('stationStatus').textContent='Жду импорт библиотеки.';return;
 }
 const all=getStationCandidates(),visible=getVisibleStations(all);
 count.textContent=all.length+' ИСТОЧНИКОВ';
 if(!all.length){
  $('stationPlayerHost').innerHTML='<div class="empty">В импорте не нашлось треков с числовым SoundCloud ID. Для этих станций нужен полный экспорт с полем id.</div>';
  $('stationNowTitle').textContent='Нет доступных отправных треков';$('stationNowMeta').textContent='';
  $('stationOpenLink').hidden=true;$('stationTrackLink').hidden=true;list.innerHTML='<div class="empty">Проверь, что импортирован полный экспорт SoundCloud.</div>';
  $('stationStatus').textContent='Нет подходящих треков для запуска станции.';return;
 }
 let selected=all.find(item=>item.id===activeStationId);
 if(!selected||!visible.some(item=>item.id===selected.id)){
  selected=visible[0];activeStationId=selected.id;
  localStorage.setItem(ACTIVE_STATION_KEY,JSON.stringify(activeStationId));
 }
 $('stationNowTitle').textContent=selected.title;
 $('stationNowMeta').textContent='Исходный трек из твоих лайков'+(selected.uploader?' · аккаунт: '+selected.uploader:'');
 $('stationOpenLink').href=selected.stationUrl;$('stationOpenLink').hidden=false;
 $('stationTrackLink').href=selected.trackUrl;$('stationTrackLink').hidden=false;
 const currentFrame=$('stationPlayerFrame');
 if(!currentFrame||currentFrame.dataset.stationId!==selected.id){
  const src=stationWidgetUrl(selected.id);
  $('stationPlayerHost').innerHTML='<iframe id="stationPlayerFrame" data-station-id="'+esc(selected.id)+'" title="Плеер SoundCloud: '+esc(selected.title)+'" loading="eager" scrolling="no" frameborder="0" allow="autoplay" src="'+esc(src)+'"></iframe>';
  $('stationStatus').textContent='Загружаю исходный трек в плеер SoundCloud…';
  requestAnimationFrame(bindStationWidget);
 }else $('stationStatus').textContent=stationWidgetReady?'Плеер SoundCloud готов.':'Станция выбрана.';
 list.innerHTML=visible.map((item,index)=>{
  const active=item.id===selected.id,tag=item.hits.length?'ПОХОЖЕ НА ТВОЁ':'ИЗ ТВОЕЙ БИБЛИОТЕКИ';
  const details=item.hits.length?item.hits.slice(0,3).join(' · '):'Отправная точка из твоих лайков';
  return '<button type="button" class="station-card'+(active?' active':'')+'" data-station-select="'+esc(item.id)+'" aria-pressed="'+(active?'true':'false')+'"><span class="station-card-top"><span class="station-card-tag">'+tag+'</span><span class="station-card-index">'+String(index+1).padStart(2,'0')+'</span></span><span class="station-card-title">'+esc(item.title)+'</span><span class="station-card-uploader">'+(item.uploader?'Аккаунт: '+esc(item.uploader):'Аккаунт не указан')+'</span><span class="station-card-meta">'+esc(details)+'</span><span class="station-card-action">'+(active?'Сейчас в плеере':'Запустить станцию')+' ↗</span></button>';
 }).join('');
}
function rotateStations(){
 const all=getStationCandidates();if(all.length<2)return;
 stationOffset=(stationOffset+8)%all.length;activeStationId='';save();renderRecommendations();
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
$('shuffleStations').addEventListener('click',rotateStations);
$('stationPrev').addEventListener('click',()=>moveStation(-1));
$('stationNext').addEventListener('click',()=>moveStation(1));
$('stationPlayPause').addEventListener('click',()=>{if(stationWidgetReady&&stationWidget)stationWidget.toggle()});
$('fileInput').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{
  const raw=await file.text();let data;
  if(file.name.toLowerCase().endsWith('.csv'))data=parseCSV(raw);else data=JSON.parse(raw);
  const normal=normaliseRows(data);
  if(!normal.length)throw new Error('В файле не нашёл строк с названиями треков.');
  const unique=uniqueTracks(normal);tracks=unique.tracks;activeStationId='';stationOffset=0;save();render();
  $('importStatus').textContent='Импортировано '+tracks.length+' треков'+(unique.duplicates?' · повторов убрано: '+unique.duplicates:'')+'.';
 }catch(err){$('importStatus').textContent='Ошибка импорта: '+err.message}
});
$('analyzeBtn').onclick=render;
$('trackFilter').addEventListener('input',renderTracks);
$('addTrack').onclick=()=>{
 const title=$('manualTitle').value.trim();if(!title)return;
 tracks.unshift(migrateTrack({title,uploader:$('manualUploader').value.trim(),credit:$('manualCredit').value.trim(),url:$('manualUrl').value.trim()}));
 activeStationId='';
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
 const stationButton=e.target.closest('[data-station-select]');
 if(stationButton){selectStation(stationButton.dataset.stationSelect);return}
 const target=e.target;
 if(target.dataset.remove!==undefined){tracks.splice(Number(target.dataset.remove),1);activeStationId='';save();render()}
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
