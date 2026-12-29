// The net takes the ball (the owner, 23 Dec 2026: "the net moves and changes color is great"). Pure: where and how hard a goal's ball meets
// the net, and how the net and the ball stand at any instant after it. Read from the playhead like everything on the match
// screen, so a pause, a seek, every speed and every viewer get the same picture.
import {frameAt,type ReplayEvent,type ReplayFrame} from './replay';

const L=48,HALF=2.5,DEEP=1.5;
const clamp=(v:number,a:number,b:number)=>Math.max(a,Math.min(b,v)),smooth=(k:number)=>{const x=clamp(k,0,1);return x*x*(3-2*x);};

/** Where the ball met the net, in the goal's own frame: `d` metres past the goal line (0 the line, 1.5 the back), `y`
 * across it (-2.5..2.5); (nd, ny) the way the net is pushed; `end`: 0 the goal at x 48, 1 the goal at x 0. */
export interface NetHit {/** the ball is the net's from here (match ms): at his feet, from (dw, yw), until it is struck */ from:number;dw:number;yw:number;/** its height then (m); it comes down on the way in */ z:number;
 /** its flight in starts here, from (d0, y0) */ struck:number;d0:number;y0:number;
 /** when it crosses the line: the goal's own moment */ cross:number;/** when it meets the net */ at:number;yc:number;d:number;y:number;
 nd:number;ny:number;/** m/s */ speed:number;/** how far the net goes (m) */ push:number;end:0|1;side:0|1}

/** The goal's hit. A replay keeps a frame every 0.2 s, so the last one before a close goal is often the strike itself: carried on
 * from the two frames alone, the ball crept over the line up to 0.9 s after the goal was given (60 of the 426 recorded goals
 * were over 0.2 s late). So the ball crosses at the goal's own moment, and its speed is the stored shot's (origin, aim, time). */
export function netHit(frames:readonly ReplayFrame[],events:readonly ReplayEvent[],g:{t:number;side:0|1}):NetHit|null{
 // the last frame before it, never further back: a penalty's may be the ball still waiting on its spot, and nothing before its
 // kick may show that it goes in (the kick-off's first frame can come a moment before the goal's own time: not that one)
 const fr=frames as ReplayFrame[];let i=frameAt(fr,g.t);while(i>0&&(fr[i].t>=g.t||(fr[i].r&&fr[i].t>=g.t-60)))i--;
 const a=fr[i-1],b=fr[i];if(!b)return null;
 const depth=(x:number)=>g.side===0?x/100-L:-x/100;
 const dt=a&&!a.r&&!b.r&&!b.c?(b.t-a.t)/1000:0,vd=dt>0?(depth(b.b[0])-depth(a.b[0]))/dt:0,vy=dt>0?(b.b[1]-a.b[1])/100/dt:0;
 // the shot that went in, untouched on its way
 let shot:ReplayEvent|null=null;
 for(let k=events.length-1;k>=0;k--){const e=events[k];if(e.t>g.t||e.k==='goal'||e.k==='foul')continue;if(e.k==='shot'&&e.sh&&e.s===g.side&&g.t-e.t<1500)shot=e;break;}
 let d0=Math.min(0,depth(b.b[0])),y0=b.b[1]/100,struck=b.t,yc:number,speed:number;
 if(shot?.sh){
  const o=shot.sh.o,aim=shot.sh.a[1]/100,D=Math.hypot(depth(o[0]),aim-o[1]/100);
  speed=D/Math.max(.05,(g.t-shot.t)/1000);
  // struck after the last frame: the ball waits at his feet until then
  if(shot.t>b.t){struck=shot.t;d0=Math.min(0,depth(o[0]));y0=o[1]/100;}
  // seen in flight for most of the last frame's step: the way it was going; else where it was aimed
  yc=shot.t<=b.t-150&&vd>4?y0+vy*(-d0/vd):aim;
 }else{speed=Math.hypot(vd,vy);yc=vd>4?y0+vy*(-d0/vd):y0;}
 // (never sideways faster than a ball flies in the time that is left)
 const reach=26*Math.max(0,g.t-struck)/1000;speed=clamp(speed,0,28);yc=clamp(clamp(yc,y0-reach,y0+reach),-(HALF-.3),HALF-.3);
 // inside: on the way it was going, to the back net, or to the side net first from a tight angle
 let ud=-d0,uy=yc-y0,n=Math.hypot(ud,uy);if(n<.2){ud=Math.max(1,vd);uy=vy;n=Math.hypot(ud,uy);}
 ud=Math.max(.25,ud/n);uy/=n;const V=Math.max(11,speed);
 const tb=DEEP/ud,ts=uy===0?Infinity:((uy>0?HALF:-HALF)-yc)/uy,k=Math.min(tb,ts),sideNet=ts<tb;
 const d=clamp(ud*k,0,DEEP),y=clamp(yc+uy*k,-HALF,HALF);
 // the push goes with the ball, and always mostly out through the panel it met
 let nd=ud,ny=uy;if(sideNet){ny=Math.sign(uy)*Math.max(.75,Math.abs(uy));nd*=.6;}else nd=Math.max(.75,nd);
 const m=Math.hypot(nd,ny);
 return {from:b.t,dw:Math.min(0,depth(b.b[0])),yw:b.b[1]/100,z:b.b[2]/100,struck,d0,y0,cross:g.t,at:g.t+k/V*1000,yc,d,y,nd:nd/m,ny:ny/m,speed,push:.5+.75*smooth((speed-8)/15),end:g.side,side:g.side};
}

