/* ---------- workout v2: glass, focus mode ---------- */
const WI={
 back:'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
 check:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
 plus:'<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
 clock:'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M10 2h4"/></svg>',
 swap:'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/></svg>',
 skip:'<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 5.5v13l9-6.5zM16.5 5h2.5v14h-2.5z"/></svg>',
 cloud:'<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.6 1.6A3.3 3.3 0 0 0 7 18z"/></svg>'};
const RC=2*Math.PI*20;
const fmtT=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const fmtDur=ms=>{const s=Math.max(0,Math.floor(ms/1000)),h=Math.floor(s/3600),m=Math.floor(s%3600/60);return h?`${h}:${String(m).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`:fmtT(s)};
const wkE1=s=>toKg(s.w,s.u)*(1+s.r/30);
function bestBefore(name){let best=0;S.history.forEach(h=>h.blocks.forEach(b=>{if(b.name===name)b.sets.forEach(s=>{if(s.status==='completed'&&!s.check)best=Math.max(best,wkE1(s))})}));return best}
function prIds(b){const out=new Set();let best=bestBefore(b.name);if(!best)return out;b.sets.forEach(s=>{if(s.status==='completed'&&!s.check&&wkE1(s)>best+1e-6){best=wkE1(s);out.add(s.id)}});return out}
function ghostFor(b,i){const pv=prevFor(b.name,i);const last=b.sets.slice(0,i).filter(s=>s.status==='completed').slice(-1)[0];const s=b.sets[i];
 const t=s&&s.target&&parseInt(s.target);return{w:pv?dispW(pv.w,pv.u):last?dispW(last.w,last.u):'',r:pv?String(pv.r):(t>0?String(t):last?String(last.r):'')}}
