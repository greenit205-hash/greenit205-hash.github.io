'use strict';
{
const WERSJA='1.0.0';
let PR=null,rooms=[],pts=[],LV=[],KON=[],TABS=[],imgs=[];
const $=i=>document.getElementById(i), NS='http://www.w3.org/2000/svg';
const h=(t,p={},...c)=>{const e=document.createElement(t);for(const k in p){const v=p[k];if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(v===true)e.setAttribute(k,'');else if(v!==false&&v!=null)e.setAttribute(k,v)}e.append(...c.flat(9).filter(x=>x!=null&&x!==false));return e};
const s=(t,p={},x)=>{const e=document.createElementNS(NS,t);for(const k in p)e.setAttribute(k,p[k]);if(x!=null)e.textContent=x;return e};
const num=x=>{const n=parseFloat(String(x??'').replace(',','.').replace(/\s/g,''));return isFinite(n)?n:0};
const pl=(n,d=1)=>n.toLocaleString('pl-PL',{maximumFractionDigits:d});
const clone=x=>JSON.parse(JSON.stringify(x));
const hhmm=()=>new Date().toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit'});

/* ---------- zapis ----------
   1. każda zmiana od razu do pamięci przeglądarki (IndexedDB, z drugą kopią w localStorage)
   2. co 30 s plik w wybranym folderze tabletu
   3. co 30 s prywatne repozytorium na GitHubie, gdy jest internet */
const D={},CO=30000,S={tab:{c:'ok'},fol:{c:'',m:'Nie wybrano folderu'},gh:{c:'',m:'Nie połączono'}};
let idb=null,rev=0,lsOk=true,cfg={},dir=null;
const req=q=>new Promise((r,j)=>{q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});
const openDb=()=>new Promise((r,j)=>{const q=indexedDB.open('wizja-se',1);q.onupgradeneeded=()=>{for(const s of['proj','dane','foto','wersje','conf'])q.result.createObjectStore(s)};q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error);q.onblocked=()=>j(new Error('blocked'))});
const put=(st,k,v)=>new Promise((r,j)=>{if(!idb)return j(new Error('brak bazy'));const t=idb.transaction(st,'readwrite',{durability:'strict'});t.objectStore(st).put(v,k);t.oncomplete=()=>r();t.onerror=t.onabort=()=>j(t.error)});
const getK=(st,k)=>idb?req(idb.transaction(st).objectStore(st).get(k)):Promise.resolve(undefined);
const delK=(st,k)=>req(idb.transaction(st,'readwrite').objectStore(st).delete(k));
const range=()=>IDBKeyRange.bound(PR.id+'|',PR.id+'|\uffff');
async function allOf(st){const o=idb.transaction(st).objectStore(st),[k,v]=await Promise.all([req(o.getAllKeys(range())),req(o.getAll(range()))]);return k.map((x,i)=>[x.slice(PR.id.length+1),v[i]])}
const rec=k=>D[k]?.v||{};
const going={},queued={};
function keep(k){rev++;
  try{localStorage.setItem(`wz:${PR.id}:${k}`,JSON.stringify(D[k]));lsOk=true}catch{lsOk=false}
  if(going[k]){queued[k]=1;return}going[k]=1;S.tab.c='wait';
  put('dane',PR.id+'|'+k,D[k]).then(()=>{going[k]=0;if(queued[k]){queued[k]=0;rev--;keep(k)}else if(!Object.values(going).some(Boolean)){S.tab={c:'ok',t:Date.now()};stat()}},
    e=>{going[k]=queued[k]=0;S.tab={c:lsOk?'wait':'bad',m:lsOk?'Zapis tylko w pamięci zapasowej':'Tablet nie przyjmuje zapisu: '+(e?.name||e)};stat();if(!lsOk)bar('Tablet nie zapisuje danych. Pobierz kopię, zanim zamkniesz aplikację.',['Pobierz kopię',saveJson])})}