/** The net's own time (ms): out in PEAK, back past its place a little, still by about a second. 1 at the furthest. */
const PEAK=95,DAMP=250;
function swing(u:number):number{
 if(u<=0)return 0;
 if(u<PEAK)return Math.sin(u/PEAK*Math.PI/2);
 const v=u-PEAK;return Math.exp(-v/DAMP)*Math.cos(v/PEAK*Math.PI/2*.42);
}
/** The colour runs from the hit across the whole net in RUN, holds until HOLD, and is gone at GONE (ms). */
const RUN=120,HOLD=650,GONE=2300;

export interface NetPicture {end:0|1;side:0|1;/** 0-1: the drawn net's own presence over the painted one */ alpha:number;/** it is over the line */ over:boolean;hit:{d:number;y:number};
 /** where the knot at (d, y) stands now (m, the goal's own frame) */ at:(d:number,y:number)=>[number,number];
 /** the colour: how far it has run (m from the hit) and how strong */ reach:number;color:number;/** the white of the hit */ flash:number;
 /** the ball while the net has it (engine metres; `w`: how much of it is the net's, the rest is life's own), else null */ ball:{x:number;y:number;z:number;w:number}|null;
 /** the second half's turn (match-display.ts turnDisplay) */ turned?:boolean}

/** The net at t (match ms), or null when nothing of it shows. `calm` (reduced motion): it only takes the colour, the ball
 * still goes in on time. `life`: whose ball takes over; without life on the pitch the engine has it back on the spot at once,
 * so the net keeps it until it is done rather than sliding it there. */
export function netAt(h:NetHit,t:number,calm=false,life=true):NetPicture|null{
 const u=t-h.at,push=calm?0:h.push;
 if(t<h.from||u>=GONE)return null;
 const wide=.75+.55*(h.push-.4);
 const at=(d:number,y:number):[number,number]=>{
  if(calm||u<=0)return [d,y];
  // the goal line is the posts' and the bar's: knots there are tied, the deeper ones free
  const free=smooth(d/.55),r=Math.hypot(d-h.d,y-h.y),near=Math.exp(-r*r/(2*wide*wide));
  // the bulge where it hit, and the shiver that runs out through the rest of the net after it
  const far=u-r*42,shiver=far>0?.16*h.push*Math.exp(-far/330)*Math.sin(far/62)*(1-near):0;
  const k=free*(h.push*near*swing(u)+shiver);
  return [d+h.nd*k,y+h.ny*k];
 };
 let ball:NetPicture['ball']=null;const z=h.z*(1-clamp((t-h.from)/Math.max(1,h.at-h.from),0,1));
 const toX=(d:number)=>h.end===0?L+d:-d;
 {
  if(t<h.struck){const k=(t-h.from)/Math.max(1,h.struck-h.from);ball={x:toX(h.dw+(h.d0-h.dw)*k),y:h.yw+(h.y0-h.yw)*k,z,w:1};}
  else if(t<h.cross){const k=(t-h.struck)/Math.max(1,h.cross-h.struck);ball={x:toX(h.d0*(1-k)),y:h.y0+(h.yc-h.y0)*k,z,w:1};}
  else if(u<0){const k=(t-h.cross)/Math.max(1,h.at-h.cross);ball={x:toX(h.d*k),y:h.yc+(h.y-h.yc)*k,z,w:1};}
  else if(u<1000||!life){
   // carried out by the net, then let go: it drops back inside it, and life's own ball takes over
   const out=u<PEAK*3?push*Math.max(0,swing(u)):0,drop=smooth((u-PEAK)/380);
   ball={x:toX(h.d+h.nd*out-.55*drop*Math.min(1,h.d)),y:h.y+h.ny*out-Math.sign(h.y)*.45*drop*(Math.abs(h.y)>1.9?1:0),z:0,w:life?1-smooth((u-620)/380):1};
  }
 }
 const color=u>=0?(u<HOLD?1:1-smooth((u-HOLD)/(GONE-HOLD))):0;
 return {end:h.end,side:h.side,alpha:u<0?0:1-smooth((u-(GONE-450))/450),over:t>=h.cross,hit:{d:h.d,y:h.y},at,reach:u<=0?0:.7+6.3*Math.sin(clamp(u/RUN,0,1)*Math.PI/2),color,flash:u<0||calm?0:Math.max(0,1-u/150),ball};
}

/** The ball's whole way into the net until it lies still, a point every `dt` ms from `h.from`: life on the pitch plays it as
 * its own (pitch-life.ts), so the ball rests, and the keeper fetches it, where it really went in. */
export function netWay(h:NetHit,dt:number):{x:number;y:number;z:number}[]{
 const out:{x:number;y:number;z:number}[]=[];
 for(let t=h.from;t<h.at+PEAK+380+dt;t+=dt){const b=netAt(h,t)!.ball!;out.push({x:b.x,y:b.y,z:b.z});}
 return out;
}
