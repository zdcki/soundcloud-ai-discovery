const $=id=>document.getElementById(id);
const TRACK_KEY='radar-tracks',FOUND_KEY='radar-found',VOTE_KEY='radar-query-votes',MODE_KEY='radar-mode',REC_VOTE_KEY='radar-rec-votes';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function readStore(key,fallback){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v??fallback}catch{return fallback}}
function migrateTrack(t){return{title:String(t.title||t.track_title||t.name||''),uploader:String(t.uploader||t.artist||t.username||t.user?.username||''),credit:String(t.credit||t.credited_artist||''),url:String(t.url||t.permalink_url||''),trackId:String(t.trackId||t.track_id||''),rating:t.rating||''}}
let tracks=readStore(TRACK_KEY,[]).map(migrateTrack).filter(t=>t.title||t.uploader);
let found=readStore(FOUND_KEY,[]);
let votes=readStore(VOTE_KEY,{});
let mode=readStore(MODE_KEY,'balanced');
let recVotes=readStore(REC_VOTE_KEY,{});
const REC_TRACKS=[{"id":"tw1zen-castle","title":"castle (mylancore)","artist":"Tw1zen!","url":"https://soundcloud.com/prodbytw1zen/castle-mylancore","tag":"Mylancore · близко к вкусу","published":"8 декабря 2026","reason":"Свежий трек с явной пометкой mylancore. Это самый прямой тест на совпадение с этим направлением в твоих лайках."},{"id":"tw1zen-vklube","title":"вклубе (mylancore)","artist":"Tw1zen!","url":"https://soundcloud.com/prodbytw1zen/vklube-mylancore","tag":"Mylancore · близко к вкусу","published":"7 сентября 2026","reason":"Ещё один трек из той же небольшой mylancore-ветки. Добавил отдельно, чтобы сравнить, нравится ли тебе сам звук, а не только один удачный трек."},{"id":"prodwhite-worry","title":"worry mylancore / hoodtrap","artist":"prodwhite","url":"https://soundcloud.com/prodwhite/worry-mylancore-hoodtrap","tag":"Mylancore + hoodtrap","published":"8 мая 2026","reason":"Смешивает два маркера, которые близки к твоим лайкам: mylancore и hoodtrap. SoundCloud относит релиз к Hip-hop & Rap."},{"id":"white-skin","title":"skin hoodtrap / mylancore / dephcore","artist":"white (@prodwhite_)","url":"https://soundcloud.com/prodwhite/skin-hoodtrap-mylancore-dephcore-prodwhite","tag":"Hoodtrap · mylancore · dephcore","published":"21 августа 2025","reason":"Более плотный вариант на стыке hoodtrap, mylancore и dephcore. Это уже соседняя ветка, а не копия знакомого трека."},{"id":"onda-xs","title":"XS [prod. cry 4 me]","artist":"ONDA ANDAR","url":"https://soundcloud.com/onda_andar/xs-prod-cry-4-me-4","tag":"Смежная сцена","published":"12 февраля 2026","reason":"ONDA ANDAR регулярно всплывает в похожих музыкальных станциях рядом с артистами из твоей библиотеки. Взял менее очевидный трек из каталога."},{"id":"onda-type-london","title":"type london [prod. UCV]","artist":"ONDA ANDAR","url":"https://soundcloud.com/onda_andar/type-london","tag":"Смежная сцена","published":"2 октября 2025","reason":"Ещё один переход от твоей текущей сцены к ONDA ANDAR. Это более известная точка входа, чтобы проверить, подходит ли тебе артист вообще."},{"id":"onda-red-weather","title":"red weather [prod. onda andar]","artist":"ONDA ANDAR","url":"https://soundcloud.com/onda_andar/red-weather-prod-onda-andar","tag":"Смежная сцена","published":"16 октября 2025","reason":"Трек того же артиста, который появляется в связанных рекомендациях SoundCloud. Добавлен как альтернативная точка входа."},{"id":"onda-cachalot","title":"cachalot #2016","artist":"ONDA ANDAR","url":"https://soundcloud.com/onda_andar/cachalot","tag":"Смежная сцена","published":"10 апреля 2025","reason":"Ещё один трек из каталога ONDA ANDAR. Нужен не ради статистики, а чтобы проверить, цепляет ли тебя этот соседний звук."}];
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
function save(){localStorage.setItem(TRACK_KEY,JSON.stringify(tracks));localStorage.setItem(FOUND_KEY,JSON.stringify(found));localStorage.setItem(VOTE_KEY,JSON.stringify(votes));localStorage.setItem(MODE_KEY,JSON.stringify(mode));localStorage.setItem(REC_VOTE_KEY,JSON.stringify(recVotes))}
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