function edit(k,fn){const v=clone(rec(k));fn(v);D[k]={v,t:Math.max(Date.now(),(D[k]?.t||0)+1)};keep(k);stat();refresh(k)}
/* scalanie: przy każdym wpisie wygrywa nowszy */
function merge(dane){let n=0;for(const k in dane||{}){const r=dane[k];if(!/^[a-z]+_\w+$/.test(k)||!r||typeof r.t!=='number'||typeof r.v!=='object')continue;if(!D[k]||r.t>D[k].t){D[k]={v:r.v||{},t:r.t};keep(k);refresh(k,true);n++}}stat();return n}
const dump=()=>JSON.stringify({format:'wizja-kopia',wersja:2,projekt:PR.id,nazwa:PR.nazwa,zapis:new Date().toISOString(),dane:Object.fromEntries(Object.entries(D).map(([k,e])=>[k,{v:e.v,t:e.t}]))});
const has=()=>Object.keys(D).length>0;
const stamp=(d=new Date())=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}_${String(d.getHours()).padStart(2,'0')}-${String(d.getMinutes()).padStart(2,'0')}`;
const at=t=>t?new Date(t).toLocaleTimeString('pl-PL',{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'';
function stat(){const e=$('st');if(e)[S.tab,S.fol,S.gh].forEach((s,i)=>e.children[i].firstChild.className=s.c);if($('lay')&&!(cfg.gh&&ghBusy&&$('ght')))layers()}
function bar(t,...b){$('bar').hidden=!t;if(t)$('bar').replaceChildren(h('span',{style:'flex:1;min-width:200px'},t),...b.map(([n,f])=>h('button',{onclick:f},n)))}

/* folder na tablecie */
async function wr(d,name,data){const f=await d.getFileHandle(name,{create:true}),w=await f.createWritable();await w.write(data);await w.close();const r=await f.getFile(),n=typeof data==='string'?new Blob([data]).size:data.size;if(r.size!==n)throw new Error('Plik niepełny: '+name)}
let ab=0,folRev=-1,folDay=0,folBusy=false;
let autoRev=-1,autoT=0;const noDir=!window.showDirectoryPicker;
function auto(){if(!cfg.auto)return;if(rev!==autoRev&&has()&&Date.now()-autoT>600000){saveJson();autoRev=rev;autoT=Date.now()}S.fol={c:'ok',t:autoT||Date.now()};stat()}
async function folder(){if(noDir)return auto();if(!dir||folBusy)return;folBusy=true;try{
    if((await dir.queryPermission?.({mode:'readwrite'})??'granted')!=='granted'){S.fol={c:'bad',m:'Folder czeka na zgodę',t:S.fol.t,ask:1};bar('Kopie do folderu są wstrzymane.',['Wznów',askDir]);return}
    if(rev!==folRev&&has()){const r=rev,x=dump();await wr(dir,`${PR.id}_kopia_${ab?'B':'A'}.json`,x);ab^=1;if(Date.now()-folDay>300000){await wr(dir,`${PR.id}_${stamp()}.json`,x);folDay=Date.now()}folRev=r}
    let fd=null;for(const[id,p]of await allOf('foto')){if(p.fs)continue;fd??=await dir.getDirectoryHandle(PR.id+'_zdjecia',{create:true});await wr(fd,p.name,p.b);await put('foto',PR.id+'|'+id,{...await getK('foto',PR.id+'|'+id),fs:1})}
    S.fol={c:'ok',t:Date.now()}}
  catch(e){S.fol={c:'bad',m:'Błąd folderu: '+(e?.message||e?.name),t:S.fol.t};if(e?.name==='NotFoundError')bar('Folder z kopiami zniknął. Wybierz go ponownie.',['Wybierz folder',pickDir])}finally{folBusy=false;stat()}}
async function askDir(){try{if(await dir.requestPermission({mode:'readwrite'})==='granted'){bar('');await folder()}}catch(e){say('Folder nie dostał zgody.')}}
async function pickDir(){if(!window.showDirectoryPicker)return say('Ta przeglądarka nie pozwala zapisywać do folderu.');try{dir=await showDirectoryPicker({id:'wizja',mode:'readwrite',startIn:'documents'});cfg.dir=dir;await put('conf','dir',dir);folRev=-1;folDay=0;for(const[id,p]of await allOf('foto'))await put('foto',PR.id+'|'+id,{...p,fs:0});bar('');await folder();if(S.fol.c==='ok')say('Folder działa. Kopia robi się co 30 sekund.')}catch(e){if(e?.name!=='AbortError')say('Nie udało się użyć tego folderu: '+(e?.message||e))}}

/* GitHub: prywatne repozytorium na dane */
let ghRev=-1,ghSha=null,ghTag='',ghBusy=false,ghPull=0;
const api=(p,o={})=>{const c=new AbortController(),t=setTimeout(()=>c.abort(),25000);return fetch('https://api.github.com/repos/'+cfg.gh.repo+p,{...o,cache:'no-store',signal:c.signal,headers:{Authorization:'Bearer '+cfg.gh.token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...o.headers}}).finally(()=>clearTimeout(t))};
const b64=async b=>{const u=new Uint8Array(await new Blob([b]).arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)};
const unb=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g,'')),c=>c.charCodeAt(0)));
const bad=async r=>{let m='';try{m=(await r.json()).message}catch{}const e=new Error({401:'Token jest nieważny lub wygasł',403:/rate limit/i.test(m)?'GitHub prosi o przerwę, spróbuję za chwilę':'Token nie ma prawa zapisu',404:'Nie widzę repozytorium'}[r.status]||`GitHub: ${r.status} ${m}`);e.s=r.status;return e};
async function pull(){const f=`/contents/${PR.id}/dane.json`,r=await api(f,{headers:ghTag?{'If-None-Match':ghTag}:{}});if(r.status===304)return;if(r.status===404){ghSha=null;return}if(!r.ok)throw await bad(r);
  const j=await r.json();let x=j.content?unb(j.content):'';if(!x){const q=await api(f,{headers:{Accept:'application/vnd.github.raw+json'}});if(!q.ok)throw await bad(q);x=await q.text()}
  const o=JSON.parse(x),n=merge(o.dane);ghSha=j.sha;ghTag=r.headers.get('etag')||'';if(n)say(`Pobrane z GitHuba: ${n} nowszych wpisów.`)}
async function github(){if(!cfg.gh||ghBusy)return;if(!navigator.onLine){S.gh={c:'wait',m:'Brak internetu, wyśle się później',t:S.gh.t};return stat()}ghBusy=true;try{
    if(ghPull===0||Date.now()-ghPull>60000){await pull();ghPull=Date.now()}
    if(rev!==ghRev&&has())for(let i=0;i<3;i++){const n=rev,r=await api(`/contents/${PR.id}/dane.json`,{method:'PUT',body:JSON.stringify({message:`${PR.id}: kopia ${stamp()}`,content:await b64(dump()),...(ghSha?{sha:ghSha}:{})})});
      if(r.ok){ghSha=(await r.json()).content.sha;ghTag='';ghRev=n;break}if(r.status!==409&&r.status!==422||i===2)throw await bad(r);ghTag='';await pull()}
    for(const[id,p]of await allOf('foto')){if(p.gh)continue;const r=await api(`/contents/${PR.id}/zdjecia/${encodeURIComponent(p.name)}`,{method:'PUT',body:JSON.stringify({message:`${PR.id}: zdjęcie`,content:await b64(p.b)})});if(!r.ok&&r.status!==422)throw await bad(r);await put('foto',PR.id+'|'+id,{...await getK('foto',PR.id+'|'+id),gh:1})}
    S.gh={c:'ok',t:Date.now()}}
  catch(e){S.gh=e.s?{c:'bad',m:e.message,t:S.gh.t}:{c:'wait',m:'Brak połączenia, spróbuję za 30 s',t:S.gh.t}}finally{ghBusy=false;stat()}}
async function ghJoin(repo,token,out){out.textContent='Sprawdzam…';repo=repo.trim().replace(/^https:\/\/github\.com\//,'').replace(/(\.git)?\/?$/,'');if(!/^[\w.-]+\/[\w.-]+$/.test(repo)||!token.trim())return out.textContent='Wpisz repozytorium jako nazwa-konta/nazwa-repozytorium oraz token.';
  const old=cfg.gh;ghBusy=true;cfg.gh={repo,token:token.trim()};try{const r=await api('');if(!r.ok)throw await bad(r);const j=await r.json();if(!j.private)throw new Error('To repozytorium jest publiczne. Dane szkoły może przyjąć tylko prywatne.');if(j.permissions&&!j.permissions.push)throw new Error('Token nie ma prawa zapisu do tego repozytorium.');
    await put('conf','gh',cfg.gh);ghRev=-1;ghSha=null;ghTag='';ghPull=0;ghBusy=false;await github();if(S.gh.c!=='ok')throw new Error(S.gh.m);pageKopia();say('GitHub działa. Kopia wysyła się co 30 sekund.')}
  catch(e){ghBusy=false;cfg.gh=old;if(!old)await delK('conf','gh');S.gh=old?S.gh:{c:'',m:'Nie połączono'};stat();out.textContent=e.s||!(e instanceof TypeError)?e.message:'Brak połączenia z GitHubem.'}}

/* wersje w pamięci tabletu: co 5 minut, ostatnie 60 */
let verRev=-1,verT=0;async function version(now){if(!idb||!has()||rev===verRev||(!now&&Date.now()-verT<300000))return;const t=Date.now();await put('wersje',PR.id+'|'+t,dump());verRev=rev;verT=t;const k=await req(idb.transaction('wersje').objectStore('wersje').getAllKeys(range()));for(const x of k.slice(0,-60))await delK('wersje',x)}
let ticking=false;async function tick(){if(!PR||ticking)return;ticking=true;try{await version().catch(()=>{});await Promise.all([folder(),github()])}finally{ticking=false}}

/* ---------- zdjęcia: oryginał zostaje w tablecie, kopie idą do folderu i na GitHub ---------- */
const url={};
async function photoUrl(id){if(url[id])return url[id];let p=await getK('foto',PR.id+'|'+id);
  if(!p&&cfg.gh&&navigator.onLine){const m=Object.values(D).flatMap(e=>e.v.foto||[]).find(x=>x.id===id);try{const r=m?.f&&await api(`/contents/${PR.id}/zdjecia/${encodeURIComponent(m.f)}`,{headers:{Accept:'application/vnd.github.raw+json'}});if(r?.ok){p={b:new Blob([await r.arrayBuffer()],{type:'image/jpeg'}),name:m.f,gh:1};await put('foto',PR.id+'|'+id,p)}}catch{}}
  return p?url[id]=URL.createObjectURL(p.b):null}
async function shrink(f){const b=await createImageBitmap(f),m=Math.min(1,2400/Math.max(b.width,b.height)),c=document.createElement('canvas');c.width=Math.round(b.width*m);c.height=Math.round(b.height*m);c.getContext('2d').drawImage(b,0,0,c.width,c.height);b.close();return new Promise((r,j)=>c.toBlob(x=>x?r(x):j(new Error('obraz')),'image/jpeg',.85))}
const plain=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ł/g,'l').replace(/Ł/g,'L').replace(/[^\w-]+/g,'_').replace(/^_+|_+$/g,'').slice(0,40);
function where(k){const[a,b]=[k.slice(0,k.indexOf('_')),k.slice(k.indexOf('_')+1)];if(a==='pom'){const r=rooms.find(r=>r.i===b);return r?`${LV[r.l].n} ${rec(k).nr||r.n}`:k}if(a==='pkt')return'Punkt '+b;if(a==='okno')return'Okno '+(PR.okna[b-1]||[]).slice(0,2).join(' ');if(a==='drzwi')return'Drzwi '+(PR.drzwi[b-1]||[])[0];return k}
async function addPhotos(k,files){for(const f of files){try{const b=await shrink(f),id=Date.now().toString(36)+Math.random().toString(36).slice(2,6),name=`${plain(where(k))}_${id}.jpg`;await put('foto',PR.id+'|'+id,{b,name});url[id]=URL.createObjectURL(b);edit(k,v=>{(v.foto??=[]).push({id,f:name,g:hhmm()})})}catch(e){say(e?.name==='QuotaExceededError'?'Brak miejsca na tablecie. Zdjęcie nie zostało zapisane.':'Nie udało się dodać zdjęcia. Zrób je aparatem i wpisz numer.')}}tick()}

function photos(k){const box=h('div',{class:'ph'});const draw=()=>{box.replaceChildren(...(rec(k).foto||[]).map((p,i)=>{const im=h('img',{alt:'Zdjęcie '+(i+1)});
    photoUrl(p.id).then(u=>{if(u)im.src=u;else im.alt='Zdjęcie na drugim tablecie'});
    return h('figure',{},im,h('div',{},`${i+1}. ${p.g}`),twice('Usuń',()=>{edit(k,v=>{v.foto=v.foto.filter(x=>x.id!==p.id)});draw()}))}))};draw();
  const inp=h('input',{type:'file',accept:'image/*',multiple:true,hidden:true,onchange:async e=>{await addPhotos(k,[...e.target.files]);e.target.value='';draw()}});
  return h('div',{},box,inp,h('button',{style:'margin:8px 0',onclick:()=>inp.click()},'Dodaj zdjęcie'))}
function twice(t,fn){let a=0,b;return b=h('button',{class:'lnk',onclick:()=>{if(a){fn()}else{a=1;b.textContent='Na pewno?';setTimeout(()=>{a=0;b.textContent=t},3000)}}},t)}
let tipT;function say(t,ms=3500){$('tip').textContent=t;$('tip').hidden=false;clearTimeout(tipT);if(ms)tipT=setTimeout(()=>$('tip').hidden=true,ms)}

/* ---------- pola formularzy ---------- */
const T=(k,n)=>({t:'text',k,n}),N=(k,n)=>({t:'num',k,n}),C=(k,n,o,m)=>({t:'ch',k,n,o,m}),X=(k,n)=>({t:'area',k,n}),L=(k,n,one,f,d)=>({t:'list',k,n,one,f,d}),G=(...f)=>({t:'g',f}),H=n=>({t:'h',n});
const SR=[T('nr','Numer lub nazwa używana w szkole'),
 H('Oświetlenie'),L('opr','Dodaj typ opraw','Oprawy',[C('typ','Źródło światła',['T8','T5','LED','Żarówka','Inne']),G(N('szt','Liczba opraw'),N('moc','Moc jednej oprawy [W]'))]),C('ster','Sterowanie',['Wyłącznik','Czujka ruchu','Inne']),
 H('Ogrzewanie'),L('grz','Dodaj grzejniki','Grzejniki',[C('typ','Typ',['Żeliwny','Płytowy','Rurowy','Inny']),G(N('szt','Liczba'),N('zeb','Żeberek w jednym'),N('wys','Wysokość [cm]'))]),C('rur','Stan rur i grzejników',['Dobry','Rdza','Przeciek','Łaty'],1),C('wn','Grzejnik we wnęce',['Nie','Tak']),G(N('wsc','Ściana we wnęce [cm]'),N('sc','Ściana obok [cm]')),
 H('Okna'),G(N('ok','Policzone okna [szt.]'),N('osc','Głębokość ościeża [cm]')),C('usz','Uszczelki',['Dobre','Zużyte','Nieszczelne']),T('nad','Nadruk na ramce między szybami'),
 H('Wentylacja'),G(N('kr','Kratki [szt.]'),T('krw','Wymiar kratki [cm]')),C('cg','Ciąg (próba kartką)',['Dobry','Słaby','Brak']),C('kl','Klimatyzacja',['Nie','Tak']),
 H('Posadzka'),C('pos','Rodzaj',['Panele','Gres','PVC','Parkiet','Lastryko','Inna']),C('pst','Stan',['Dobry','Pęknięcia','Wilgoć'],1),
 H('Pomiary'),G(N('dl','Długość [m]'),N('sz','Szerokość [m]'),N('wy','Wysokość [m]')),G(N('tmp','Temperatura [°C]'),T('tg','Godzina pomiaru')),
 H('Woda'),L('pod','Dodaj podgrzewacz','Podgrzewacz',[T('mod','Model z tabliczki'),G(N('l','Pojemność [l]'),N('kw','Moc [kW]'),N('rok','Rok'),N('pkt','Zasila punktów'))]),G(N('bat','Baterie [szt.]'),N('nat','Natryski [szt.]')),
 H('Problemy i uwagi'),C('pr','Co zgłaszają lub widać',['Zimno','Za gorąco','Wilgoć','Pleśń','Przeciek'],1),X('uw','Uwagi'),T('zd','Numery zdjęć z aparatu'),{t:'foto'}];
const SO=[G(N('pol','Policzone [szt.]'),N('sze','Zmierzona szer. [cm]'),N('wys','Zmierzona wys. [cm]')),T('nad','Nadruk na ramce między szybami'),G(N('rok','Rok montażu'),N('osc','Ościeże [cm]')),C('szy','Liczba szyb',['2','3']),C('usz','Uszczelki',['Dobre','Zużyte','Nieszczelne']),X('uw','Uwagi, numery zdjęć'),{t:'foto'}];
const SD=[G(N('sze','Szerokość [cm]'),N('wys','Wysokość [cm]'),N('rok','Rok')),C('mat','Materiał',['Aluminium','PVC','Stal','Drewno']),C('szk','Przeszklenie',['Brak','Częściowe','Pełne']),C('sta','Stan',['Dobry','Średni','Zły']),X('uw','Uwagi, tabliczka, numery zdjęć'),{t:'foto'}];
let uid=0;
function field(f,get,set,k){
  if(f.t==='h')return h('h3',{},f.n);
  if(f.t==='g')return h('div',{class:'fl'},f.f.map(x=>field(x,get,set,k)));
  if(f.t==='foto')return photos(k);
  if(f.t==='ch'){const box=h('div',{class:'ch',role:'group','aria-label':f.n}),dr=()=>box.replaceChildren(...f.o.map(o=>{const v=get()[f.k],on=f.m?(v||[]).includes(o):v===o;
      return h('button',{'aria-pressed':String(on),onclick:()=>{set(r=>{if(f.m){const a=r[f.k]||[];r[f.k]=a.includes(o)?a.filter(x=>x!==o):[...a,o]}else r[f.k]=r[f.k]===o?'':o});dr()}},o)}));dr();return h('div',{class:'f'},h('span',{},f.n),box)}
  if(f.t==='list'){const box=h('div'),dr=()=>box.replaceChildren(...(get()[f.k]||[]).map((_,i)=>h('div',{class:'it'},h('div',{class:'top'},f.one+((get()[f.k].length>1)?' '+(i+1):''),twice('Usuń',()=>{set(r=>{r[f.k].splice(i,1)});dr()})),f.f.map(x=>field(x,()=>get()[f.k]?.[i]||{},fn=>set(r=>{const o=r[f.k]?.[i];if(o)fn(o)}),k)))),h('button',{style:'margin-bottom:10px',onclick:()=>{set(r=>{(r[f.k]??=[]).push({})});dr()}},(get()[f.k]?.length?'Dodaj kolejny typ':f.n)));
    if(f.k==='pod'){const o=dr;box.redraw=o}dr();return box}
  const id='f'+(++uid),v=get()[f.k]??'',e=f.t==='area'?h('textarea',{id}):h('input',{id,inputmode:f.t==='num'?'decimal':'text',autocomplete:'off'});e.value=v;e.dataset.k=f.k;
  e.addEventListener('input',()=>set(r=>{r[f.k]=e.value}));
  if(f.k==='tmp')e.addEventListener('change',()=>{const g=$('pb').querySelector('[data-k=tg]');if(g&&!g.value&&e.value){g.value=hhmm();set(r=>{r.tg=g.value})}});
  return h('label',{class:'f',for:id},h('span',{},f.n),e)}
const form=(fs,k)=>fs.map(f=>field(f,()=>rec(k),fn=>edit(k,fn),k));

/* ---------- stan widoku ---------- */
const MD=[['pok','Pomieszczenia'],['co','Rury c.o.'],['el','Elektryka i wentylacja'],['no','Notatki']];
let ui={tab:0,mode:'pok',tool:'pen',col:'#c8201a',pen:false};try{Object.assign(ui,JSON.parse(localStorage.getItem('wz:ui')||'{}'))}catch{}
const saveUi=()=>{try{localStorage.setItem('wz:ui',JSON.stringify(ui))}catch{}};
let sel=null,last=null;const isPlan=()=>ui.tab<LV.length;
const filled=v=>Object.entries(v).some(([k,x])=>k!=='ok_'&&(Array.isArray(x)?x.some(y=>typeof y!=='object'||Object.keys(y).length):x!==''&&x!=null&&x!==false));
const sk=()=>`szkic_${ui.tab}_${ui.mode}`, rk=r=>'pom_'+r.i;

/* ---------- pasek narzędzi ---------- */
const COL={co:[['#c8201a','Zasilanie'],['#1457c4','Powrót'],['#111111','Czarny']],el:[['#111111','Czarny'],['#c8201a','Czerwony'],['#1f7a45','Zielony']],no:[['#111111','Czarny'],['#c8201a','Czerwony'],['#1457c4','Niebieski']]};
const MK={co:[['pion','Pion'],['grz','Grzejnik']],el:[['roz','Rozdzielnica'],['kra','Kratka']],no:[['fot','Miejsce zdjęcia']]};
function tabs(){$('tabs').replaceChildren(...TABS.map((n,i)=>h('button',{role:'tab','aria-selected':String(ui.tab===i),onclick:()=>{ui.tab=i;saveUi();close();show()}},n)),h('button',{id:'st','aria-label':'Stan kopii',onclick:()=>{ui.tab=TABS.length-1;saveUi();close();show()}},...['Tablet','Folder','GitHub'].map(n=>h('span',{},h('i'),n))));stat()}
function tools(){const b=$('tools');b.hidden=!isPlan();if(!isPlan())return;
  const t=(v,n,c)=>h('button',{'aria-pressed':String(ui.tool===v&&(!c||ui.col===c)),onclick:()=>{ui.tool=v;if(c)ui.col=c;saveUi();close();tools();if(v==='edit')say('Dotknij znaku na rzucie, żeby go opisać lub usunąć.')}},c&&h('i',{class:'dot',style:'background:'+c}),n);
  const a=MD.map(([m,n])=>h('button',{'aria-pressed':String(ui.mode===m),onclick:()=>{ui.mode=m;if(m!=='pok'){if(!COL[m].some(c=>c[0]===ui.col))ui.col=COL[m][0][0];if(!['pen','line','edit','era','txt'].includes(ui.tool))ui.tool='pen'}saveUi();close();tools();draw()}},n));
  a.push(h('div',{class:'sep'}));
  if(ui.mode==='pok')a.push(h('div',{id:'sum'}));
  else{const line=ui.tool==='line';if(ui.tool!=='line'&&ui.tool!=='pen'){}
    a.push(...COL[ui.mode].map(([c,n])=>h('button',{'aria-pressed':String((ui.tool==='pen'||line)&&ui.col===c),onclick:()=>{ui.col=c;if(!line)ui.tool='pen';saveUi();close();tools()}},h('i',{class:'dot',style:'background:'+c}),n)),
     h('button',{'aria-pressed':String(line),onclick:()=>{ui.tool=line?'pen':'line';saveUi();tools()}},'Prosta linia'),h('div',{class:'sep'}),
     ...MK[ui.mode].map(([v,n])=>t(v,n)),t('txt','Tekst'),t('edit','Opisz znak'),t('era','Gumka'),
     h('button',{onclick:undo},'Cofnij'),h('button',{onclick:redo},'Ponów'),
     h('button',{'aria-pressed':String(ui.pen),onclick:()=>{ui.pen=!ui.pen;saveUi();tools();say(ui.pen?'Rysuje tylko rysik. Palec przesuwa rzut.':'Rysuje rysik i palec. Rzut przesuwasz dwoma palcami.')}},'Tylko rysik'))}
  b.replaceChildren(...a);sums()}
function sums(){const e=$('sum');if(!e)return;const R=rooms.filter(r=>r.a);let dn=0,g=0,w=0,m=0;
  for(const r of R){const v=rec(rk(r));if(v.ok_)dn++;for(const x of v.grz||[])g+=num(x.szt);const p=(v.opr||[]).reduce((a,x)=>a+num(x.szt)*num(x.moc),0);if(p&&!r.m){w+=p;m+=r.a}}
  const B=t=>h('b',{},t);e.replaceChildren('Gotowe ',B(`${dn} z ${R.length}`),' · Grzejniki ',B(PR.grzejniki?`${g} z ${PR.grzejniki}`:String(g)),' · Oświetlenie ',B(m?pl(w/m)+' W/m²':'–'),PR.oswietlenie?` (przyjęto ${PR.oswietlenie})`:'')}

/* ---------- rysowanie rzutu ---------- */
let V={s:1,x:0,y:0},svgR,svgS,svgT;
const apply=()=>{$('stage').style.transform=`translate(${V.x}px,${V.y}px) scale(${V.s})`};
function fit(){const l=LV[ui.tab],r=$('view').getBoundingClientRect();if(!r.width)return;V.s=Math.min(r.width/l.b[2],r.height/l.b[3])*.98;V.x=(r.width-l.b[2]*V.s)/2;V.y=(r.height-l.b[3]*V.s)/2;apply()}
function draw(){const l=LV[ui.tab],st=$('stage'),[bx,by,bw,bh]=l.b,at={viewBox:l.b.join(' '),width:bw,height:bh};
  const im=imgs[l.i];im.style.opacity=l.f||(ui.mode==='pok'?1:.42);svgR=s('svg',at);svgS=s('svg',at);svgT=s('svg',at);svgS.style.pointerEvents=svgT.style.pointerEvents='none';st.replaceChildren(im,svgR,svgS,svgT);
  if(ui.mode==='pok')for(const r of rooms)if(r.l===ui.tab)svgR.append(roomEl(r));
  if(ui.mode!=='pok')sketch()}
const cen=p=>{let a=0,x=0,y=0;p.forEach((q,i)=>{const n=p[(i+1)%p.length],c=q[0]*n[1]-n[0]*q[1];a+=c;x+=(q[0]+n[0])*c;y+=(q[1]+n[1])*c});return[x/3/a,y/3/a]};
function roomEl(r){const v=rec(rk(r)),g=s('g',{id:'g'+r.i}),c=v.ok_?' done':filled(v)||list(r).some(p=>filled(rec('pkt_'+p.n)))?' part':'';
  const e=s('polygon',{class:'rm'+c+(sel===r.i?' sel':''),points:r.p.map(q=>q.join()).join(' ')});e.dataset.r=r.i;e.append(s('title',{},r.n));g.append(e);
  const [x]=cen(r.p),bot=Math.max(...r.p.map(q=>q[1]));if(v.nr)g.append(s('text',{class:'nm',x,y:bot-34},v.nr));else if(!r.a)g.append(s('text',{class:'nm',x,y:cen(r.p)[1]},r.n));return g}
const list=r=>r.lst?pts.filter(p=>p.s===r.lst):r.ln?pts.filter(p=>r.ln.includes(p.n)):[];
/* szkic: st = kreski {c,p:[x,y,...]}, zn = znaki {i,k,x,y,...} */
const skz=()=>rec(sk());const F=x=>Math.round(x);
const path=p=>{let d=`M${p[0]} ${p[1]}`;if(p.length===4)return d+`L${p[2]} ${p[3]}`;for(let i=2;i<p.length-2;i+=2)d+=`Q${p[i]} ${p[i+1]} ${(p[i]+p[i+2])/2} ${(p[i+1]+p[i+3])/2}`;return d+`L${p[p.length-2]} ${p[p.length-1]}`};
const stroke=q=>s('path',{d:path(q.p),fill:'none',stroke:q.c,'stroke-width':7,'stroke-linecap':'round','stroke-linejoin':'round'});
function mark(m,ghost){const g=s('g',{opacity:ghost?.45:1}),{x,y}=m,t=(o,...a)=>g.append(s('text',{'font-family':'Hanken Grotesk,sans-serif','font-weight':700,'text-anchor':'middle','paint-order':'stroke',stroke:'#fff','stroke-width':6,...o},...a));
  if(m.k==='pion'){g.append(s('circle',{cx:x,cy:y,r:17,fill:ghost?'#fff':'#ffe600',stroke:'#111','stroke-width':5,...(ghost?{'stroke-dasharray':'9 7'}:{})}));t({x,y:y-26,'font-size':30},'P'+(m.nr||'?')+(m.dn?' '+m.dn:''))}
  else if(m.k==='grz'){g.append(s('rect',{x:x-38,y:y-11,width:76,height:22,fill:'#fff',stroke:'#111','stroke-width':5}));for(let i=-2;i<3;i++)g.append(s('path',{d:`M${x+i*13} ${y-11}v22`,stroke:'#111','stroke-width':3}));if(m.zeb)t({x,y:y+40,'font-size':26},m.zeb+' żeb.')}
  else if(m.k==='roz'){g.append(s('rect',{x:x-22,y:y-22,width:44,height:44,fill:'#ffe600',stroke:'#111','stroke-width':5}),s('path',{d:`M${x+5} ${y-15}l-13 17h15l-11 14`,fill:'none',stroke:'#111','stroke-width':4}));if(m.op)t({x,y:y+50,'font-size':26},m.op)}
  else if(m.k==='kra'){g.append(s('rect',{x:x-19,y:y-19,width:38,height:38,fill:'#fff',stroke:'#1f7a45','stroke-width':5}),s('path',{d:`M${x-19} ${y-7}h38m-38 13h38`,stroke:'#1f7a45','stroke-width':4}));if(m.op)t({x,y:y+46,'font-size':26},m.op)}
  else if(m.k==='fot'){g.append(s('circle',{cx:x,cy:y,r:24,fill:'#111'}));t({x,y:y+10,'font-size':27,fill:'#fff',stroke:'none'},m.nr||'?');if(m.op)t({x,y:y+54,'font-size':26},m.op)}
  else t({x,y,'font-size':34,fill:m.c||'#111'},m.op||'(dotknij „Opisz znak”)');
  if(sel===m.i)g.prepend(s('circle',{cx:x,cy:y,r:52,fill:'#1457c4','fill-opacity':.18,stroke:'#1457c4','stroke-width':4}));return g}
function sketch(){const v=skz();svgS.replaceChildren(...(v.st||[]).map(stroke));
  if(ui.mode==='co'&&KON.includes(ui.tab)){const nr=new Set((v.zn||[]).filter(m=>m.k==='pion').map(m=>String(m.nr)));for(const l of KON)if(l!==ui.tab)for(const m of rec(`szkic_${l}_co`).zn||[])if(m.k==='pion'&&!nr.has(String(m.nr))){nr.add(String(m.nr));svgS.append(mark(m,true))}}
  svgS.append(...(v.zn||[]).map(m=>mark(m)))}

/* cofanie */
const U={},O={};function change(fn){const k=sk();(U[k]??=[]).push(clone(skz()));if(U[k].length>60)U[k].shift();O[k]=[];edit(k,fn)}
function undo(){const k=sk();if(!U[k]?.length)return say('Nie ma czego cofnąć.');(O[k]??=[]).push(clone(skz()));const o=U[k].pop();close();edit(k,v=>{for(const x in v)delete v[x];Object.assign(v,o)})}
function redo(){const k=sk();if(!O[k]?.length)return;U[k].push(clone(skz()));const o=O[k].pop();close();edit(k,v=>{for(const x in v)delete v[x];Object.assign(v,o)})}

/* ---------- dotyk ---------- */
const P=new Map();let act=null;const vw=$('view');
const pos=e=>{const r=vw.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
const toP=([x,y])=>{const b=LV[ui.tab].b;return[(x-V.x)/V.s+b[0],(y-V.y)/V.s+b[1]]};
const zoom=(f,x,y)=>{const n=Math.min(4,Math.max(.08,V.s*f));f=n/V.s;V.x=x-(x-V.x)*f;V.y=y-(y-V.y)*f;V.s=n;apply()};
vw.addEventListener('pointerdown',e=>{if(e.target.closest('.zoom')||!isPlan())return;$('tip').hidden=true;document.activeElement?.blur?.();try{vw.setPointerCapture(e.pointerId)}catch{}
  const q=pos(e);P.set(e.pointerId,q);const dr=ui.mode!=='pok';
  if(dr&&e.pointerType==='pen'&&!ui.pen){ui.pen=true;saveUi();tools()}
  if(P.size===2){if(act?.el)act.el.remove();svgT.replaceChildren();act={k:'pinch'};return}
  if(P.size>2)return;
  const el=document.elementFromPoint(e.clientX,e.clientY);
  if(!dr||e.button===1||(ui.pen&&e.pointerType==='touch'&&['pen','line','era'].includes(ui.tool)))act={k:'pan',q0:q,room:el?.dataset?.r};
  else if(ui.tool==='pen'||ui.tool==='line'){const p=toP(q).map(F);act={k:ui.tool,p,el:s('path',{fill:'none',stroke:ui.col,'stroke-width':7,'stroke-linecap':'round','stroke-linejoin':'round'})};svgT.append(act.el)}
  else if(ui.tool==='era'){act={k:'era',hit:new Set()};erase(q)}
  else act={k:'tap',q0:q}});
vw.addEventListener('pointermove',e=>{if(!P.has(e.pointerId))return;const a=P.get(e.pointerId),q=pos(e);
  if(act?.k==='pinch'){const o=[...P].find(([i])=>i!==e.pointerId)?.[1];P.set(e.pointerId,q);if(!o)return;const d0=Math.hypot(a[0]-o[0],a[1]-o[1])||1,d1=Math.hypot(q[0]-o[0],q[1]-o[1])||1,m0=[(a[0]+o[0])/2,(a[1]+o[1])/2],m1=[(q[0]+o[0])/2,(q[1]+o[1])/2];V.x+=m1[0]-m0[0];V.y+=m1[1]-m0[1];zoom(d1/d0,m1[0],m1[1]);return}
  P.set(e.pointerId,q);if(!act)return;
  if(act.k==='pan'||act.k==='tap'){if(!act.mv&&Math.hypot(q[0]-act.q0[0],q[1]-act.q0[1])>9)act.mv=1;if(act.mv){V.x+=q[0]-a[0];V.y+=q[1]-a[1];apply()}}
  else if(act.k==='pen'){const ev=e.getCoalescedEvents?.()||[];for(const c of ev.length?ev:[e]){const[x,y]=toP(pos(c)).map(F),n=act.p.length;if(Math.hypot(x-act.p[n-2],y-act.p[n-1])>=4)act.p.push(x,y)}if(act.p.length>2)act.el.setAttribute('d',path(act.p))}
  else if(act.k==='line'){let[x,y]=toP(q);const[x0,y0]=act.p,dx=Math.abs(x-x0),dy=Math.abs(y-y0);if(dy<dx*.16)y=y0;else if(dx<dy*.16)x=x0;act.p=[x0,y0,F(x),F(y)];act.el.setAttribute('d',path(act.p))}
  else if(act.k==='era')erase(q)});
const end=e=>{if(!P.delete(e.pointerId))return;const a=act;if(a?.k==='pinch'){if(!P.size)act=null;else act={k:'none'};return}if(P.size)return;act=null;if(!a||e.type==='pointercancel'){svgT.replaceChildren();return}
  if(a.k==='pan'&&!a.mv&&a.room&&ui.mode==='pok')openRoom(a.room);
  else if(a.k==='pen'||a.k==='line'){svgT.replaceChildren();if(a.p.length>=4){const c=ui.col,p=thin(a.p);change(v=>{(v.st??=[]).push({c,p})})}}
  else if(a.k==='era'&&a.hit.size){const H_=a.hit;change(v=>{v.st=(v.st||[]).filter((_,i)=>!H_.has('s'+i));v.zn=(v.zn||[]).filter(m=>!H_.has('m'+m.i))})}
  else if(a.k==='tap'&&!a.mv)tap(toP(a.q0).map(F))};
vw.addEventListener('pointerup',end);vw.addEventListener('pointercancel',end);
vw.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0015),...pos(e))},{passive:false});vw.addEventListener('contextmenu',e=>e.preventDefault());
const mid=()=>{const r=vw.getBoundingClientRect();return[r.width/2,r.height/2]};
$('zi').onclick=()=>zoom(1.4,...mid());$('zo').onclick=()=>zoom(1/1.4,...mid());$('zf').onclick=fit;
function thin(p){if(p.length<=6)return p;const n=p.length/2,kp=new Uint8Array(n);kp[0]=kp[n-1]=1;const st=[[0,n-1]];while(st.length){const[a,b]=st.pop();let m=0,mi=0;const x=p[2*a],y=p[2*a+1],dx=p[2*b]-x,dy=p[2*b+1]-y,l=Math.hypot(dx,dy)||1;for(let i=a+1;i<b;i++){const ex=p[2*i]-x,ey=p[2*i+1]-y,d=dx||dy?Math.abs(ex*dy-ey*dx)/l:Math.hypot(ex,ey);if(d>m){m=d;mi=i}}if(m>1.6){kp[mi]=1;st.push([a,mi],[mi,b])}}const o=[];for(let i=0;i<n;i++)if(kp[i])o.push(p[2*i],p[2*i+1]);return o}
const seg=(x,y,a,b,c,d)=>{const l=(c-a)**2+(d-b)**2,t=l?Math.max(0,Math.min(1,((x-a)*(c-a)+(y-b)*(d-b))/l)):0;return Math.hypot(x-a-t*(c-a),y-b-t*(d-b))};
function erase(q){const[x,y]=toP(q),r=16/V.s,v=skz();(v.st||[]).forEach((k,i)=>{if(act.hit.has('s'+i))return;for(let j=0;j<k.p.length-2;j+=2)if(seg(x,y,k.p[j],k.p[j+1],k.p[j+2],k.p[j+3])<r){act.hit.add('s'+i);svgS.children[i]?.setAttribute('opacity',.12);break}});
  (v.zn||[]).forEach((m,i)=>{if(!act.hit.has('m'+m.i)&&Math.hypot(m.x-x,m.y-y)<Math.max(r,30)){act.hit.add('m'+m.i);const c=svgS.children;c[c.length-v.zn.length+i]?.setAttribute('opacity',.12)}})}
const near=(x,y)=>{let b=null,d=Math.max(55,26/V.s);for(const m of skz().zn||[]){const e=Math.hypot(m.x-x,m.y-y);if(e<d){d=e;b=m}}return b};
const nextNr=k=>{let n=0;for(const l of k==='pion'?LV.map((_,i)=>i):[ui.tab])for(const m of rec(`szkic_${l}_${ui.mode}`).zn||[])if(m.k===k)n=Math.max(n,parseInt(m.nr)||0);return String(n+1)};
function tap([x,y]){if(ui.tool==='edit'){const m=near(x,y);return m?openMark(m.i):say('Tu nie ma znaku.')}
  let k=ui.tool;const i=Date.now().toString(36);
  if(k==='pion'&&KON.includes(ui.tab)){for(const l of KON)if(l!==ui.tab)for(const g of rec(`szkic_${l}_co`).zn||[])if(g.k==='pion'&&Math.hypot(g.x-x,g.y-y)<Math.max(40,24/V.s)&&!(skz().zn||[]).some(m=>m.k==='pion'&&m.nr===g.nr)){change(v=>{(v.zn??=[]).push({i,k,x:g.x,y:g.y,nr:g.nr,dn:g.dn||''})});return say(`Pion P${g.nr} dodany także tutaj.`)}}
  const m={i,k,x,y};if(k==='pion'||k==='fot')m.nr=nextNr(k);if(k==='txt')m.c=ui.col;change(v=>{(v.zn??=[]).push(m)});if(k==='txt')openMark(i,true)}

/* ---------- panel ---------- */
function close(){$('panel').hidden=true;const o=sel;sel=null;if(o&&isPlan()){if(ui.mode==='pok'){const r=rooms.find(r=>r.i===o);if(r)$('g'+o)?.replaceWith(roomEl(r))}else sketch()}}
$('pc').onclick=close;
function panel(t,...c){$('pt').textContent=t;$('pb').replaceChildren(...c.flat(9).filter(Boolean));$('panel').hidden=false;$('pb').scrollTop=0}
const inside=(p,x,y)=>{let c=false;for(let i=0,j=p.length-1;i<p.length;j=i++)if((p[i][1]>y)!==(p[j][1]>y)&&x<(p[j][0]-p[i][0])*(y-p[i][1])/(p[j][1]-p[i][1])+p[i][0])c=!c;return c};
function openRoom(i){const r=rooms.find(r=>r.i===i);if(!r)return;close();sel=i;$('g'+i)?.replaceWith(roomEl(r));$('g'+i)&&svgR.append($('g'+i));const k=rk(r),pr=list(r);
  const okb=h('button',{class:'go','aria-pressed':String(!!rec(k).ok_),onclick:()=>{edit(k,v=>{v.ok_=!v.ok_});okb.setAttribute('aria-pressed',String(!!rec(k).ok_));okb.textContent=rec(k).ok_?'Oznacz jako niegotowe':'Gotowe'}},rec(k).ok_?'Oznacz jako niegotowe':'Gotowe');
  if(pr.length)return panel(r.n,pr.map(point),h('h3',{},'Uwagi i zdjęcia'),form([X('uw','Uwagi'),{t:'foto'}],k),okb);
  const ok=[r.o,r.o2].filter(x=>x&&x[0]).map(x=>`${x[0]} szt. ${x[1]} m`).join(', ');
  const zn=(rec(`szkic_${r.l}_co`).zn||[]).filter(m=>m.k==='grz'&&inside(r.p,m.x,m.y));
  const can=last&&last!==i&&!['opr','pos','kr'].some(x=>rec(k)[x]?.length),lr=can&&rooms.find(x=>x.i===last);
  const body=[h('p',{class:'meta'},`Na rzucie: ${pl(r.a)} m², wysokość ${r.h} cm. Okna: ${ok||'brak'}.`),r.hint&&h('p',{class:'warn'},r.hint),
   zn.length&&!(rec(k).grz||[]).length&&h('button',{onclick:()=>{const m={};for(const z of zn){const q=[z.typ||'',z.zeb||'',z.wys||''].join('|');m[q]=(m[q]||0)+1}edit(k,v=>{v.grz=Object.entries(m).map(([q,n])=>{const[typ,zeb,wys]=q.split('|');return{typ,szt:String(n),zeb,wys}})});openRoom(i)}},`Wpisz grzejniki ze szkicu (${zn.length})`),
   lr&&h('button',{style:'margin:4px 0 10px;white-space:normal',onclick:()=>{const a=rec(rk(lr));edit(k,v=>{for(const f of['opr','ster','pos','kl','usz','nad','osc'])if(a[f]!=null)v[f]=clone(a[f]);if(a.grz)v.grz=a.grz.map(g=>({typ:g.typ||'',wys:g.wys||'',zeb:g.zeb||''}))});openRoom(i)}},`Przepisz dane z: ${rec(rk(lr)).nr||lr.n}`),
   form(SR,k),okb];panel(r.n,body);showSel(r)}
function showSel(r){const q=vw.getBoundingClientRect(),b=LV[ui.tab].b,[cx,cy]=cen(r.p),x=(cx-b[0])*V.s+V.x,y=(cy-b[1])*V.s+V.y;if(x<40||x>q.width-40||y<40||y>q.height-40){V.x+=q.width/2-x;V.y+=q.height/2-y;apply()}}
function openMark(i,focus){const k=sk(),get=()=>(rec(k).zn||[]).find(m=>m.i===i)||{},set=fn=>edit(k,v=>{const m=(v.zn||[]).find(m=>m.i===i);if(m)fn(m)}),m=get();if(!m.k)return;close();sel=i;sketch();
  const S={pion:[T('nr','Numer pionu'),C('dn','Średnica',['DN15','DN20','DN25','DN32','DN40','DN50']),C('mat','Materiał',['Stal','Miedź','Tworzywo']),C('izo','Izolacja',['Tak','Nie']),C('sta','Stan',['Dobry','Rdza','Przeciek','Łaty'],1),X('uw','Uwagi, numery zdjęć')],
   grz:[C('typ','Typ',['Żeliwny','Płytowy','Rurowy','Inny']),G(N('zeb','Liczba żeberek'),N('wys','Wysokość [cm]')),C('dn','Gałązka',['DN15','DN20','DN25']),C('sta','Stan',['Dobry','Rdza','Przeciek'],1),X('uw','Uwagi')],
   roz:[T('op','Podpis'),X('uw','Zabezpieczenie, wolne miejsca, uwagi')],kra:[T('op','Wymiar [cm]'),X('uw','Uwagi')],fot:[T('nr','Numer zdjęcia'),T('op','Co widać')],txt:[T('op','Tekst')]}[m.k];
  const N_={pion:'Pion c.o.',grz:'Grzejnik',roz:'Rozdzielnica',kra:'Kratka wentylacyjna',fot:'Miejsce zdjęcia',txt:'Tekst'}[m.k];
  panel(N_,h('div',{style:'height:10px'}),S.map(f=>field(f,get,set,k)),
   m.k==='pion'&&KON.includes(ui.tab)&&h('button',{style:'margin:4px 8px 8px 0;white-space:normal',onclick:()=>{const c=get();let n=0;for(const l of KON){const q=`szkic_${l}_co`;if(l===ui.tab||(rec(q).zn||[]).some(z=>z.k==='pion'&&z.nr===c.nr))continue;edit(q,v=>{(v.zn??=[]).push({...clone(c),i:c.i+'_'+l})});n++}say(n?`Pion P${c.nr} dodany na pozostałych piętrach.`:'Ten pion jest już na każdym piętrze.')}},'Dodaj ten pion na wszystkich piętrach'),
   twice('Usuń znak',()=>{const id=i;close();change(v=>{v.zn=v.zn.filter(z=>z.i!==id)})}));
  if(focus)$('pb').querySelector('input')?.focus()}

/* ---------- lista, okna, kopia ---------- */
function point(p){const k='pkt_'+p.n,g=()=>rec(k),box=h('div',{class:'pt'+(g().ok_?' dn':'')}),c=h('input',{type:'checkbox','aria-label':'Zrobione: '+p.t,onchange:()=>{edit(k,v=>{v.ok_=c.checked});box.classList.toggle('dn',c.checked);cnt()}});c.checked=!!g().ok_;
  box.append(c,h('div',{},h('div',{class:'tx'},p.u?h('b',{},'Pilne'):'',`${p.n}. ${p.t}`),p.p?h('div',{class:'meta',style:'margin:2px 0'},'Przyjęto w audycie: '+p.p):'',h('div',{class:'two'},form([T('w','Wynik'),T('uw','Uwagi, numery zdjęć')],k)),
   (()=>{const d=h('div');if((g().foto||[]).length)d.append(photos(k));else d.append(h('button',{class:'lnk',onclick:()=>{const f=photos(k);d.replaceChildren(f);f.querySelector('input').click()}},'Dodaj zdjęcie'));return d})()));return box}
let flt='all';const cnt=()=>{const e=$('cnt');if(e)e.textContent=`Zrobione ${pts.filter(p=>rec('pkt_'+p.n).ok_).length} z ${pts.length}, w tym pilne ${pts.filter(p=>p.u&&rec('pkt_'+p.n).ok_).length} z ${pts.filter(p=>p.u).length}.`};
function pageList(){const pg=$('page'),S=[...new Set(pts.map(p=>p.s))],show_=pts.filter(p=>flt==='all'||(flt==='u'?p.u:!rec('pkt_'+p.n).ok_));
  pg.replaceChildren(h('h1',{},'Lista do sprawdzenia'),h('p',{class:'meta',id:'cnt'}),h('div',{class:'ch'},[['all','Wszystkie'],['u','Pilne'],['o','Nieodhaczone']].map(([v,n])=>h('button',{'aria-pressed':String(flt===v),onclick:()=>{flt=v;pageList()}},n))),
   ...S.map(x=>{const a=show_.filter(p=>p.s===x);return a.length?h('section',{},h('h3',{},x),a.map(point)):''}));cnt()}
function pageOk(){$('page').replaceChildren(h('h1',{},'Okna i drzwi'),PR.uwagaOkna&&h('p',{class:'warn'},PR.uwagaOkna),
  h('h3',{},'Okna według typów'),h('div',{class:'cards'},PR.okna.map((o,i)=>h('div',{class:'card'},h('h4',{},o[0]+' m'),h('p',{class:'meta',style:'margin:0 0 8px'},`${o[1]}, w modelu ${o[2]} szt.`),form(SO,'okno_'+(i+1))))),
  h('h3',{},'Drzwi zewnętrzne'),h('div',{class:'cards'},PR.drzwi.map((o,i)=>h('div',{class:'card'},h('h4',{},o[0]),h('p',{class:'meta',style:'margin:0 0 8px'},'W modelu: '+o[1]),form(SD,'drzwi_'+(i+1))))))}
function save(name,blob){const a=h('a',{href:URL.createObjectURL(blob),download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
const saveJson=()=>save(`${PR.id}_${stamp()}.json`,new Blob([dump()],{type:'application/json'}));
/* ZIP bez kompresji: dane i zdjęcia w jednym pliku */
const CT=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xEDB88320^(n>>>1):n>>>1;return n});const crc=u=>{let c=-1;for(let i=0;i<u.length;i++)c=CT[(c^u[i])&255]^(c>>>8);return(c^-1)>>>0};
async function saveZip(){const en=new TextEncoder(),P_=[],C_=[];let o=0,n=0;const add=async(name,blob)=>{const f=en.encode(name),u=new Uint8Array(await blob.arrayBuffer()),c=crc(u),d=new Date(),tm=d.getHours()<<11|d.getMinutes()<<5|d.getSeconds()>>1,dt=(d.getFullYear()-1980)<<9|(d.getMonth()+1)<<5|d.getDate(),H1=(sig,cen)=>{const v=new DataView(new ArrayBuffer(cen?46:30));let i=0;const w2=x=>{v.setUint16(i,x,true);i+=2},w4=x=>{v.setUint32(i,x,true);i+=4};w4(sig);if(cen)w2(20);w2(20);w2(0x800);w2(0);w2(tm);w2(dt);w4(c);w4(u.length);w4(u.length);w2(f.length);w2(0);if(cen){w2(0);w2(0);w2(0);w4(0);w4(o)}return v.buffer};C_.push(H1(0x02014b50,1),f);P_.push(H1(0x04034b50),f,u);o+=30+f.length+u.length;n++};
  await add(`${PR.id}.json`,new Blob([dump()]));for(const[,p]of await allOf('foto'))await add('zdjecia/'+p.name,p.b);
  const cl=C_.reduce((a,x)=>a+(x.byteLength??x.length),0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,n,true);e.setUint16(10,n,true);e.setUint32(12,cl,true);e.setUint32(16,o,true);save(`${PR.id}_${stamp()}.zip`,new Blob([...P_,...C_,e.buffer],{type:'application/zip'}))}
const pick=(accept,fn)=>{const i=h('input',{type:'file',accept,hidden:true,onchange:()=>{if(i.files[0])fn(i.files[0]);i.remove()}});document.body.append(i);i.click()};
const restore=()=>pick('.json,application/json',async f=>{try{const j=JSON.parse(await f.text());if(!j.dane)throw 0;if(j.projekt&&j.projekt!==PR.id)return say('To kopia innego projektu: '+(j.nazwa||j.projekt));await version(true);const n=merge(j.dane);pageKopia();say(`Wczytane wpisy: ${n}. Nowsze wpisy z tabletu zostały bez zmian.`)}catch{say('To nie jest plik kopii z tej aplikacji.')}});
async function back(k,j){await version(true);const o=JSON.parse(j).dane;for(const x of new Set([...Object.keys(D),...Object.keys(o)])){const v=o[x]?.v||{};if(JSON.stringify(v)!==JSON.stringify(rec(x)))edit(x,q=>{for(const y in q)delete q[y];Object.assign(q,clone(v))})}pageKopia();say('Przywrócono wersję z '+at(+k)+'. Poprzedni stan też jest na liście.')}
let laySig='';
function layers(){const b=$('lay');if(!b)return;
  const T_=s=>s.c==='ok'?(s.t?`Działa. Ostatnio sprawdzone o ${at(s.t)}.`:'Działa.'):(s.m||'Zapisuję…')+(s.t?` Ostatnia udana kopia o ${at(s.t)}.`:'');
  const tx=[S.tab.c==='ok'?`Każda zmiana zapisuje się od razu, bez internetu.${S.tab.t?' Ostatni zapis o '+at(S.tab.t)+'.':''}`:S.tab.m||'Zapisuję…',T_(S.fol),T_(S.gh)],sig=[!!dir,!!S.fol.ask,cfg.gh?.repo].join();
  /* pola i komunikaty zostają na miejscu, odświeża się tylko stan */
  if(!b.firstChild||sig!==laySig){laySig=sig;const L=(n,...x)=>h('div',{class:'lay'},h('i'),h('div',{},h('h4',{},n),h('p',{}),...x)),r=h('input',{id:'ghr',autocomplete:'off',autocapitalize:'off',spellcheck:'false',placeholder:'nazwa-konta/wizja-dane'}),k=h('input',{id:'ght',type:'password',autocomplete:'off'}),m=h('p',{role:'status'});
   b.replaceChildren(L('1. Pamięć tabletu'),
    L(noDir?'2. Pliki w Pobranych, co 10 minut':'2. Folder na tablecie, co 30 sekund',h('div',{class:'ch'},noDir?h('button',{onclick:async()=>{cfg.auto=!cfg.auto;await put('conf','auto',cfg.auto);if(!cfg.auto)S.fol={c:'',m:'Wyłączone'};autoT=0;laySig='';await folder();stat()}},cfg.auto?'Wyłącz':'Włącz automatyczne pobieranie'):'',!noDir&&S.fol.ask&&h('button',{class:'go',onclick:askDir},'Wznów'),!noDir&&h('button',{onclick:pickDir},dir?'Zmień folder':'Wybierz folder'))),
    L('3. GitHub, co 30 sekund',cfg.gh?h('div',{class:'ch'},h('span',{style:'align-self:center'},cfg.gh.repo),twice('Odłącz',async()=>{cfg.gh=null;await delK('conf','gh');S.gh={c:'',m:'Nie połączono'};stat()})):h('div',{},h('label',{class:'f',for:'ghr'},h('span',{},'Prywatne repozytorium'),r),h('label',{class:'f',for:'ght'},h('span',{},'Token z prawem zapisu tylko do tego repozytorium'),k),h('button',{onclick:()=>ghJoin(r.value,k.value,m)},'Połącz i sprawdź'),m)))}
  [S.tab,S.fol,S.gh].forEach((s,i)=>{const e=b.children[i];e.firstChild.className=s.c;e.lastChild.children[1].textContent=tx[i]})}
async function pageKopia(){const vs=h('div'),pr=h('div');
  $('page').replaceChildren(h('h1',{},'Kopie'),h('div',{id:'lay'}),h('div',{class:'ch',style:'margin:16px 0'},h('button',{class:'go',onclick:async()=>{folRev=ghRev=-1;await version(true);await tick();say('Kopia zrobiona teraz.')}},'Zrób kopię teraz'),h('button',{onclick:saveZip},'Pobierz wszystko ze zdjęciami (ZIP)'),h('button',{onclick:saveJson},'Pobierz same dane'),h('button',{onclick:restore},'Wczytaj kopię')),
   h('h3',{},'Wróć do wcześniejszej wersji'),h('p',{class:'meta'},'Aplikacja pamięta stan co 5 minut, ostatnie 60 wersji.'),vs,h('h3',{},'Projekty'),pr,h('p',{class:'meta',id:'info'},'Wizja SE '+WERSJA));layers();
  const v=(await allOf('wersje')).reverse(),sh=n=>vs.replaceChildren(...v.slice(0,n).map(([k,j])=>h('div',{class:'ver'},h('span',{},new Date(+k).toLocaleString('pl-PL',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'})+`, wpisów: ${(j.match(/"t":\d{10,}/g)||[]).length}`),twice('Przywróć',()=>back(k,j)))),v.length>n?h('button',{style:'margin-top:8px',onclick:()=>sh(99)},'Pokaż starsze'):'',v.length?'':h('p',{},'Jeszcze nie ma zapisanych wersji.'));sh(6);
  const ids=await req(idb.transaction('proj').objectStore('proj').getAll());pr.replaceChildren(...ids.map(p=>h('div',{class:'ver'},h('span',{},p.nazwa),p.id===PR.id?h('b',{},'otwarty'):h('button',{onclick:()=>openProj(p.id)},'Otwórz'))),h('button',{style:'margin-top:10px',onclick:addProj},'Dodaj projekt z pliku'));
  const e=await navigator.storage?.estimate?.().catch(()=>null),per=await navigator.storage?.persisted?.().catch(()=>false);if($('info'))$('info').textContent=`Wizja SE ${WERSJA}. ${e?`Zajęte ${pl(e.usage/1048576)} MB z dostępnych ${pl(e.quota/1073741824)} GB. `:''}${per?'Tablet nie usunie tych danych sam.':'Zainstaluj aplikację na ekranie głównym, żeby tablet nie usunął danych przy braku miejsca.'}`}
/* ---------- projekty i start ---------- */
const addProj=()=>pick('.json,application/json',async f=>{try{const p=JSON.parse(await f.text());if(p.format!=='wizja-projekt'||!/^[a-z0-9-]+$/.test(p.id))throw 0;await put('proj',p.id,p);await openProj(p.id)}catch(e){const m='To nie jest plik projektu.';if(PR)say(m);else $('sm').textContent=m}});
async function openProj(id){if(PR){await version(true).catch(()=>{});await folder()}await put('conf','open',id);location.reload()}
let inst=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();inst=e;if($('ins'))$('ins').hidden=false});
function start(msg){$('start').hidden=false;$('start').replaceChildren(h('h1',{},'Wizja SE'),h('p',{},'Inwentaryzacja budynku na rzutach. Dane zostają na tablecie i w Twoich kopiach.'),h('div',{class:'ch'},h('button',{class:'go',onclick:addProj},'Wczytaj plik projektu'),h('button',{id:'ins',hidden:!inst,onclick:()=>inst?.prompt()},'Zainstaluj na tablecie')),h('p',{id:'sm',role:'alert'},msg||''))}
async function boot(){
  addEventListener('error',e=>{if(PR){say('Wystąpił błąd, ale wpisy są zapisane. Jeśli coś nie działa, zamknij i otwórz aplikację.',8000);console.error(e.error)}});
  if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
  navigator.storage?.persist?.().catch(()=>{});
  try{idb=await openDb();idb.onversionchange=()=>idb.close()}catch(e){return start('Przeglądarka nie daje dostępu do pamięci. Otwórz aplikację w Chrome, nie w trybie incognito.')}
  dir=await getK('conf','dir')||null;cfg.gh=await getK('conf','gh')||null;cfg.auto=noDir&&await getK('conf','auto');if(noDir&&!cfg.auto)S.fol.m='Ta przeglądarka nie daje dostępu do folderu, ale może sama pobierać kopie.';if(dir)S.fol={c:'wait',m:'Sprawdzam folder…'};if(cfg.gh)S.gh={c:'wait',m:'Łączę…'};
  const id=await getK('conf','open'),p=id&&await getK('proj',id);if(!p)return start();
  PR=p;rooms=p.pomieszczenia;pts=p.punkty;LV=p.poziomy;KON=LV.flatMap((l,i)=>l.k?[i]:[]);TABS=[...LV.map(x=>x.n),'Lista','Okna i drzwi','Kopie'];imgs=p.obrazy.map(s=>{const m=new Image();m.src=s;m.alt='';return m});if(!(ui.tab<TABS.length))ui.tab=0;
  for(const[k,e]of await allOf('dane'))D[k]=e;
  const px=`wz:${p.id}:`;try{for(let i=0;i<localStorage.length;i++){const q=localStorage.key(i);if(!q.startsWith(px))continue;const k=q.slice(px.length);try{const e=JSON.parse(localStorage.getItem(q));if(e&&(!D[k]||e.t>D[k].t)){D[k]=e;put('dane',p.id+'|'+k,e).catch(()=>{})}}catch{}}}catch{}
  document.title=p.nazwa;$('start').hidden=true;$('hd').hidden=$('mn').hidden=false;show();
  setInterval(tick,CO);tick();addEventListener('online',tick);document.addEventListener('visibilitychange',()=>{if(document.hidden)tick()});addEventListener('pagehide',tick);
  if(!dir&&!cfg.gh&&!cfg.auto)bar('Włącz kopie: wybierz folder na tablecie i połącz GitHub.',['Ustaw kopie',()=>{bar('');ui.tab=TABS.length-1;saveUi();close();show()}])}

function show(){const p=isPlan();$('view').hidden=!p;$('page').hidden=p;tabs();tools();if(p){draw();fit();say(ui.mode==='pok'?'Dotknij pomieszczenia, żeby otworzyć kartę.':'Rysuj rysikiem lub palcem. Dwa palce przesuwają i powiększają.')}else{$('page').scrollTop=0;[pageList,pageOk,pageKopia][ui.tab-LV.length]()}}
let rfT;function refresh(k,remote){sums();if(isPlan()){if(ui.mode==='pok'){const r=rooms.find(r=>rk(r)===k||(k.startsWith('pkt_')&&r.i===sel));if(r&&r.l===ui.tab)$('g'+r.i)?.replaceWith(roomEl(r))}else if(k.startsWith('szkic_')&&!act?.el)sketch()}
  if(remote){clearTimeout(rfT);rfT=setTimeout(()=>{if(document.activeElement?.matches?.('input,textarea'))return;if(!isPlan())show();else if(sel&&k==='pom_'+sel)openRoom(sel)},400)}}
const _open=openRoom;$('pb').addEventListener('input',()=>{if(sel&&ui.mode==='pok')last=sel});$('pb').addEventListener('click',e=>{if(sel&&ui.mode==='pok'&&e.target.closest('button'))last=sel});
let W0=0;const rob=new ResizeObserver(()=>{const w=vw.clientWidth;if(isPlan()&&w&&(!W0||Math.abs(w-W0)>1&&$('panel').hidden)){fit()}if(w)W0=w});rob.observe(vw);
boot();
}
