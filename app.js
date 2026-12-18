'use strict';
/* ===== Hilfen & Einstellungen ===== */
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const GL={k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'},GO={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙'};
const THEMES={midnight:'Midnight Black',forest:'Forest',purple:'Royal Purple',light:'Light'};
const BOARDS={green:['Smaragd','#eeeed2','#769656'],wood:['Holz','#f0d9b5','#b58863'],blue:['Eisblau','#dee3e6','#8ca2ad'],purple:['Amethyst','#e8ddf5','#8b6bb5'],dark:['Anthrazit','#4a504c','#262a28']};
const PSTY={solid:'Klassisch',outline:'Kontur',neon:'Neon'};
const store=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch{return d}};
let cfg=Object.assign({name:'Spieler',theme:'midnight',board:'green',pieces:'solid',hints:true},store('rc_cfg',{}));
let db=Object.assign({elo:1200,hist:[]},store('rc_db',{}));
const save=()=>{try{localStorage.setItem('rc_cfg',JSON.stringify(cfg));localStorage.setItem('rc_db',JSON.stringify(db))}catch{}};
function applyCfg(){const r=document.documentElement,b=BOARDS[cfg.board]||BOARDS.green;r.dataset.theme=cfg.theme;r.style.setProperty('--lt',b[1]);r.style.setProperty('--dk',b[2]);$('#board').dataset.p=cfg.pieces}

/* ===== Computergegner ===== */
const VAL={p:100,n:320,b:330,r:500,q:900,k:0};
function ev(s){let v=0;for(let i=0;i<64;i++){const p=s.b[i];if(!p)continue;const k=p.toLowerCase(),r=i>>3,c=i&7,cen=4-Math.max(Math.abs(r-3.5),Math.abs(c-3.5));
  let x=VAL[k]+(k=='n'||k=='b'||k=='p'?cen*6:0);if(k=='p')x+=(isW(p)?6-r:r-1)*4;v+=isW(p)?x:-x}return v}
function search(s,d,al,be){if(!d)return ev(s)*(s.t=='w'?1:-1);const ms=legal(s);if(!ms.length)return inChk(s)?-1e5-d:0;
  ms.sort((x,y)=>(s.b[y.t]?1:0)-(s.b[x.t]?1:0));let best=-1e9;
  for(const m of ms){const v=-search(make(s,m),d-1,-be,-al);if(v>best)best=v;if(best>al)al=best;if(al>=be)break}return best}
function pick(s,lv){let best=null,bv=-1e9;for(const m of legal(s)){let v=-search(make(s,m),lv-1,-1e9,1e9);v+=lv==1?Math.random()*160-80:Math.random()*10;if(v>bv){bv=v;best=m}}return best}

/* ===== Spielzustand ===== */
let GG=null,PZ=null,G=null,drag=null,timer=null;
const gl=p=>(cfg.pieces=='outline'&&isW(p)?GO[p]:GL[p.toLowerCase()])+'\uFE0E';
const OPP=['SchachFuchs','Lena_K','TurmTitan','Bauernsturm','Damengambit','Nordlicht','Springer42','K. Weber'];
const SU={type:'cpu',time:0,level:2,color:'w'};
const TM=[[0,'Unbegrenzt'],[60,'Bullet · 1 Min'],[180,'Blitz · 3 Min'],[300,'Blitz · 5 Min'],[600,'Rapid · 10 Min']];
function mount(id){$('#'+id).appendChild($('#board'));applyCfg()}
function startGame(c,route){const col=c.color=='r'?(Math.random()<.5?'w':'b'):c.color,loc=c.type=='local',s=fen(START);
  G=GG={c,route,s,hist:[],keys:[key(s)],human:loc?'w':col,flip:!loc&&col=='b',over:0,sel:null,tg:[],last:null,t:{w:c.time,b:c.time},mode:'game',lvl:c.level};
  if(c.type=='online'){G.opp=OPP[Math.random()*OPP.length|0];G.elo=db.elo+(Math.random()*160-80|0)}if(c.type=='net'){G.opp=c.opp;G.elo=c.elo}
  $('#setup').hidden=1;$('#gwrap').hidden=0;mount('slot-g');render();maybeCpu()}