function renderRecommendations(){
 if(!tracks.length){$('recommendationCount').textContent='НУЖЕН ИМПОРТ';$('recommendationList').innerHTML='<div class="empty">Импортируй свои лайки, чтобы открыть персональную подборку.</div>';return}
 const clean=s=>String(s||'').toLowerCase().replace(/\\s+/g,' ').trim();
 const list=REC_TRACKS.filter(r=>{
  if(recVotes[r.id])return false;
  const title=clean(r.title);
  return !tracks.some(t=>clean(t.title)===title);
 });
 $('recommendationCount').textContent=list.length+' ТРЕКОВ';
 $('recommendationList').innerHTML=list.length?list.map(r=>'<article class="rec-card"><div class="rec-tag">'+esc(r.tag)+'</div><div class="rec-title">'+esc(r.title)+'</div><div class="rec-artist">'+esc(r.artist)+' · '+esc(r.published)+'</div><p class="rec-reason">'+esc(r.reason)+'</p><div class="rec-actions"><button data-play-rec="'+esc(r.id)+'">Слушать здесь</button><a target="_blank" rel="noopener" href="'+esc(r.url)+'">Открыть в SoundCloud ↗</a><button class="rec-secondary" data-rec-vote="'+esc(r.id)+'" data-value="like">Зашло</button><button class="rec-secondary" data-rec-vote="'+esc(r.id)+'" data-value="skip">Не моё</button><button class="rec-secondary" data-rec-vote="'+esc(r.id)+'" data-value="known">Уже знаю</button></div><div class="rec-player" data-rec-player="'+esc(r.id)+'"></div></article>').join(''):'<div class="empty">Ты уже оценил всю первую подборку. Оценки сохранены на этом устройстве.</div>';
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
 $('foundList').innerHTML=found.length?found.map((t,i)=>'<div class="track"><div class="track-main"><div class="track-title">'+esc(t.title)+'</div><div class="track-meta">'+esc(t.artist||'Артист не указан')+(t.rating==='like'?' · понравился':t.rating==='skip'?' · не зашёл':'')+'</div>'+(t.url?'<div class="track-links"><a target="_blank" rel="noopener" href="'+esc(t.url)+'">Открыть в SoundCloud ↗</a></div>':'')+'</div><div class="track-tools"><div class="found-rating"><button data-found-vote="'+i+'" data-value="like" class="'+(t.rating==='like'?'selected':'')+'">♥</button><button data-found-vote="'+i+'" data-value="skip" class="'+(t.rating==='skip'?'selected':'')+'">×</button></div><button data-found-remove="'+i+'">Убрать</button></div></div>').join(''):'<div class="empty">Пока нет сохранённых находок.</div>';
}
function render(){renderProfile();renderRecommendations();renderQueries();renderSeeds();renderTracks();renderFound()}
$('fileInput').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{const raw=await file.text();let data;if(file.name.toLowerCase().endsWith('.csv'))data=parseCSV(raw);else data=JSON.parse(raw);
 const normal=normaliseRows(data);if(!normal.length)throw new Error('В файле не нашёл строк с названиями треков.');
 const unique=uniqueTracks(normal);tracks=unique.tracks;save();render();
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
 const target=e.target;
 if(target.dataset.playRec!==undefined){
  const rec=REC_TRACKS.find(r=>r.id===target.dataset.playRec);
  const holder=document.querySelector('[data-rec-player="'+target.dataset.playRec+'"]');
  if(rec&&holder){
   if(holder.dataset.loaded==='1'){holder.innerHTML='';holder.dataset.loaded='';target.textContent='Слушать здесь'}
   else{
    const src='https://w.soundcloud.com/player/?url='+encodeURIComponent(rec.url)+'&auto_play=false&hide_related=true&show_comments=false&visual=true';
    holder.innerHTML='<iframe loading="lazy" title="Плеер SoundCloud: '+esc(rec.title)+'" src="'+src+'" allow="autoplay" scrolling="no" frameborder="0"></iframe>';
    holder.dataset.loaded='1';target.textContent='Свернуть плеер';
   }
  }
 }
 if(target.dataset.recVote!==undefined){
  const id=target.dataset.recVote,value=target.dataset.value,rec=REC_TRACKS.find(r=>r.id===id);
  recVotes[id]=value;
  if(value==='like'&&rec&&!found.some(t=>t.url===rec.url))found.unshift({title:rec.title,artist:rec.artist,url:rec.url,rating:'like'});
  save();renderRecommendations();renderFound();renderProfile();
 }
 if(target.dataset.remove!==undefined){tracks.splice(Number(target.dataset.remove),1);save();render()}
 if(target.dataset.saveCredit!==undefined){const i=Number(target.dataset.saveCredit),input=document.querySelector('.credit-input[data-index="'+i+'"]');if(input&&tracks[i]){tracks[i].credit=input.value.trim();save();render()}}
 if(target.dataset.vote){const id=target.dataset.vote,val=target.dataset.value;votes[id]=votes[id]===val?'':val;save();renderQueries()}
 if(target.dataset.foundVote!==undefined){const i=Number(target.dataset.foundVote);found[i].rating=found[i].rating===target.dataset.value?'':target.dataset.value;save();renderFound()}
 if(target.dataset.foundRemove!==undefined){found.splice(Number(target.dataset.foundRemove),1);save();renderFound();renderProfile()}
});
save();render();
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));