function wkVolume(w){const lb=S.prefs.unit==='lb';let v=0;w.blocks.forEach(b=>b.sets.forEach(s=>{if(s.status==='completed'&&!s.check)v+=toKg(s.w,s.u)*s.r}));return Math.round(lb?v/0.45359237:v)}
function restDock(){const r=S.rest;if(!r)return'';const left=Math.max(0,Math.ceil((r.endsAt-Date.now())/1000));const pct=r.complete?0:Math.min(1,left/r.total);
return `<div class="restdock glass ${r.complete?'done':''}" data-timer role="timer"><div class="rring"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20" class="trk"/><circle cx="24" cy="24" r="20" class="prg" data-tring style="stroke-dasharray:${RC};stroke-dashoffset:${RC*(1-pct)}"/></svg>${r.complete?`<span class="rdone">${WI.check}</span>`:''}</div>
<div class="rtxt"><div class="rlab">${r.complete?'Rest complete':'Resting'}</div><div class="rtime num" ${r.complete?'':'data-tleft'}>${r.complete?'Go lift':fmtT(left)}</div></div>
${r.complete?`<button class="gicon" data-a="restSkip" aria-label="Dismiss">${WI.check}</button>`:`<button class="gicon txt" data-a="restAdj" data-v="-1" aria-label="Minus 15 seconds">−15</button><button class="gicon txt" data-a="restAdj" data-v="1" aria-label="Plus 15 seconds">+15</button><button class="gicon" data-a="restSkip" aria-label="Skip rest">${WI.skip}</button>`}</div>`}
function setRows(b){const unit=S.prefs.unit;const prs=prIds(b);let n=0;
return b.sets.map((s,i)=>{n++;const pv=prevFor(b.name,i);const planned=s.status==='planned';const g=planned?ghostFor(b,i):null;const cls=planned?'planned':s.check?'warn':'done';
return `<div class="srow ${cls} ${U.flash===s.id?'flash':''}" data-a="editSet" data-b="${b.id}" data-s="${s.id}" role="button" tabindex="0" aria-label="Set ${n}">
<span class="n num">${n}</span><span class="p num">${pv?`${dispW(pv.w,pv.u)} × ${pv.r}`:'—'}</span>
<span class="m num">${planned?`<i class="ghost">${g.w||'—'}</i>`:dispW(s.w,s.u)}</span><span class="m num">${planned?`<i class="ghost">${pv?pv.r:(s.target||g.r||'—')}</i>`:s.r}</span>
<button class="ck" data-a="quickDone" data-b="${b.id}" data-s="${s.id}" aria-label="${planned?'Complete':'Edit'} set ${n}">${s.check?'!':WI.check}</button>${prs.has(s.id)?'<i class="prb">PR</i>':''}</div>`}).join('')}
function exCard(b){const unit=S.prefs.unit;const done=b.sets.filter(s=>s.status==='completed');const pv=prevFor(b.name,done.length);const last=done.slice(-1)[0];
const hint=pv?`Last time <b class="num">${dispW(pv.w,pv.u)} ${unit} × ${pv.r}</b>. Match it or beat it.`:last?`Working weight <b class="num">${dispW(last.w,last.u)} ${unit}</b>`:'First time here. Start light and log your first set.';
const d=U.draft&&U.draft.b===b.id?U.draft:null;const eq=((EX[b.name]&&EX[b.name][4])||'Equipment').replace(/^./,c=>c.toUpperCase());
return `<section class="glass excard">
<div class="exhead">${thumb(b.name,52)}<div class="exmeta"><button class="exname" data-a="openLib" data-v="pick" title="Switch exercise">${esc(b.name)}</button>
<div class="exsub"><button class="mini" data-a="equip">${esc(eq)}</button><button class="mini" data-a="restPick" data-ctx="block">${WI.clock}<span>${b.rest?fmtT(b.rest):'Off'}</span></button></div></div>${mmap(b.name)}</div>
<div class="hint">${hint}</div>
<div class="stable"><div class="shead"><span class="n">Set</span><span class="p">Previous</span><button class="m uflip" data-a="toggleUnit" aria-label="Switch to ${unit==='kg'?'lb':'kg'}">${unit} ${WI.swap}</button><span class="m">Reps</span><span class="t"></span></div>
${setRows(b)}${!b.sets.length&&!d?'<div class="sempty">No sets yet. Say one, or tap Add set.</div>':''}
${d?`<div class="srow draft"><span class="n">${b.sets.length+1}</span><span class="p">New</span><input class="numin m" id="dw" inputmode="decimal" placeholder="${unit}" value="${esc(d.w)}" aria-label="Set weight"><input class="numin m" id="dr" inputmode="numeric" placeholder="Reps" value="${esc(d.r)}" aria-label="Set reps"><button class="ck go" data-a="saveDraft" aria-label="Save set">${WI.check}</button></div>`:''}</div>
<div class="exfoot"><button class="gbtn" data-a="${d?'cancelDraft':'addSet'}">${d?'Cancel':`${WI.plus}<span>Add set</span>`}</button></div></section>`}
function exStrip(w){return `<div class="exstrip">${w.blocks.map((x,i)=>{const t=x.sets.length,c=x.sets.filter(s=>s.status==='completed').length;const p=t?c/t:0;
return `<button class="exchip ${i===w.active?'on':''} ${t&&c===t?'full':''}" data-a="selectBlock" data-v="${i}"><span class="pring" style="--p:${p*360}deg"><i class="num">${c}</i></span><span class="nm">${esc(x.name.replace(/ - .*$/,''))}</span></button>`}).join('')}
<button class="exchip add" data-a="openLib" data-v="pick" aria-label="Add exercise">${WI.plus}<span class="nm">Exercise</span></button></div>`}
function wkSync(){const pend=pendingCount();const st=!S.prefs.cloud?['','Saved on this device']:!S.online?['off',`Offline · ${pend} waiting to back up`]:pend?['busy',`Backing up ${pend}…`]:['ok','Saved · backed up'];
return `<div class="wksync ${st[0]}"><i></i>${st[1]}</div>`}
function workoutScreen(){const w=S.workout;const bg='';
const head=(inner)=>`<header class="wkhead"><div class="wkbar"><button class="gicon" data-a="go" data-v="routines" aria-label="Back to routines">${WI.back}</button>${inner}</div>`;
if(!w)return `${bg}<div class="scroll wk">${head(`<div class="wkt"><div class="wkname">Workout</div></div><span style="width:44px"></span>`)}</header><div class="wkbody"><section class="glass excard wkempty"><div class="heading">${U.finished?'Workout saved':'Ready when you are'}</div><p class="muted" style="margin:0">${U.finished?'It’s in your history. Nice work.':'Pick an exercise, or just say it: “Bench, 60 for 8.”'}</p><button class="gbtn lime big" data-a="openLib" data-v="pick">${WI.plus}<span>Choose an exercise</span></button><button class="gbtn big" data-a="go" data-v="voice">Plan it in chat</button></section></div></div>`;
const b=w.blocks[w.active];const next=w.blocks[w.active+1];const sets=savedCount(w);const exDone=w.blocks.filter(x=>x.sets.length&&x.sets.every(s=>s.status==='completed')).length;
const allDone=b&&b.sets.length&&b.sets.every(s=>s.status==='completed');
return `${bg}<div class="scroll wk">${head(`<div class="wkt"><div class="wkname">${esc(w.name)}</div><div class="wkdur num" data-dur>${fmtDur(Date.now()-w.startedAt)}</div></div><button class="gbtn lime sm" data-a="finishAsk">Finish</button>`)}
${(()=>{const tot=w.blocks.reduce((a,x)=>a+x.sets.length,0),dn=w.blocks.reduce((a,x)=>a+x.sets.filter(q=>q.status==='completed').length,0),pc=tot?Math.round(dn/tot*100):0;return tot?`<div class="wkprog" role="progressbar" aria-valuenow="${dn}" aria-valuemax="${tot}"><i style="width:${pc}%"></i><b class="num" style="left:clamp(22px,${pc}%,calc(100% - 22px))">${dn}/${tot}</b></div>`:''})()}<div class="wkstats"><div><b class="num">${wkVolume(w).toLocaleString()}</b><span>${S.prefs.unit} volume</span></div><div><b class="num">${sets}</b><span>sets</span></div><div><b class="num">${exDone}/${w.blocks.length}</b><span>exercises</span></div></div></header>
<div class="wkbody">${w.blocks.length?exStrip(w):''}
${allDone&&next?`<button class="glass nextup" data-a="selectBlock" data-v="${w.active+1}"><div><div class="rlab">Next up</div><div class="body">${esc(next.name)}</div></div><span class="gicon lime">${WI.back.replace('M15 5l-7 7 7 7','M9 5l7 7-7 7')}</span></button>`:''}
${b?exCard(b):`<section class="glass excard wkempty"><div class="heading">No exercises yet</div><p class="muted" style="margin:0">Add one, or say “switch to squat”.</p><button class="gbtn lime big" data-a="openLib" data-v="pick">${WI.plus}<span>Add exercise</span></button></section>`}
${wkSync()}</div></div>${restDock()}`}
Object.assign(A,{
quickDone(d){const W=S.workout;const bi=W.blocks.findIndex(x=>x.id===d.b);const b=W.blocks[bi];const i=b.sets.findIndex(x=>x.id===d.s);const s=b.sets[i];
 if(s.status!=='planned')return A.editSet(d);const g=ghostFor(b,i);const w=parseFloat(String(g.w).replace(',','.')),r=parseInt(g.r)||parseInt(s.target);
 if(!(w>=0)||!(r>0)){A.editSet(d);return}W.active=bi;const check=toKg(w,S.prefs.unit)>400||r>50;
 Object.assign(s,{w,r,u:S.prefs.unit,status:'completed',check,synced:false,t:Date.now()});log(check?'Set logged · check this set':'Set logged','Typed');beep(check?440:988);haptic();if(b.rest&&!check)startRest(b.rest);flash(s.id);render()}});