function canMove(i){const p=G&&G.s.b[i];return!!p&&!G.over&&(isW(p)?'w':'b')==G.s.t&&(G.c.type=='local'||G.s.t==G.human)}
function select(i){G.sel=i;G.tg=i==null?[]:legal(G.s).filter(m=>m.f==i);render()}
function render(){if(!G)return;const B=$('#board'),ck=inChk(G.s)?G.s.b.indexOf(G.s.t=='w'?'K':'k'):-1;let h='';
  for(let k=0;k<64;k++){const i=G.flip?63-k:k,r=i>>3,c=i&7,p=G.s.b[i],cl=['sq',(r+c)&1?'dk':'lt'];
    if(G.last&&(G.last.f==i||G.last.t==i))cl.push('lm');if(G.sel==i)cl.push('sel');if(i==ck)cl.push('chk');
    const tg=cfg.hints&&G.tg.find(m=>m.t==i);if(tg)cl.push(p||tg.e?'cap':'hint');
    h+=`<div class="${cl.join(' ')}" data-i="${i}">${p?`<span class="pc ${isW(p)?'w':'b'}">${gl(p)}</span>`:''}${c==(G.flip?7:0)?`<i class="rk">${8-r}</i>`:''}${r==(G.flip?0:7)?`<i class="fl">${'abcdefgh'[c]}</i>`:''}</div>`}
  B.innerHTML=h;if(G.mode=='game')ui()}
const fmt=(g,s)=>g.c.time?Math.floor(Math.max(s,0)/60)+':'+String(Math.floor(Math.max(s,0)%60)).padStart(2,'0'):'∞';
function clk(){const g=GG,b=g.flip?'b':'w',t=g.flip?'w':'b';$('#pbc').textContent=fmt(g,g.t[b]);$('#ptc').textContent=fmt(g,g.t[t])}
function ui(){const g=G,b=g.flip?'b':'w',t=g.flip?'w':'b',
  nm=c=>g.c.type=='local'?(c=='w'?'Weiß':'Schwarz'):c==g.human?cfg.name:g.c.type=='online'||g.c.type=='net'?`${g.opp} (${g.elo})`:`Computer · Stufe ${g.lvl}`;
  $('#pbn').textContent=nm(b);$('#ptn').textContent=nm(t);clk();
  $('#pb').classList.toggle('act',!g.over&&g.s.t==b);$('#pt').classList.toggle('act',!g.over&&g.s.t==t);
  $('#turn').textContent=g.over||(g.s.t=='w'?'Weiß':'Schwarz')+' ist am Zug'+(inChk(g.s)?' – Schach!':'');
  $('#moves').innerHTML=g.hist.map((h,i)=>(i%2?'':`<span class="n">${i/2+1}.</span>`)+`<span>${h.san}</span>`).join('');$('#moves').scrollTop=1e5;
  $('#undo').disabled=g.c.type=='online'||g.c.type=='net'||!!g.over||!g.hist.length;$('#resign').disabled=!!g.over}
function play(m){const s=G.s;G.hist.push({s,m,san:san(s,m)});G.s=make(s,m);G.last=m;G.sel=null;G.tg=[];if(G.mode=='game')after();render();if(G.mode=='game')maybeCpu()}
function after(){const s=G.s,k=key(s);G.keys.push(k);
  if(!legal(s).length)return inChk(s)?end('Schachmatt',s.t=='w'?'b':'w'):end('Patt – Remis',0);
  if(s.hm>=100)return end('Remis (50-Züge-Regel)',0);
  if(G.keys.filter(x=>x==k).length>=3)return end('Remis (Stellungswiederholung)',0);
  if(insuff(s.b))end('Remis (zu wenig Material)',0)}
