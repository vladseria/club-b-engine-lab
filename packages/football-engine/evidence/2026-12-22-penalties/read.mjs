// Penalties: the tables of a results file.   node read.mjs results/<label>.jsonl [more.jsonl ...]
import {readFileSync} from 'node:fs';
const pct=(n,d)=>d?`${Math.round(100*n/d)}%`:'-';
export const count=rs=>{const c=k=>rs.filter(r=>r.out===k).length;return {n:rs.length,goal:c('goal'),save:c('save'),off:c('off'),other:c('block')+c('none'),rebound:rs.filter(r=>r.rebound).length};};
export function table(rows,grid){
 const line=(name,rs)=>{if(!rs.length)return;const c=count(rs);console.log(`${name.padEnd(26)} n ${String(c.n).padStart(4)}  goal ${c.goal} (${pct(c.goal,c.n)})  saved ${c.save} (${pct(c.save,c.n)})  off ${c.off} (${pct(c.off,c.n)})${c.other?`  other ${c.other}`:''}  rebound goals ${c.rebound}`);};
 line('all',rows);
 if(grid)for(const g of new Set(rows.map(r=>r.id.split(':')[1])))line(g,rows.filter(r=>r.id.split(':')[1]===g));
 else{
  const skill=r=>(r.taker[0]+r.taker[1])/2;
  for(const [n,a,b] of [['taker f+sp/2 under 7',0,7],['taker 7 to 8.4',7,8.5],['taker 8.5 up',8.5,99]])line(n,rows.filter(r=>skill(r)>=a&&skill(r)<b));
  for(const [n,a,b] of [['keeper 6-7',0,8],['keeper 8',8,9],['keeper 9',9,10],['keeper 10',10,99]])line(n,rows.filter(r=>r.keeper[0]>=a&&r.keeper[0]<b));
 }
 const plan=rows.filter(r=>r.plan);
 if(plan.length){const way=r=>r.plan.keeper==='stay'?'keeper stays':Math.sign(r.plan.dive)===Math.sign(r.aimY)&&Math.abs(r.aimY)>.8?'keeper right way':'keeper wrong way';for(const w of ['keeper right way','keeper wrong way','keeper stays'])line(w,plan.filter(r=>way(r)===w));}
 const q=(xs,p)=>xs.slice().sort((a,b)=>a-b)[Math.floor(p*(xs.length-1))],ok=rows.filter(r=>r.out!=='none');
 const ay=ok.map(r=>Math.abs(r.aimY));console.log(`aim |y| p10/50/90 ${[.1,.5,.9].map(p=>q(ay,p)).join('/')}  left ${ok.filter(r=>r.aimY<-.8).length} centre ${ok.filter(r=>Math.abs(r.aimY)<=.8).length} right ${ok.filter(r=>r.aimY>.8).length}  height z p10/50/90 ${[.1,.5,.9].map(p=>q(ok.map(r=>r.z),p)).join('/')}  speed ${q(ok.map(r=>r.v),.5)}  keeper |y| at kick / +.25 / +.6 median ${['gk0','gk25','gk60'].map(k=>q(ok.map(r=>Math.abs(r[k])),.5)).join(' / ')}  hurry max ${Math.max(...ok.map(r=>r.hurry))}  held ${ok.filter(r=>r.held).length}  ms/kick ${q(ok.map(r=>r.ms),.5)}`);
}
if(process.argv[1]?.endsWith('2026-12-22-penalties/read.mjs')){const rows=process.argv.slice(2).flatMap(f=>readFileSync(f,'utf8').trim().split('\n').map(l=>JSON.parse(l)));for(const rev of new Set(rows.map(r=>r.rev))){const rs=rows.filter(r=>r.rev===rev);console.log(`\n${rev}`);table(rs,rs[0].id.startsWith('G'));}}