function flash(id){U.flash=id;clearTimeout(flash.t);flash.t=setTimeout(()=>{U.flash=null},900)}
const _addSetV1=A.addSet;A.addSet=function(d){_addSetV1(d);setTimeout(()=>{const el=$('.srow.draft');if(el)el.scrollIntoView({block:'center',behavior:'smooth'})},40)};
const _logSetV1=logSet;logSet=function(...a){const s=_logSetV1(...a);if(s)flash(s.id);return s};
setInterval(()=>{const w=S.workout;document.querySelectorAll('[data-dur]').forEach(e=>{if(w)e.textContent=fmtDur(Date.now()-w.startedAt)});const r=S.rest;if(r&&!r.complete){const left=Math.max(0,(r.endsAt-Date.now())/1000);document.querySelectorAll('[data-tring]').forEach(e=>e.style.strokeDashoffset=RC*(1-Math.min(1,left/r.total)))}},250);
document.addEventListener('pointerdown',e=>{const el=e.target.closest('.gbtn,.gicon,.exchip,.ck,.srow,.mini,.nextup,.btn,.chip,.pill,.xbtn,.option,.tab,.round,.saychips button,.restgrid button,.libitem,.panel .themes button');if(!el)return;const r=el.getBoundingClientRect();const k=r.width/el.offsetWidth||1;const s=document.createElement('span');s.className='rip';s.style.left=(e.clientX-r.left)/k+'px';s.style.top=(e.clientY-r.top)/k+'px';el.appendChild(s);setTimeout(()=>s.remove(),650)});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.classList&&e.target.classList.contains('srow')){e.preventDefault();e.target.click()}});