function end(txt,w){if(G.over)return;G.over=txt+(w?' – '+(w=='w'?'Weiß':'Schwarz')+' gewinnt':'');
  const t=G.c.type,res=t=='local'?'local':!w?'draw':w==G.human?'win':'loss';
  if(t!='net'&&!ACC){if(res=='win')db.elo+=8;if(res=='loss')db.elo=Math.max(100,db.elo-8)}
  db.hist.unshift({d:Date.now(),o:t=='local'?'Lokal (2 Spieler)':t=='online'||t=='net'?G.opp:'Computer · Stufe '+G.lvl,res,n:Math.ceil(G.hist.length/2)});
  db.hist=db.hist.slice(0,50);save();fill();ui()}
function maybeCpu(){const g=G;if(g.c.type=='local'||g.c.type=='net'||g.over||g.s.t==g.human)return;
  setTimeout(()=>{if(G!==g||g.over||g.s.t==g.human)return;const m=pick(g.s,g.lvl);if(m)play(m)},400)}
function undo(){const g=G;if(!g.hist.length||g.over||g.c.type=='online'||g.c.type=='net')return;
  let e=g.hist.pop();g.keys.pop();
  if(g.c.type=='cpu'&&e.s.t!=g.human&&g.hist.length){e=g.hist.pop();g.keys.pop()}
  g.s=e.s;g.last=g.hist.length?g.hist[g.hist.length-1].m:null;g.sel=null;g.tg=[];render();maybeCpu()}
function tryMove(f,t){const ms=legal(G.s).filter(m=>m.f==f&&m.t==t);
  if(!ms.length){select(canMove(t)?t:null);return}
  if(ms[0].p)return promo(ms);doMove(ms[0])}
function doMove(m){play(m);if(G.mode=='puz')pzCheck();if(G.c.type=='net')netSend({t:'move',m})}
function promo(ms){const w=G.s.t=='w';$('#promo .box').innerHTML=ms.map(m=>`<button data-p="${m.p}">${gl(w?m.p.toUpperCase():m.p)}</button>`).join('');
  $('#promo').hidden=0;$('#promo').onclick=e=>{const b=e.target.closest('button');if(!b)return;$('#promo').hidden=1;doMove(ms.find(m=>m.p==b.dataset.p))}}

/* ===== Eingabe: Antippen & Drag&Drop ===== */
$('#board').addEventListener('pointerdown',e=>{const q=e.target.closest('.sq');if(!q||!G||G.over)return;const i=+q.dataset.i;
  if(G.sel!=null&&G.tg.some(m=>m.t==i))return tryMove(G.sel,i);
  if(canMove(i)){select(i);drag={i,x:e.clientX,y:e.clientY,g:null}}else if(G.sel!=null)select(null)});
addEventListener('pointermove',e=>{if(!drag)return;
  if(!drag.g&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>6){const el=$(`.sq[data-i="${drag.i}"] .pc`);if(!el)return;
    const g=el.cloneNode(true),z=el.parentNode.offsetWidth;g.className='ghost '+(el.classList.contains('w')?'w':'b');g.style.cssText=`width:${z}px;height:${z}px;font-size:${z*.85}px`;
    document.body.appendChild(g);drag.g=g;el.style.opacity=.25}
  if(drag.g){const z=drag.g.offsetWidth;drag.g.style.left=e.clientX-z/2+'px';drag.g.style.top=e.clientY-z/2+'px'}});
const drop=e=>{if(!drag)return;const d=drag;drag=null;if(!d.g)return;d.g.remove();
  const el=e.type=='pointerup'&&document.elementFromPoint(e.clientX,e.clientY)?.closest('.sq');
  if(el&&+el.dataset.i!=d.i)tryMove(d.i,+el.dataset.i);else render()};
addEventListener('pointerup',drop);addEventListener('pointercancel',drop);

