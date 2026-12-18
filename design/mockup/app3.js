/* ---------- workout ---------- */
function savedCount(w){return w?w.blocks.reduce((a,b)=>a+b.sets.filter(s=>s.status==='completed').length,0):0}
function prevFor(name,idx){for(const h of S.history){const b=h.blocks.find(b=>b.name===name);if(b){const c=b.sets.filter(s=>s.status==='completed');if(c[idx])return c[idx]}}return null}
function restTimer(){const r=S.rest;if(!r)return'';const left=Math.max(0,Math.ceil((r.endsAt-Date.now())/1000));
return `<div class="timer" data-timer><div style="flex:1;min-width:0">${r.complete?'<div class="body accent">Rest complete</div>':`<div class="caption">Rest timer</div><div class="heading accent num" data-tleft>${Math.floor(left/60)}:${String(left%60).padStart(2,'0')}</div><div class="bar"><i data-tbar style="width:${Math.min(100,left/r.total*100)}%"></i></div>`}</div>
<div class="rowc" style="gap:6px">${r.complete?'':`<button class="tb" data-a="restAdj" data-v="-1">−15s</button><button class="tb" data-a="restAdj" data-v="1">+15s</button>`}<button class="tb" data-a="restSkip">${r.complete?'Dismiss':'Skip'}</button></div></div>`}
function setTable(b,compact){const unit=S.prefs.unit;const rows=b.sets;const vis=compact?rows.slice(-2):rows;let n=rows.length-vis.length;
return `<div class="table inset">${compact?'':`<div class="cols caption" style="padding:4px 4px 0"><span class="n">Set</span><span class="p">Previous</span><span class="m">Weight (${unit})</span><span class="m">Reps</span><span class="t"></span></div>`}
${vis.map((s,i)=>{n++;const idx=rows.indexOf(s);const pv=prevFor(b.name,idx);const planned=s.status==='planned';
return `<button class="cols setrow ${planned?'planned':''} ${s.check?'check':''}" data-a="editSet" data-b="${b.id}" data-s="${s.id}"><span class="n muted num">${n}</span>${compact?'':`<span class="p caption num">${pv?`${dispW(pv.w,pv.u)}×${pv.r}`:'—'}</span>`}<span class="m body num">${s.w!=null?dispW(s.w,s.u):'—'}</span><span class="m body num">${planned?(s.target||'—'):(s.r??'—')}</span><span class="t"><span class="tick ${planned?'plan':s.check?'warn':''}"></span></span></button>`}).join('')}
${!rows.length&&!compact?'<div class="caption" style="padding:12px;text-align:center">No sets yet. Say one, or add it below.</div>':''}</div>`}
function currentExercise(b){const unit=S.prefs.unit;const last=b.sets.filter(s=>s.status==='completed').slice(-1)[0];const pv=prevFor(b.name,b.sets.filter(s=>s.status==='completed').length);
const hint=pv?`Last time: ${dispW(pv.w,pv.u)} ${unit} × ${pv.r}. Try matching it.`:last?`Working weight ${dispW(last.w,last.u)} ${unit}.`:'No previous sets. Start light and log your first set.';
const d=U.draft&&U.draft.b===b.id?U.draft:null;
return `<div class="gap" style="gap:18px"><div class="gap8">${exLabel(b.name,'',true)}<button class="caption" style="text-align:left" data-a="equip">Equipment · ${esc((EX[b.name]&&EX[b.name][4])||'Unknown').replace(/^./,c=>c.toUpperCase())} ▾</button><div class="caption">${hint}</div>
<button class="restpill" data-a="restPick" data-ctx="block"><span class="clock"></span>Rest: ${restLabel(b.rest)}</button></div>
${setTable(b)}
${d?`<div class="cols draft"><span class="n body">+</span><span class="p caption">New</span><input class="numin m" id="dw" inputmode="decimal" placeholder="${unit}" value="${esc(d.w)}" aria-label="Set weight"><input class="numin m" id="dr" inputmode="numeric" placeholder="Reps" value="${esc(d.r)}" aria-label="Set reps"><button class="t accent" data-a="saveDraft" aria-label="Save set" style="font-size:18px;min-width:40px;min-height:44px">✓</button></div>`:''}
<button class="btn sec" data-a="${d?'cancelDraft':'addSet'}">${d?'Cancel new set':'+ Add set'}</button>
<button class="caption" data-a="toggleUnit" style="align-self:center;min-height:40px">${unit} ⇅</button></div>`}
function workoutScreen(){const w=S.workout;
if(!w)return `<div class="scroll"><div class="content"><div class="header"><h1 class="title">Workout</h1></div><button class="back" data-a="go" data-v="routines">‹&nbsp; Routines</button><p class="muted">${U.finished?'Workout finished. Saved to your history.':'No exercises yet.'}</p><button class="btn" data-a="go" data-v="voice">Create a plan in chat</button><button class="btn sec" data-a="openLib" data-v="pick">Choose an exercise &nbsp;+</button></div></div>`;
const b=w.blocks[w.active];const others=w.blocks.filter((x,i)=>i!==w.active);const next=w.blocks[w.active+1];
return `<div class="scroll"><div class="content"><div class="header"><h1 class="title" style="font-size:30px">${esc(w.name)}</h1><span class="pill num">${savedCount(w)} saved sets</span></div>
<button class="back" data-a="go" data-v="routines" style="margin-top:-12px">‹&nbsp; Routines</button>
${restTimer()}
${next&&b&&b.sets.length&&b.sets.every(s=>s.status==='completed')?`<button class="card tight" data-a="selectBlock" data-v="${w.active+1}" style="flex-direction:row;align-items:center;text-align:left"><div style="flex:1"><div class="caption">Next exercise</div><div class="body">${esc(next.name)}</div></div><span class="accent">Start ›</span></button>`:''}
${b?currentExercise(b):'<p class="muted">No exercises yet.</p>'}
<button class="btn sec" data-a="openLib" data-v="pick">${b?'Switch exercise':'Choose an exercise'} &nbsp;+</button>
${others.length?`<div class="gap"><div class="caption">In this workout</div>${w.blocks.map((x,i)=>i===w.active?'':`<button class="card tight" data-a="selectBlock" data-v="${i}" style="text-align:left"><div class="spread"><span class="body">${esc(x.name)}</span><span class="caption num">${x.sets.filter(s=>s.status==='completed').length}/${x.sets.length} sets</span></div>${x.sets.length?setTable(x,true):''}</button>`).join('')}</div>`:''}
<button class="btn sec" data-a="finishAsk">Finish workout</button>
<p class="caption" style="margin:0">${syncLine()}</p></div></div>`}
function syncLine(){const pend=pendingCount();if(!S.prefs.cloud)return'Saved on this device.';if(!S.online)return`Saved on this device · offline, ${pend} waiting to back up`;return pend?`Saved on this device · backing up ${pend}…`:'Saved on this device · backed up'}
function pendingCount(){let n=0;const all=[...(S.workout?[S.workout]:[]),...S.history];all.forEach(w=>w.blocks.forEach(b=>b.sets.forEach(s=>{if(s.status==='completed'&&!s.synced)n++})));return n}
/* ---------- voice ---------- */
function voiceScreen(){const v=S.voice;const listening=!!U.listening;const lastAi=v.chat.filter(m=>!m.me).slice(-1)[0];
const line=listening?`<div class="vline on" id="heard">${esc(U.heard||'Listening…')}</div>`:U.thinking?`<div class="vline">Thinking…</div>`:`<div class="vline">${lastAi?esc(lastAi.t):'Tap to talk'}</div>`;
return `<div class="vonly"><button class="vorb" data-a="mic" aria-label="${listening?'Stop listening':'Start listening'}"><span class="bfloat" id="bfloat"><i class="bring"></i><i class="bring r2"></i><div class="blob ${listening?'listening':U.thinking?'thinking':''}" id="blob"><i class="bl b1"></i><i class="bl b2"></i><i class="bl b3"></i><i class="bcaus"></i><i class="blsheen"></i></div></span><span class="bshadow"></span></button>${line}
<div class="vcompose composer"><input class="input" id="vmsg" placeholder="Type a set or question" aria-label="Message spotr" autocomplete="off"><button class="round white" data-a="vsend" aria-label="Send" style="color:#111">${ICON.send||'↑'}</button><button class="round" data-a="voiceClose" aria-label="Close voice">${ICON.close}</button></div></div>`}
/* ---------- profile ---------- */
function e1rm(s){if(s.status!=='completed'||s.check||!s.w||!s.r||s.r>10)return 0;const kg=toKg(s.w,s.u);return s.r===1?kg:kg*(1+s.r/30)}
function muscleStats(){const res={};GROUPS.forEach(g=>res[g[0]]={sets:0,vol:0,best:null});[...S.history].forEach(h=>h.blocks.forEach(b=>{const c=EX[b.name];if(!c)return;const prim=c[2]||[];
GROUPS.forEach(([k,,slugs])=>{if(prim.some(p=>slugs.includes(p))){b.sets.forEach(s=>{if(s.status!=='completed'||s.check)return;res[k].sets++;res[k].vol+=toKg(s.w||0,s.u)*(s.r||0);const e=e1rm(s);if(e&&(!res[k].best||e>res[k].best.e))res[k].best={e,name:b.name}})}})}));return res}
function rankArea(rows,P,unit,cv,ico){const f=P.cat==='female'?.62:1;const bwkg=P.bw?toKg(P.bw,unit):0;const L=['B','N','I','A','E'];
const R=rows.map(r=>{let st='empty',pct=0,sub='Not trained yet',badge='',next='';
if(r.m.sets&&!r.th){st='nobench';sub=`${r.m.sets} sets · no benchmark`}
else if(r.m.best&&!P.bw){st='locked';sub=`${cv(r.m.best.e)} ${unit} 1RM`}
else if(r.m.best&&r.th){const nx=r.idx+1;const lo=r.idx>=0?r.th[r.idx]:0,hi=r.th[nx];
if(hi){pct=Math.max(4,Math.min(100,(r.ratio-lo)/(hi-lo)*100));const need=Math.max(1,Math.ceil(cv(hi*bwkg*f-r.m.best.e)));next=`${need} ${unit} to ${TIERS[nx]}`}else pct=100;
st=r.idx>=0?'ranked':'below';badge=r.idx>=0?r.tier:'';sub=`${cv(r.m.best.e)} ${unit} 1RM · ${next||'Top tier'}`}
else if(r.m.sets){sub=`${r.m.sets} sets · needs 1–10 reps`}
return{...r,st,pct,sub,badge}});
const order={ranked:0,below:1,locked:2,nobench:3,empty:4};R.sort((x,y)=>order[x.st]-order[y.st]||y.idx-x.idx||y.ratio-x.ratio);
const ranked=R.filter(r=>r.st==='ranked');const avg=ranked.length?Math.round(ranked.reduce((a,r)=>a+r.idx,0)/ranked.length):-1;
const bench=R.filter(r=>r.th).length;let pos=0;
return `<div class="spread"><h2 class="heading">Muscle ranks</h2><span class="caption">Last 90 days</span></div>
<div class="rkhero"><div class="rkemb lv${avg+1}"><span>${avg>=0?L[avg]:'?'}</span></div><div style="flex:1;min-width:0"><div class="caption">Overall rank</div><div class="rk-t">${avg>=0?TIERS[avg]:P.bw?'Unranked':'Locked'}</div><div class="caption">${P.bw?`${ranked.length} of ${bench} muscle groups ranked · ${fmtW(P.bw)} ${unit} · ${P.cat==='female'?'Female':'Male'}`:'Add bodyweight to rank your lifts'}</div></div><button class="pill ${P.bw?'':'lime'}" data-a="openCompare">${P.bw?'Edit':'Set up'}</button></div>
<div class="rkladder">${TIERS.map((t,i)=>`<div class="${i<=avg?'on':''} ${i===avg?'cur':''}"><i></i><span>${t}</span></div>`).join('')}</div>
<div class="rklist">${R.map(r=>{const p=r.st==='ranked'?++pos:null;const open=U.mopen===r.k;
return `<button class="rkrow ${r.st} ${open?'open':''}" data-a="mopen" data-v="${r.k}"><span class="rkpos num">${p||'–'}</span><span class="rkemb sm lv${r.st==='ranked'?r.idx+1:0}"><span>${r.st==='ranked'?L[r.idx]:''}</span></span><span class="rkmid"><span class="rkname">${r.l}</span><span class="caption">${r.sub}</span>${r.st==='ranked'||r.st==='below'?`<span class="mbar"><i style="width:${r.pct}%"></i></span>`:''}</span>${r.badge?`<span class="tier ranked">${r.badge}</span>`:'<span></span>'}
${open?`<span class="rkdet">${r.m.best?`<span><b>${esc(r.m.best.name)}</b> best estimated 1RM ${cv(r.m.best.e)} ${unit}</span>`:''}<span>${r.m.sets} working ${r.m.sets===1?'set':'sets'} · ${Math.round(cv(r.m.vol)).toLocaleString()} ${unit} volume</span>${r.ratio?`<span>${r.ratio.toFixed(2)}× bodyweight${r.th?` · tiers at ${r.th.map(x=>x+'×').join(' / ')}`:''}</span>`:''}${!r.th?'<span>No strength standard exists for this group yet.</span>':''}</span>`:''}</button>`}).join('')}</div>
<button class="link" data-a="go" data-v="ranking" style="align-self:flex-start">How rankings work ›</button>`}
function profileScreen(){const P=S.profile;const unit=S.prefs.unit;const cv=kg=>Math.round(unit==='kg'?kg:kg/.45359237);
const vol=S.history.reduce((a,h)=>a+h.blocks.reduce((x,b)=>x+b.sets.reduce((y,s)=>y+(s.status==='completed'&&!s.check?toKg(s.w||0,s.u)*(s.r||0):0),0),0),0);
const sets=S.history.reduce((a,h)=>a+h.blocks.reduce((x,b)=>x+b.sets.filter(s=>s.status==='completed').length,0),0);
const fmtK=n=>n>=10000?(n/1000).toFixed(1).replace(/\.0$/,'')+'k':n.toLocaleString();
const ms=muscleStats();const ico=p=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
const rows=GROUPS.map(([k,l,,th])=>{const m=ms[k];let tier=null,idx=-1,ratio=0;if(th&&P.bw&&m.best){ratio=m.best.e/toKg(P.bw,unit)/(P.cat==='female'?.62:1);th.forEach((t,j)=>{if(ratio>=t)idx=j});tier=idx<0?'Below beginner':TIERS[idx]}return{k,l,m,th,tier,idx,ratio}});
const trained=rows.filter(r=>r.m.sets),untrained=rows.filter(r=>!r.m.sets);
const tile=r=>`<div class="mtile"><div class="spread"><span class="mt-n">${r.l}</span>${r.tier?`<span class="tier ${r.idx>=0?'ranked':''}">${r.tier}</span>`:''}</div>
<div class="mt-big num">${r.m.best?`${cv(r.m.best.e)}<small> ${unit} 1RM</small>`:`${r.m.sets}<small> sets</small>`}</div>
${r.th&&P.bw?`<div class="mbar"><i style="width:${Math.max(6,((r.idx+1)/TIERS.length)*100)}%"></i></div>`:''}
<div class="caption">${r.m.sets} ${r.m.sets===1?'set':'sets'} · ${fmtK(cv(r.m.vol))} ${unit}${r.ratio?` · ${r.ratio.toFixed(2)}× BW`:''}</div></div>`;
const list=[...(P.hist==='all'&&S.workout?[{...S.workout,live:true}]:[]),...S.history];
return `<div class="scroll pf2"><div class="content"><div class="header"><div class="rowc" style="gap:12px"><span class="pavatar">${esc((S.ob.name||'You')[0].toUpperCase())}</span><div><h1 class="title" style="font-size:28px;line-height:32px">Profile</h1><div class="caption">${S.history.length?`Last workout ${when(S.history[0].startedAt)}`:'No workouts yet'}</div></div></div><button class="round" data-a="go" data-v="activity" aria-label="Activity log">${ico('<path d="M3 12h4l3-8 4 16 3-8h4"/>')}</button></div>
<div class="pstats"><div><b class="num">${S.history.length}</b><span>Workouts</span></div><div><b class="num">${sets}</b><span>Sets</span></div><div><b class="num">${fmtK(cv(vol))}</b><span>${unit} volume</span></div></div>
${S.workout?`<div class="plive"><span class="dot"></span><div style="flex:1"><div class="body" style="font-weight:600">Workout in progress</div><div class="caption">${savedCount(S.workout)} saved sets</div></div><button class="link" data-a="finishAsk">Finish</button><button class="pill lime" data-a="go" data-v="workout">Continue</button></div>`:''}
<div class="seg">${['performance','history'].map(t=>`<button class="${P.tab===t?'on':''}" data-a="ptab" data-v="${t}">${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div>
${P.tab==='performance'?`${rankArea(rows,P,unit,cv,ico)}`:
`<div class="seg sm">${[['all','All'],['done','Completed']].map(([k,l])=>`<button class="${P.hist===k?'on':''}" data-a="phist" data-v="${k}">${l}</button>`).join('')}</div>
${!list.length?`<div class="rempty"><div style="flex:1"><div class="body" style="font-weight:600">No workouts yet</div><div class="caption">Finished workouts appear here.</div></div><button class="pill lime" data-a="tab" data-v="workout">Start</button></div>`:
list.map(h=>{const open=U.hopen===h.id;const n=h.blocks.reduce((a,b)=>a+b.sets.filter(s=>s.status==='completed').length,0);const v=h.blocks.reduce((x,b)=>x+b.sets.reduce((y,s)=>y+(s.status==='completed'?toKg(s.w||0,s.u)*(s.r||0):0),0),0);const d=new Date(h.startedAt);
return `<button class="hcard ${open?'open':''}" data-a="hopen" data-v="${h.id}"><div class="rowc" style="gap:14px;width:100%"><span class="hdate"><b class="num">${d.getDate()}</b>${d.toLocaleString('en',{month:'short'})}</span><span style="flex:1;text-align:left"><span class="body" style="font-weight:600;display:block">${esc(h.name)}${h.live?' <span class="pill lime" style="margin-left:6px;padding:2px 8px;font-size:11px">Live</span>':''}</span><span class="caption">${h.blocks.length} exercises · ${n} sets · ${fmtK(cv(v))} ${unit}</span></span><span class="hchev">${open?'−':'+'}</span></div>
${open?`<div class="hbody">${h.blocks.map(b=>`<div class="spread"><span class="body">${esc(b.name)}</span><span class="caption num">${b.sets.filter(s=>s.status==='completed').map(s=>`${dispW(s.w,s.u)}×${s.r}${s.check?'?':''}`).join(' · ')||'—'}</span></div>`).join('')}</div>`:''}</button>`}).join('')}`}
</div></div>`}
function activityScreen(){const a=S.activity.slice(0,30);return `<div class="scroll"><div class="content"><button class="back" data-a="go" data-v="profile">‹&nbsp; Profile</button><h1 class="title">Activity</h1><p class="muted" style="margin-top:-12px">Your recent activity, saved on this device.</p>
<div>${a.length?a.map(e=>`<div style="padding:14px 0;border-bottom:1px solid var(--line)"><div class="body">${esc(e.label)}</div><div class="caption">${when(e.t)} · ${esc(e.src)}${S.prefs.cloud?(e.synced?' · backed up':' · on device'):''}</div></div>`).join(''):'<p class="muted">No activity yet.</p>'}</div>
<p class="caption">Showing the latest ${a.length} actions. Undo keeps the original action in your history.</p></div></div>`}
function rankingScreen(){return `<div class="scroll"><div class="content"><button class="back" data-a="go" data-v="profile">‹&nbsp; Profile</button><h1 class="title">How rankings work</h1>
<p class="body" style="margin:0">Ranks compare a representative lift with published Strength Level bodyweight-ratio standards for male or female lifters. They are estimates against that reference community, not live global positions, general-population percentiles or medical assessments.</p>
<p class="muted">Strength Level publishes community-derived standards, not peer-reviewed population norms. Age is not adjusted. A representative lift is a proxy, not a measurement of an entire muscle group.</p>
<h2 class="heading">Your score</h2><p class="muted">We use your best eligible set from completed workouts in the last 90 days. Working and failure sets of 1–10 reps count. Warm-ups, planned sets, sets needing review, bodyweight-only and unsupported exercises do not establish ranks.</p>
<p class="muted">One rep uses the logged weight. For 2–10 reps, estimated one-rep max uses the Epley formula: weight × (1 + reps ÷ 30). It is divided by your current saved bodyweight.</p>
<h2 class="heading">Reference tiers</h2><div class="chips">${TIERS.map(t=>`<span class="tier ranked">${t}</span>`).join('')}</div></div></div>`}
/* ---------- settings ---------- */
function settingsScreen(){const p=S.prefs;const pend=pendingCount();
return `<div class="scroll"><div class="content"><h1 class="title">Settings</h1>
${appearanceCard()}<div class="gap8"><div class="caption" style="font-weight:600">Workout</div><div class="card" style="padding:18px;gap:12px"><div class="body" style="font-weight:600">Weight unit</div><div class="seg inset">${['kg','lb'].map(u=>`<button class="${p.unit===u?'on':''}" data-a="unit" data-v="${u}">${u}</button>`).join('')}</div></div></div>
<div class="gap8"><div class="caption" style="font-weight:600">Voice</div><div class="card" style="padding:18px;gap:12px"><button class="btn sec" data-a="modal" data-v="voice">Voice &amp; wake phrase</button><div class="caption">Start listening, then say “${esc(p.wake)}” before each message.</div><div class="divider" style="height:1px;background:var(--line)"></div><div class="caption">Keep Spotr open while listening in the browser. Locked-screen listening and Live Activities require the native iPhone app.</div><div class="caption">The microphone stays off until you start listening.</div></div></div>
<div class="gap8"><div class="caption" style="font-weight:600">Backup</div><div class="card" style="padding:18px;gap:12px"><div class="spread"><div><div class="body" style="font-weight:600">Cloud backup</div><div class="caption">${p.cloud?`Signed in as ${esc(p.email)}`:'Optional. Workouts stay on this device unless you turn this on.'}</div></div>${sw(p.cloud,'cloud')}</div>
${p.cloud?`<div class="inset" style="border-radius:16px;padding:12px 14px" ><div class="kv"><span>Status</span><span class="${!pend&&S.online?'ok':''}">${!S.online?'Offline':pend?'Backing up…':'Up to date'}</span></div><div class="kv"><span>Waiting to back up</span><span class="num">${pend}</span></div><div class="kv"><span>Last backup</span><span>${S.lastSync?ago(S.lastSync):'Never'}</span></div></div><button class="btn sec small" data-a="syncNow">Back up now</button><button class="link" data-a="signOut">Sign out (keeps data on this device)</button>`:''}</div></div>
<div class="gap8"><div class="caption" style="font-weight:600">Feedback</div><div class="card" style="padding:18px;gap:14px"><div class="spread body"><span>Sounds</span>${sw(p.sounds,'pref','data-k="sounds"')}</div><div class="spread body"><span>Haptics</span>${sw(p.haptics,'pref','data-k="haptics"')}</div></div></div>
<div class="gap8"><div class="caption" style="font-weight:600">App data</div><div class="card" style="padding:18px;gap:12px"><button class="btn sec" data-a="rerun">Run setup again</button><button class="btn sec" data-a="clearAsk" style="color:#FF8A80">Delete data on this device</button></div></div>
<p class="caption" style="text-align:center">spotr · mockup v1</p></div></div>`}
