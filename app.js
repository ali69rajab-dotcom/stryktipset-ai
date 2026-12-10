let coupon=null, rows=[];
const $=id=>document.getElementById(id);
function pct(x){const n=Number(String(x??'').replace(',','.'));return Number.isFinite(n)?n:0}
function fmt(v){return `${Math.round(v)}%`}
function render(){
 if(!coupon){$('matches').innerHTML='';return}
 $('drawno').textContent=coupon.drawNumber??'–';
 $('meta').textContent=`Spelstopp: ${coupon.regCloseTime?new Date(coupon.regCloseTime).toLocaleString('sv-SE'):'saknas'} · Källa: ${coupon.source||'Svenska Spel'} · Hämtad: ${coupon.fetchedAt?new Date(coupon.fetchedAt).toLocaleString('sv-SE'):'–'}`;
 const ms=coupon.matches||[];
 $('matches').innerHTML=ms.map((m,i)=>`<div class="match"><div class="small">${i+1}</div><div class="teams">${esc(m.home)} <small>mot ${esc(m.away)} · ${esc(m.league||'')}</small></div><div><div class="label">Modell 1 / X / 2</div><div class="triple">${m.prob.map((v,j)=>`<span class="${m.source==='odds'?'hot':''}">${'1X2'[j]} ${fmt(v)}</span>`).join('')}</div></div><div><div class="label">Folket 1 / X / 2</div><div class="triple">${m.streck.map((v,j)=>`<span>${'1X2'[j]} ${fmt(v)}</span>`).join('')}</div></div></div>`).join('');
 const q=ms.filter(m=>m.source==='odds').length;
 $('quality').textContent=`${q}/${ms.length} matcher`;
 $('build').disabled=ms.length!==13;
}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function refresh(){
 $('status').textContent='Hämtar senaste publicerade kupong…';$('status').className='status warn';
 try{const r=await fetch('data/latest.json?ts='+Date.now(),{cache:'no-store'});if(!r.ok)throw Error('Ingen publicerad kupong i data/latest.json. Kontrollera pipeline eller kör lokal hämtning.');coupon=await r.json();render();$('status').textContent='Data laddad. Kontrollera spelstopp och matcherna innan du genererar.';$('status').className='status ok'}
 catch(e){$('status').textContent=e.message;$('status').className='status bad'}
}
function rand(seed){let a=seed>>>0;return()=>{a+=0x6D2B79F5;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
function generate(){
 const ms=coupon.matches,lambda=Math.max(0,Math.min(40,pct($('lambda').value)))/100,rng=rand(Date.now()>>>0),seen=new Map(),N=250000;
 // Score = log(P(row)) + lambda * log(P(row)/Crowd(row)).
 // Generate from model distribution, then rank by expected value/coverage score.
 for(let k=0;k<N;k++){
  let row='',lp=0,lc=0;
  for(const m of ms){const u=rng()*100;let t=u<m.prob[0]?0:u<m.prob[0]+m.prob[1]?1:2;row+='1X2'[t];lp+=Math.log(Math.max(m.prob[t]/100,.00001));lc+=Math.log(Math.max(m.streck[t]/100,.00001))}
  const score=lp+lambda*(lp-lc);
  if(!seen.has(row)||score>seen.get(row).score)seen.set(row,{row,score,lp,lc});
 }
 rows=[...seen.values()].sort((a,b)=>b.score-a.score).slice(0,100);
 // If a very concentrated distribution generated fewer than 100 unique rows, fill using weighted sampling.
 while(rows.length<100){let row='',lp=0,lc=0;for(const m of ms){const u=rng()*100,t=u<m.prob[0]?0:u<m.prob[0]+m.prob[1]?1:2;row+='1X2'[t];lp+=Math.log(Math.max(m.prob[t]/100,.00001));lc+=Math.log(Math.max(m.streck[t]/100,.00001))}if(!rows.some(x=>x.row===row))rows.push({row,score:lp+lambda*(lp-lc),lp,lc})}
 rows.sort((a,b)=>b.score-a.score);
 $('sum').textContent=`100 unika rader · 100 kr · ${N.toLocaleString('sv-SE')} simulerade kandidater · värdevikt ${Math.round(lambda*100)} %. Detta är en modellrangordning, inte en garanti.`;
 $('rows').innerHTML=rows.map((x,i)=>`<div class="row"><span class="small">${String(i+1).padStart(3,'0')}</span><strong>${x.row.split('').join(' ')}</strong><span class="small">${(Math.exp(x.lp)*100).toExponential(1)}%</span></div>`).join('');
 $('approve').checked=false;$('csv').disabled=true;$('copy').disabled=true;$('result').style.display='block';
}
$('approve').addEventListener('change',()=>{$('csv').disabled=!$('approve').checked;$('copy').disabled=!$('approve').checked});
$('csv').addEventListener('click',()=>{if(!$('approve').checked)return;const csv=['Rad;'+coupon.matches.map((m,i)=>`Match ${i+1} ${m.home} - ${m.away}`).join(';'),...rows.map((r,i)=>[i+1,...r.row.split('')].join(';'))].join('\n');download('\ufeff'+csv,'stryktipset-100-rader.csv','text/csv;charset=utf-8')});
$('copy').addEventListener('click',async()=>{if(!$('approve').checked)return;await navigator.clipboard.writeText(rows.map(x=>x.row).join('\n'));$('status').textContent='100 rader kopierade.'});
function download(data,name,type){const a=document.createElement('a'),u=URL.createObjectURL(new Blob([data],{type}));a.href=u;a.download=name;a.click();URL.revokeObjectURL(u)}
$('refresh').onclick=refresh;$('build').onclick=generate;refresh();