/* ===== Spiel-Buttons ===== */
$('#undo').onclick=undo;
$('#flip').onclick=()=>{GG.flip=!GG.flip;render()};
$('#restart').onclick=()=>GG.c.type=='net'?setupFor(GG.route):startGame(GG.c,GG.route);
$('#again').onclick=()=>setupFor(GG.route);
$('#resign').onclick=()=>{if(GG.over)return;if(GG.c.type=='net')netSend({t:'resign'});end('Aufgabe',GG.c.type=='local'?(GG.s.t=='w'?'b':'w'):(GG.human=='w'?'b':'w'))};
setInterval(()=>{const g=GG;if(!g||g.over||!g.c.time||G!==g||!$('#v-game').classList.contains('on')||$('#gwrap').hidden)return;
  g.t[g.s.t]-=.25;if(g.t[g.s.t]<=0){g.t[g.s.t]=0;if(g.c.type!='net')end('Zeit abgelaufen',g.s.t=='w'?'b':'w')}clk()},250);

/* ===== Spiel-Setup ===== */
const GT={play:['Spielen','Wähle Gegner, Bedenkzeit und Stärke.'],online:['Online spielen','Spiele live gegen Gegner aus der ganzen Welt – per Matchmaking oder mit Raumcode gegen Freunde.'],friends:['Mit Freunden spielen','Zwei Spieler an einem Gerät – ihr zieht abwechselnd.'],computer:['Gegen Computer spielen','Wähle Stärke, Farbe und Bedenkzeit.']};
const typeOf=r=>r=='play'?SU.type:r=='friends'?'local':r=='online'?'net':'cpu';
function setupFor(r){$('#setup').hidden=0;$('#gwrap').hidden=1;$('#gt').textContent=GT[r][0];$('#gdesc').textContent=GT[r][1];$('#setup').dataset.r=r;opts()}
function opts(){const r=$('#setup').dataset.r,t=typeOf(r),
  grp=(k,l,a)=>`<h4>${l}</h4><div class="seg">${a.map(x=>`<button class="${SU[k]==x[0]?'on':''}" data-k="${k}" data-v="${x[0]}">${x[1]}</button>`).join('')}</div>`;
  $('#opts').innerHTML=(r=='play'?grp('type','Gegner',[['cpu','Computer'],['local','Freund (lokal)'],['net','Online (weltweit)']]):'')+grp('time','Bedenkzeit',TM)+
    (t!='local'&&t!='net'?grp('level','Stärke',[[1,'Leicht'],[2,'Mittel'],[3,'Stark']])+grp('color','Deine Farbe',[['w','Weiß'],['b','Schwarz'],['r','Zufall']]):'')+(t=='net'?acct()+`<h4>Raumcode (optional – für Partien mit Freunden)</h4><input id="code" maxlength="12" placeholder="z. B. FREUNDE1" value="${SU.code||''}">`:'')}
$('#opts').onclick=e=>{const b=e.target.closest('button');if(!b)return;
  if(b.id=='login'||b.id=='reg'){const n=$('#an').value,p=$('#ap').value;ensureWS(()=>netSend({t:'auth',name:n,pw:p,reg:b.id=='reg'}));return}
  if(b.id=='logout'){try{localStorage.removeItem('rc_tok')}catch{}ACC=null;netSend({t:'logout'});opts();return}
  const v=b.dataset.v;SU[b.dataset.k]=isNaN(v)?v:+v;opts()};
$('#opts').oninput=e=>{if(e.target.id=='code')SU.code=e.target.value.trim()};
$('#start').onclick=()=>{const r=$('#setup').dataset.r,t=typeOf(r),c={...SU,type:t};t=='net'?startNet(c,r):startGame(c,r)};

