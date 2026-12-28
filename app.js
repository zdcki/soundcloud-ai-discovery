const $=id=>document.getElementById(id);
const TRACK_KEY='radar-tracks',FOUND_KEY='radar-found',VOTE_KEY='radar-query-votes';
const esc=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
function readStore(key,fallback){try{const v=JSON.parse(localStorage.getItem(key)||'null');return v??fallback}catch{return fallback}}
function migrateTrack(t){return{title:String(t.title||t.track_title||t.name||''),uploader:String(t.uploader||t.artist||t.username||t.user?.username||''),credit:String(t.credit||t.credited_artist||''),url:String(t.url||t.permalink_url||''),trackId:String(t.trackId||t.track_id||''),rating:t.rating||''}}
let tracks=readStore(TRACK_KEY,[]).map(migrateTrack).filter(t=>t.title||t.uploader);
let found=readStore(FOUND_KEY,[]);
let votes=readStore(VOTE_KEY,{});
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
function save(){localStorage.setItem(TRACK_KEY,JSON.stringify(tracks));localStorage.setItem(FOUND_KEY,JSON.stringify(found));localStorage.setItem(VOTE_KEY,JSON.stringify(votes))}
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
 function add(id,title,description,query,evidence){list.push({id,title,description,query,evidence})}
 if(m.mylancore)add('mylancore','Mylancore и соседняя сцена','9 упоминаний в названиях. Проверим артистов и ремиксеров, работающих рядом с этим звучанием.','mylancore remix russian underground soundcloud',m.mylancore);
 if(m.hoodtrap)add('hoodtrap','Hoodtrap','В библиотеке есть несколько прямых упоминаний hoodtrap. Ищем похожую сцену, не ограничиваясь теми же аккаунтами.','russian hoodtrap underground rap new artists soundcloud',m.hoodtrap);
 if(m.slowed)add('slowed','Slowed / замедленные версии','Замедленные версии встречаются несколько раз. Проверим атмосферный и меланхоличный андеграунд рядом с ними.','dark atmospheric slowed alternative rap soundcloud',m.slowed);
 if(m.opium)add('opium','Мрачные и экспериментальные ремиксы','В двух названиях есть характерная стилистическая пометка. Проверим смежное звучание без копирования этого тега.','dark atmospheric experimental rap remixes soundcloud',m.opium);
 if(m.jerk)add('jerk','Jerk','Есть прямое упоминание Jerk. Это пока слабый сигнал, поэтому направление экспериментальное.','jerk rap underground soundcloud new artists',m.jerk);
 if(m.melancore)add('melancore','Melancore','Встречается прямое упоминание melancore. Проверим родственные меланхоличные интернет-ремиксы.','melancore russian soundcloud underground remix',m.melancore);
 if(m.remix)add('remix','Ремиксы, flips и mashup','В лайках много remix-пометок. Ищем небольших продюсеров и альтернативные версии знакомых треков.','russian underground remix flip mashup soundcloud producers',m.remix);
 add('scene','Новые имена русского SoundCloud-андеграунда','Широкий поиск за пределами аккаунтов, которые уже часто встречаются в лайках.','russian underground soundcloud rap new artists 2026',0);
 return list.sort((a,b)=>(votes[b.id]==='like'?1:0)-(votes[a.id]==='like'?1:0)||(votes[a.id]==='skip'?1:0)-(votes[b.id]==='skip'?1:0)||b.evidence-a.evidence);
}
function renderQueries(){
 if(!tracks.length){$('queryList').innerHTML='<div class="empty">Сначала импортируй библиотеку.</div>';return}
 const list=makeRecommendations();
 $('queryList').innerHTML=list.map(q=>'<div class="query '+(votes[q.id]==='skip'?'query-muted':'')+'"><div><div class="query-title">'+esc(q.title)+'</div><div class="query-desc">'+esc(q.description)+'</div></div><div class="query-actions"><a target="_blank" rel="noopener" href="https://soundcloud.com/search?q='+encodeURIComponent(q.query)+'">Искать ↗</a><button data-vote="'+esc(q.id)+'" data-value="like" class="'+(votes[q.id]==='like'?'selected':'')+'">Больше такого</button><button data-vote="'+esc(q.id)+'" data-value="skip" class="'+(votes[q.id]==='skip'?'selected':'')+'">Не моё</button></div></div>').join('');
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
function render(){renderProfile();renderQueries();renderTracks();renderFound()}
$('fileInput').addEventListener('change',async e=>{
 const file=e.target.files[0];if(!file)return;
 try{const raw=await file.text();let data;if(file.name.toLowerCase().endsWith('.csv'))data=parseCSV(raw);else data=JSON.parse(raw);
 const normal=normaliseRows(data);if(!normal.length)throw new Error('В файле не нашёл строк с названиями треков.');
 const unique=uniqueTracks(normal);tracks=unique.tracks;save();render();
 $('importStatus').textContent='Импортировано '+tracks.length+' треков'+(unique.duplicates?' · повторов убрано: '+unique.duplicates:'')+'.';
 }catch(err){$('importStatus').textContent='Ошибка импорта: '+err.message}
});
$('analyzeBtn').onclick=render;$('refreshQueries').onclick=renderQueries;$('trackFilter').addEventListener('input',renderTracks);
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
 if(target.dataset.remove!==undefined){tracks.splice(Number(target.dataset.remove),1);save();render()}
 if(target.dataset.saveCredit!==undefined){const i=Number(target.dataset.saveCredit),input=document.querySelector('.credit-input[data-index="'+i+'"]');if(input&&tracks[i]){tracks[i].credit=input.value.trim();save();render()}}
 if(target.dataset.vote){const id=target.dataset.vote,val=target.dataset.value;votes[id]=votes[id]===val?'':val;save();renderQueries()}
 if(target.dataset.foundVote!==undefined){const i=Number(target.dataset.foundVote);found[i].rating=found[i].rating===target.dataset.value?'':target.dataset.value;save();renderFound()}
 if(target.dataset.foundRemove!==undefined){found.splice(Number(target.dataset.foundRemove),1);save();renderFound();renderProfile()}
});
save();render();
if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));