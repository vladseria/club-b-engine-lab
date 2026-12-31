// The match list: every `new` side against each of the thirteen (C01 to C13), and two of the thirteen (C01, C02) against the other twelve as the measure.
// 20 a pairing (or --per), home and away and the kick-off in turn; the same seeds for every version of the new side.
/** field 'new': those of the thirteen that have a new five play with it, when they are the opponent */
export function tasks(set,per=20,field='old'){const out=[],all=Array.from({length:13},(_,i)=>`C${String(i+1).padStart(2,'0')}`);
 const arms=set==='measure'?['C01','C02']:set.split('+');// (an arm like C03n is C03 with its new five: it plays the twelve others)
 for(const us of arms)all.filter(c=>c!==us.slice(0,3)).forEach((them,o)=>{for(let k=0;k<per;k++)out.push({us,them:field==='new'&&['C03','C09','C10'].includes(them)?them+'n':them,k,side:k%2,kickoff:(k>>1)%2,seed:(Math.imul(all.indexOf(them)*100+k+1,2654435761)^0x31dec26)>>>0});});
 return out;}