/* ===== Online-Modus (WebSocket, Konto, Wertung) ===== */
let ws=null,searching=0,netR='online',ACC=null;
const netSend=o=>{if(ws&&ws.readyState==1)ws.send(JSON.stringify(o))};
const asGG=f=>{const g=G;G=GG;f();if(g!==GG){G=g;render()}};
const tok=()=>{try{return localStorage.getItem('rc_tok')}catch{return null}};
const acct=()=>ACC?`<h4>Konto</h4><p>Angemeldet als <b>${ACC.name}</b> · Wertung <b>${db.elo}</b> <button class="btn" id="logout">Abmelden</button></p>`:`<h4>Konto (für Wertung und Anti-Cheat)</h4><input id="an" maxlength="16" placeholder="Benutzername"> <input id="ap" type="password" placeholder="Passwort (min. 6 Zeichen)"><div class="row"><button class="btn pri" id="login">Anmelden</button><button class="btn" id="reg">Registrieren</button></div>`;
function netUI(on){searching=on;$('#start').textContent=on?'Suche abbrechen':'Partie starten';$('#gdesc').textContent=on?'Suche nach einem Gegner …':GT.online[1]}
function ensureWS(cb){
  if(location.protocol=='file:'){$('#gdesc').textContent='Der Online-Modus braucht den RoyalChess-Server: im Projektordner „npm install“ und „node server.js“ ausführen, dann http://localhost:3000 öffnen.';return}
  if(ws&&ws.readyState==1)return cb();if(ws&&ws.readyState==0)return ws.addEventListener('open',cb);
  ws=new WebSocket((location.protocol=='https:'?'wss://':'ws://')+location.host);ws.onopen=cb;ws.onmessage=onNet;ws.onclose=onClose}
function onNet(e){let m;try{m=JSON.parse(e.data)}catch{return}
  if(m.t=='authok'){ACC={name:m.name};db.elo=m.elo;try{localStorage.setItem('rc_tok',m.tok)}catch{}save();fill();opts();$('#gdesc').textContent=GT.online[1]}
  else if(m.t=='err'){netUI(0);$('#gdesc').textContent=m.m;if(m.bad){ACC=null;opts()}}
  else if(m.t=='start'){netUI(0);startGame({type:'net',time:m.time||0,color:m.color,opp:m.opp,elo:m.elo,level:0},netR)}
  else if(m.t=='move'&&GG&&GG.c.type=='net'&&!GG.over&&m.m){const x=legal(GG.s).find(q=>q.f==m.m.f&&q.t==m.m.t&&q.p==m.m.p);if(x)asGG(()=>play(x))}
  else if(m.t=='end'){db.elo=m.elo;save();fill();
    if(GG&&GG.c.type=='net')asGG(()=>{if(!G.over)end(m.txt,m.w);if(!G.over.includes('Wertung'))G.over+=` · Wertung ${m.delta>=0?'+':''}${m.delta} (${m.elo})`;ui()})}}
function onClose(){ws=null;if(searching){netUI(0);$('#gdesc').textContent='Verbindung zum Server fehlgeschlagen.'}
  else if(GG&&GG.c.type=='net'&&!GG.over)asGG(()=>{G.over='Verbindung getrennt';ui()})}
function startNet(c,r){
  if(searching){netSend({t:'cancel'});netUI(0);return}
  if(!ACC){$('#gdesc').textContent='Bitte zuerst anmelden oder registrieren.';return}
  netR=r;ensureWS(()=>{netSend({t:'find',time:c.time,code:SU.code||''});netUI(1)})}
function lb(){if(location.protocol=='file:')return;fetch('/top').then(r=>r.json()).then(a=>{$('#lb').innerHTML=a.length?a.map((u,i)=>`<div class="rg"><span>${i+1}. ${u.name}<small class="mu"> · ${u.games} Partien</small></span><b>${u.elo}</b></div>`).join(''):'Noch keine Spieler.'}).catch(()=>{})}

/* ===== Taktiktraining (Matt in 1) ===== */
const PUZ=[{f:'6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',h:'Die Grundreihe ist schwach – ein Turmzug genügt.'},
  {f:'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1',h:'Der Läufer deckt f7 – die Dame schlägt zu.'},
  {f:'k7/8/1K6/8/8/8/8/7R w - - 0 1',h:'Dein König nimmt a7 und b7 – der Turm gibt Matt auf der 8. Reihe.'}];
