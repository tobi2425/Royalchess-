'use strict';
/* ===== Schachkern ===== */
const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const dN=[[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]],dB=[[-1,-1],[-1,1],[1,-1],[1,1]],dR=[[-1,0],[1,0],[0,-1],[0,1]],dK=[...dB,...dR];
const isW=p=>p<'a';
function fen(f){const[p,t,c,e]=f.split(' '),b=[];for(const ch of p.replace(/\//g,''))if(/\d/.test(ch))for(let i=0;i<+ch;i++)b.push('');else b.push(ch);
  return{b,t,c:{K:+c.includes('K'),Q:+c.includes('Q'),k:+c.includes('k'),q:+c.includes('q')},ep:e&&e!='-'?(8-e[1])*8+'abcdefgh'.indexOf(e[0]):-1,hm:0}}
function att(b,sq,by){const r=sq>>3,c=sq&7,w=by=='w',at=(rr,cc)=>rr>=0&&rr<8&&cc>=0&&cc<8?b[rr*8+cc]:null,pr=w?r+1:r-1;
  if(at(pr,c-1)==(w?'P':'p')||at(pr,c+1)==(w?'P':'p'))return 1;
  for(const[a,d]of dN)if(at(r+a,c+d)==(w?'N':'n'))return 1;
  for(const[a,d]of dK)if(at(r+a,c+d)==(w?'K':'k'))return 1;
  for(const[ds,A]of[[dB,w?'B':'b'],[dR,w?'R':'r']])for(const[a,d]of ds){let rr=r+a,cc=c+d,x;
    for(;;){x=at(rr,cc);if(x==null)break;if(x){if(x==A||x==(w?'Q':'q'))return 1;break}rr+=a;cc+=d}}
  return 0}
function gen(s,col){const m=[],b=s.b,w=col=='w';
  for(let i=0;i<64;i++){const p=b[i];if(!p||isW(p)!=w)continue;const r=i>>3,c=i&7,k=p.toLowerCase(),add=(t,x)=>m.push({f:i,t,...x});
    if(k=='p'){const d=w?-1:1,pr=w?0:7,push=(t,x)=>(t>>3)==pr?[...'qrbn'].forEach(q=>add(t,{p:q,...x})):add(t,x);let t=i+d*8;
      if(!b[t]){push(t);if(r==(w?6:1)&&!b[t+d*8])add(t+d*8,{dp:1})}
      for(const dc of[-1,1]){if(c+dc<0||c+dc>7)continue;t=i+d*8+dc;if(b[t]&&isW(b[t])!=w)push(t);else if(!b[t]&&t==s.ep)add(t,{e:1})}}
    else{const S=k=='n'?dN:k=='b'?dB:k=='r'?dR:dK,sl=k=='b'||k=='r'||k=='q';
      for(const[a,d]of S){let rr=r+a,cc=c+d;while(rr>=0&&rr<8&&cc>=0&&cc<8){const t=rr*8+cc,x=b[t];if(!x)add(t);else{if(isW(x)!=w)add(t);break}if(!sl)break;rr+=a;cc+=d}}}
    if(k=='k'&&i==(w?60:4)&&!att(b,i,w?'b':'w')){const o=w?56:0,e=w?'b':'w',R=w?'R':'r';
      if(s.c[w?'K':'k']&&b[o+7]==R&&!b[o+5]&&!b[o+6]&&!att(b,o+5,e)&&!att(b,o+6,e))add(o+6,{cs:'K'});
      if(s.c[w?'Q':'q']&&b[o]==R&&!b[o+1]&&!b[o+2]&&!b[o+3]&&!att(b,o+3,e)&&!att(b,o+2,e))add(o+2,{cs:'Q'})}}
  return m}
function make(s,m){const b=[...s.b],p=b[m.f],w=isW(p),c={...s.c},cap=b[m.t];
  b[m.t]=m.p?(w?m.p.toUpperCase():m.p):p;b[m.f]='';if(m.e)b[m.t+(w?8:-8)]='';
  if(m.cs){const o=w?56:0;if(m.cs=='K'){b[o+5]=b[o+7];b[o+7]=''}else{b[o+3]=b[o];b[o]=''}}
  if(p=='K')c.K=c.Q=0;if(p=='k')c.k=c.q=0;
  for(const[q,f]of[[63,'K'],[56,'Q'],[7,'k'],[0,'q']])if(m.f==q||m.t==q)c[f]=0;
  return{b,t:w?'b':'w',c,ep:m.dp?(m.f+m.t)/2:-1,hm:p.toLowerCase()=='p'||cap?0:s.hm+1}}
const inChk=s=>!!att(s.b,s.b.indexOf(s.t=='w'?'K':'k'),s.t=='w'?'b':'w');
const legal=s=>gen(s,s.t).filter(m=>{const n=make(s,m);return!att(n.b,n.b.indexOf(s.t=='w'?'K':'k'),n.t)});
const key=s=>s.b.join('')+s.t+Object.values(s.c).join('')+s.ep;
const insuff=b=>{const p=b.filter(x=>x&&x.toLowerCase()!='k');return!p.length||(p.length==1&&/[bn]/i.test(p[0]))};
function chkS(s,m){const n=make(s,m);return inChk(n)?(legal(n).length?'+':'#'):''}
function san(s,m){if(m.cs)return(m.cs=='K'?'O-O':'O-O-O')+chkS(s,m);
  const P=s.b[m.f].toUpperCase(),cap=s.b[m.t]||m.e,sq=n=>'abcdefgh'[n&7]+(8-(n>>3));let x='';
  if(P!='P'){x=P;const o=legal(s).filter(q=>q.t==m.t&&q.f!=m.f&&s.b[q.f]==s.b[m.f]);
    if(o.length){const sf=o.some(q=>(q.f&7)==(m.f&7)),sr=o.some(q=>(q.f>>3)==(m.f>>3));x+=!sf?sq(m.f)[0]:!sr?sq(m.f)[1]:sq(m.f)}}
  else if(cap)x=sq(m.f)[0];
  return x+(cap?'x':'')+sq(m.t)+(m.p?'='+m.p.toUpperCase():'')+chkS(s,m)}

if(typeof module!=='undefined')module.exports={START,fen,legal,make,inChk,key,insuff};