Object.assign(A,{theme(d){S.prefs.theme=d.v;render();toast(THEMES.find(t=>t[0]===d.v)[1]+' design')},palette(d){S.prefs.palette=d.v;render();toast(PALETTES.find(t=>t.k===d.v).n+' colours')}});
document.addEventListener('keydown',e=>{if(e.target.closest&&e.target.closest('input,textarea'))return;if(e.key==='c'||e.key==='C'){const i=PALETTES.indexOf(curPal());A.palette({v:PALETTES[(i+1)%PALETTES.length].k})}
if(e.key==='t'||e.key==='T'){const i=THEMES.findIndex(t=>t[0]===(S.prefs.theme||'frost'));A.theme({v:THEMES[(i+1)%THEMES.length][0]})}});
function appearanceCard(){const cur=S.prefs.theme||'frost';return `<div class="gap8"><div class="caption" style="font-weight:600">Appearance</div><div class="card" style="padding:14px;gap:8px">${THEMES.map(([k,n,d])=>`<button class="option ${cur===k?'on':''}" data-a="theme" data-v="${k}"><span class="tswatch ${k}"></span><span style="flex:1"><span class="body" style="font-weight:600;display:block">${n}</span><span class="caption">${d}</span></span><span class="radio"></span></button>`).join('')}</div></div><div class="gap8"><div class="caption" style="font-weight:600">Colours</div><div class="card" style="padding:14px;gap:8px">${PALETTES.map(p=>`<button class="option ${curPal().k===p.k?'on':''}" data-a="palette" data-v="${p.k}">${palSwatch(p)}<span style="flex:1"><span class="body" style="font-weight:600;display:block">${p.n}</span><span class="caption">${p.d}</span></span><span class="radio"></span></button>`).join('')}</div></div>`}

A.vsend=()=>{const i=$('#vmsg');const v=i&&i.value.trim();if(!v)return;i.value='';handle(v,'Typed');render();setTimeout(()=>$('#vmsg')?.focus(),0)};

/* ---------- liquid voice blob ---------- */
const BLOB={mx:0,my:0,tx:0,ty:0,press:0,lt:'',amp:0,t:0,mic:null,an:null,buf:null,lastLen:-1,speakUntil:0,sim:0,simT:0};
async function blobMic(){if(BLOB.an||!navigator.mediaDevices?.getUserMedia)return;try{const st=await navigator.mediaDevices.getUserMedia({audio:true});const ac=new (window.AudioContext||window.webkitAudioContext)();const src=ac.createMediaStreamSource(st);const an=ac.createAnalyser();an.fftSize=512;src.connect(an);BLOB.an=an;BLOB.buf=new Uint8Array(an.fftSize)}catch(e){BLOB.an=null}}
function blobSim(dt){BLOB.simT-=dt;if(BLOB.simT<=0){BLOB.sim=Math.random()<.25?0.05:0.35+Math.random()*.65;BLOB.simT=.08+Math.random()*.18}return BLOB.sim}
let blobPrev=performance.now();
function blobLoop(now){const dt=Math.min(.05,(now-blobPrev)/1000);blobPrev=now;const el=document.getElementById('blob');
if(el){const v=S.voice;const len=v.chat.length;if(BLOB.lastLen>=0&&len>BLOB.lastLen&&!v.chat[len-1].me)BLOB.speakUntil=now+1800;BLOB.lastLen=len;
let target=0,speed=.6;
if(U.listening){speed=2.2;if(BLOB.an){BLOB.an.getByteTimeDomainData(BLOB.buf);let s=0;for(const x of BLOB.buf){const d=(x-128)/128;s+=d*d}target=Math.min(1,Math.sqrt(s/BLOB.buf.length)*7)}else target=blobSim(dt)}
else if(U.thinking){speed=1.4;target=.25+.2*Math.sin(now/180)}
else if(now<BLOB.speakUntil){speed=1.8;target=blobSim(dt)*.8}
BLOB.amp+=(target-BLOB.amp)*(target>BLOB.amp?.3:.1);BLOB.t+=dt*speed;const a=BLOB.amp,t=BLOB.t,k=2.2+a*11;BLOB.mx+=(BLOB.tx-BLOB.mx)*.08;BLOB.my+=(BLOB.ty-BLOB.my)*.08;const fl=document.getElementById('bfloat');if(fl)fl.style.setProperty('--amp',a.toFixed(3));el.style.setProperty('--mx',BLOB.mx.toFixed(3));el.style.setProperty('--my',BLOB.my.toFixed(3));
const r=i=>(50+k*Math.sin(t*(1.3+i*.37)+i*1.7)).toFixed(1)+'%';
el.style.borderRadius=`${r(0)} ${r(1)} ${r(2)} ${r(3)} / ${r(4)} ${r(5)} ${r(6)} ${r(7)}`;
el.style.setProperty('--amp',a.toFixed(3));el.style.transform=`translate(${(BLOB.mx*10).toFixed(1)}px,${(BLOB.my*10).toFixed(1)}px) scale(${(1+a*.14+.018*Math.sin(t*1.1)+BLOB.press).toFixed(3)},${(1+a*.14+.018*Math.sin(t*1.1)-BLOB.press*.6).toFixed(3)}) rotate(${(Math.sin(t*.4)*3).toFixed(2)}deg)`;BLOB.press*=.82;const ln=document.querySelector('.vline');if(ln&&ln.textContent!==BLOB.lt){if(!ln.id||!U.listening){ln.classList.remove('in');void ln.offsetWidth;ln.classList.add('in')}BLOB.lt=ln.textContent}}
else BLOB.lastLen=-1;
requestAnimationFrame(blobLoop)}
requestAnimationFrame(blobLoop);
{const _mic=A.mic;A.mic=(...x)=>{if(!U.listening)blobMic();return _mic(...x)}}