function startPuzzle(i){const s=fen(PUZ[i].f);G=PZ={mode:'puz',pi:i,c:{type:'local'},s,hist:[],keys:[],human:s.t,flip:s.t=='b',over:0,sel:null,tg:[],last:null,t:{}};
  $('#tt').textContent=`Rätsel ${i+1} von ${PUZ.length} – Matt in 1`;$('#tmsg').textContent=(s.t=='w'?'Weiß':'Schwarz')+' ist am Zug. Finde das Matt!';mount('slot-t');render()}
function pzCheck(){const g=G,mate=!legal(g.s).length&&inChk(g.s);g.over=1;
  if(mate)$('#tmsg').textContent='✔ Richtig! Das ist Schachmatt.';
  else{$('#tmsg').textContent='✘ Das ist kein Matt – versuche es nochmal.';setTimeout(()=>{g.s=g.hist.pop().s;g.last=null;g.over=0;if(G===g)render()},1000)}}
$('#tnext').onclick=()=>startPuzzle((PZ.pi+1)%PUZ.length);
$('#thint').onclick=()=>{$('#tmsg').textContent='Tipp: '+PUZ[PZ.pi].h};

/* ===== Lernen ===== */
const LS=[['Die Grundregeln','Der Turm zieht gerade, der Läufer diagonal, die Dame beides, der Springer im L (und darf überspringen), der König ein Feld. Bauern ziehen vorwärts und schlagen diagonal. Ziel: den gegnerischen König schachmatt setzen.'],
  ['Figurenwerte','Bauer 1, Springer 3, Läufer 3, Turm 5, Dame 9. Der König ist unbezahlbar. Tausche nur, wenn du dabei nicht verlierst.'],
  ['Eröffnungsprinzipien','Kontrolliere das Zentrum, entwickle Springer und Läufer, rochiere früh und ziehe nicht ohne Grund mehrmals dieselbe Figur.'],
  ['Spezialzüge','Rochade: König zwei Felder zur Seite, Turm springt darüber – nur wenn beide noch nicht gezogen haben und kein Feld bedroht ist. En passant: Ein Bauer darf einen Bauern, der soeben zwei Felder vorrückte, im Vorbeigehen schlagen. Umwandlung: Ein Bauer auf der letzten Reihe wird zu Dame, Turm, Läufer oder Springer.'],
  ['Einfache Mattbilder','Grundreihenmatt: Ein Turm oder eine Dame setzt matt, weil die eigenen Bauern dem König den Weg versperren. Schäfermatt: Dame und Läufer greifen f7 (bzw. f2) an. Übe sie im Taktiktraining!'],
  ['Endspiel-Grundlagen','Aktiviere deinen König, bringe Freibauern zur Umwandlung und nutze die Opposition. König und Dame gegen König ist immer gewonnen – aber Vorsicht vor Patt!']];
$('#lessons').innerHTML=LS.map(l=>`<details><summary>${l[0]}</summary><p>${l[1]}</p></details>`).join('');

/* ===== Startseite, Statistiken, Einstellungen ===== */
function fill(){const h=new Date().getHours(),L={win:'Sieg',loss:'Niederlage',draw:'Remis',local:'Lokal'};
  $('#greet').textContent=(h<11?'Guten Morgen':h<18?'Willkommen zurück':'Guten Abend')+', '+cfg.name+' 👋';
  const rows=n=>db.hist.length?db.hist.slice(0,n).map(x=>`<div class="rg"><span>${x.o}<small class="mu"> · ${x.n} Züge · ${new Date(x.d).toLocaleDateString('de-DE')}</small></span><b class="bd ${x.res}">${L[x.res]}</b></div>`).join(''):'<p class="mu">Noch keine Partien – starte jetzt deine erste!</p>';
  $('#recent').innerHTML=rows(5);$('#shist').innerHTML=rows(50);
  const c=r=>db.hist.filter(x=>x.res==r).length,w=c('win'),l=c('loss'),d=c('draw'),t=w+l+d;
  const st=[['Wertung',db.elo],['Partien',db.hist.length],['Siege',w],['Niederlagen',l],['Remis',d],['Siegquote',t?Math.round(w/t*100)+'%':'–']].map(x=>`<div class="stat"><b>${x[1]}</b><span class="mu">${x[0]}</span></div>`).join('');
  $('#hstats').innerHTML=st;$('#sstats').innerHTML=st}
$('#modes').innerHTML=[['⚡','Bullet','1 Minute',60],['🔥','Blitz','5 Minuten',300],['⏱','Rapid','10 Minuten',600],['♟','Klassisch','Ohne Zeitlimit',0]].map(m=>`<button class="card mode" data-t="${m[3]}"><span>${m[0]}</span><b>${m[1]}</b><small class="mu">${m[2]}</small></button>`).join('');
$('#modes').onclick=e=>{const b=e.target.closest('.mode');if(!b)return;SU.time=+b.dataset.t;location.hash='online';if($('#setup').dataset.r=='online')opts()};
function seg(id,o,k,lab){$(id).innerHTML=Object.entries(o).map(([v,x])=>`<button class="${cfg[k]==v?'on':''}" data-k="${v}">${lab(x)}</button>`).join('')}
function buildSettings(){seg('#themes',THEMES,'theme',v=>v);seg('#boards',BOARDS,'board',v=>`<i class="sw" style="background:linear-gradient(135deg,${v[1]} 50%,${v[2]} 50%)"></i>${v[0]}`);seg('#pieces',PSTY,'pieces',v=>v);$('#name').value=cfg.name;$('#hints').checked=cfg.hints}
for(const[i,k]of[['themes','theme'],['boards','board'],['pieces','pieces']])$('#'+i).onclick=e=>{const b=e.target.closest('button');if(!b)return;cfg[k]=b.dataset.k;save();applyCfg();buildSettings();render()};
$('#name').oninput=e=>{cfg.name=e.target.value.trim()||'Spieler';save();fill()};
$('#hints').onchange=e=>{cfg.hints=e.target.checked;save();render()};
$('#reset').onclick=()=>{if(confirm('Alle Statistiken wirklich zurücksetzen?')){db={elo:1200,hist:[]};save();fill()}};

/* ===== Navigation ===== */
const R=[['home','Startseite','⌂'],['play','Spielen','♞'],['online','Online spielen','◎'],['friends','Mit Freunden spielen','☻'],['computer','Computer','▣'],['tactics','Taktiktraining','✦'],['learn','Lernen','☰'],['stats','Statistiken','▤'],['settings','Einstellungen','⚙']];
$('#nav').innerHTML=R.map(r=>`<a href="#${r[0]}" data-r="${r[0]}"><span>${r[2]}</span>${r[1]}</a>`).join('');
function show(r){if(!R.some(x=>x[0]==r))r='home';
  $$('.view').forEach(v=>v.classList.remove('on'));$('#v-'+(GT[r]?'game':r)).classList.add('on');
  $$('#nav a').forEach(a=>a.classList.toggle('on',a.dataset.r==r));document.body.classList.remove('open');scrollTo(0,0);
  if(GT[r]){if(GG&&GG.route==r&&!$('#gwrap').hidden){G=GG;mount('slot-g');render()}else setupFor(r)}
  if(r=='stats')lb();if(r=='tactics'){if(!PZ)startPuzzle(0);G=PZ;mount('slot-t');render()}}
addEventListener('hashchange',()=>show(location.hash.slice(1)));
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)location.hash=b.dataset.go});
$('#menu').onclick=e=>{e.stopPropagation();document.body.classList.toggle('open')};
$('main').onclick=()=>document.body.classList.remove('open');

applyCfg();buildSettings();fill();show(location.hash.slice(1)||'home');
if(tok()&&location.protocol!='file:')ensureWS(()=>netSend({t:'resume',tok:tok()}));
if('serviceWorker' in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('/sw.js').catch(()=>{});