document.addEventListener('pointermove',e=>{const v=document.querySelector('.vonly');if(!v){BLOB.tx=BLOB.ty=0;return}const r=v.getBoundingClientRect();BLOB.tx=Math.max(-1,Math.min(1,(e.clientX-(r.left+r.width/2))/(r.width/2)));BLOB.ty=Math.max(-1,Math.min(1,(e.clientY-(r.top+r.height*.4))/(r.height/2)))});
document.addEventListener('pointerleave',()=>{BLOB.tx=BLOB.ty=0});
document.addEventListener('pointerdown',e=>{if(e.target.closest&&e.target.closest('.vorb'))BLOB.press=-.08});
document.addEventListener('pointerup',e=>{if(e.target.closest&&e.target.closest('.vorb'))BLOB.press=.07});

A.mopen=d=>{U.mopen=U.mopen===d.v?null:d.v;render()};

/* ---------- dynamic voice button ---------- */
const VB={px:-1e4,py:-1e4,x:0,y:0};
document.addEventListener('pointermove',e=>{VB.px=e.clientX;VB.py=e.clientY},{passive:true});
function vbLoop(){const b=document.querySelector('.vb2');if(b){const f=b.querySelector('.vb-float');const r=f.getBoundingClientRect();const cx=r.left+r.width/2,cy=r.top+r.height/2;const dx=VB.px-cx,dy=VB.py-cy,d=Math.hypot(dx,dy);const k=d<140?(1-d/140):0;
VB.x+=(dx*k*.22-VB.x)*.14;VB.y+=(dy*k*.22-VB.y)*.14;b.style.setProperty('--tx',VB.x.toFixed(2)+'px');b.style.setProperty('--ty',VB.y.toFixed(2)+'px');b.classList.toggle('near',k>.2);
if(S.rest&&!S.rest.complete){const left=Math.max(0,(S.rest.endsAt-Date.now())/1000);const ring=document.getElementById('vbring');if(ring)ring.style.strokeDashoffset=(100-left/S.rest.total*100).toFixed(2);const t=document.getElementById('vbtip');if(t){const s=Math.ceil(left);t.textContent=`Rest ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`}}}
requestAnimationFrame(vbLoop)}
requestAnimationFrame(vbLoop);
A.vgo=()=>{const b=document.querySelector('.vb2');const app=$('.app');if(!b||matchMedia('(prefers-reduced-motion: reduce)').matches){A.go({v:'voice'});return}
b.classList.add('go');const ar=app.getBoundingClientRect(),sc=ar.width/app.offsetWidth,r=b.querySelector('.vb-blob').getBoundingClientRect();
const x=(r.left-ar.left+r.width/2)/sc+'px',y=(r.top-ar.top+r.height/2)/sc+'px';const p=document.createElement('i');p.className='vb-portal';p.style.left=x;p.style.top=y;app.appendChild(p);p.getBoundingClientRect();p.classList.add('open');
setTimeout(()=>{A.go({v:'voice'});const q=document.createElement('i');q.className='vb-portal open out';q.style.left=x;q.style.top=y;$('.app').appendChild(q);setTimeout(()=>q.remove(),500)},340)};
