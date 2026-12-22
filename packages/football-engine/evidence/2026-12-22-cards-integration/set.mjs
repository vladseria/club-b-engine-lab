// Cards, first set: the integration check's tasks (22 Dec 2026, branch cards-first-set; FINDINGS.md here,
// deliverables/ballers-friendlies/CARDS-INTEGRATION.md). Every match is the friendly modes' demo match (Ceata Mentala v F.C
// Chior Dior, ../2026-12-21-modes-demo/inputs.json; a plain friendly is the same input with no mode), with one card.
//  - NATURAL (one unit per card, Not Over twice): the card as a real friendly freezes it, [{id: 'c<side>', side, power}] (The
//    Man He'll Be with its side's ages, as the freeze now adds them), played by the app's own computeMatch. A card whose
//    printed score did not hold (it stayed waiting) is tried on the next candidate: the other side, then another seed. A card
//    match is the base match until the card fires, so the other side of the same match is the cheapest second try.
//  - DEMO (one per card): the engine builder's demo replay (deliverables/ballers-friendlies/demo-replays/cards/index.json)
//    played again exactly as it was played (demo.ts there: side 0, a card with a score condition forced at its printed
//    minute), its raw result compacted by the app's own compact(). `expect` is that file's record, so the check can say it is
//    the same match.
//   node set.mjs     prints the tasks
import {CONDITIONAL} from '../2026-12-22-cards-first-set/set.mjs';

/** The demo squads' ages (the recorded world of 12 Nov, ballers_players.age), squad id -> years: [Ceata Mentala, F.C Chior Dior]. */
export const AGES=[{'cca52be0-d8c5-4566-a5be-81dcac932f64':31,'91dce7f8-c872-4ec5-a544-323fa6bc2496':26,'1f8c2bd5-f44f-40ce-8ff9-c0aa117c0700':31,'8f05b7d0-ec60-4c41-abb6-7761b6d51645':23,
 '71c996eb-f643-4563-a45f-daf07bc99749':34,'f1dfdb3d-1bcb-46ea-a1ad-75105c299b3a':21,'22a6ae9e-3102-468e-85b0-5852aaa06726':23,'274ccaf3-d253-4b1a-917e-e9fe710fcf61':18,
 '7ac8f225-5291-445e-81f7-650e3c9d2153':31,'81dff7cb-2afd-4548-b189-839efed1fa20':23,'ca625ac3-3b3a-4cef-b626-98529b11e7ed':18,'35d13d56-c0de-413b-815f-af1c0863edc7':30,
 '7e209d0b-88b6-4ebb-afec-4a1b558f0b2d':27},
 {'e3e5c4c5-9aa0-457d-8280-3560d7f58055':26,'4547615d-854c-47c8-a811-f07ed0574e4e':27,'73912079-7f22-4710-9b8a-4c8e87c9bad4':31,'429e2bb5-93a7-4753-bdde-3f9edf87a772':20,
 'ab4ec2df-d03a-4963-895c-4576e21031bf':18,'6496155e-03ca-4af1-b66f-82d8f9bcc748':19,'5d3d5528-9314-49ad-bccf-3df5e600b77f':32,'44b38780-d031-4882-9855-5d3dc6e8e569':26,
 'e8c3d54f-207e-4b2a-afc9-bdf7724b2778':29}];

/** Each natural unit's candidates, [mode, arm of inputs.json, side], tried in order until the card fires. The mode is the
 *  engine demo's (so the two runs of a card differ only by side and trigger), Not Over also in Survival. */
const NATURAL={
 'ten-out-of-ten':[['plain','jar-19',0],['plain','jar-19',1],['plain','jar-7',0],['plain','jar-7',1]],
 'the-man-he-will-be':[['jar','jar-19',0],['jar','jar-7',0]],
 'phantom-penalty':[['survival','survival-7',0],['survival','survival-19',0]],
 'no-whistle':[['plain','jar-23',0],['plain','jar-19',0]],
 'ghost-tackle':[['jar','jar-23',0],['jar','jar-19',0]],
 'the-line':[['plain','jar-19',0],['plain','jar-19',1],['plain','jar-7',0],['plain','jar-7',1]],
 'fly-keeper':[['survival','survival-19',0],['survival','survival-19',1],['survival','survival-23',0],['survival','survival-23',1]],
 'trojan-corner':[['plain','jar-7',0],['plain','jar-19',0],['plain','jar-7',1]],
 'shut-the-shop':[['jar','jar-19',0],['jar','jar-19',1],['jar','jar-7',0],['jar','jar-7',1]],
 'the-tunnel':[['survival','survival-19',0],['survival','survival-19',1],['survival','survival-7',0],['survival','survival-7',1]],
 'not-over':[['plain','jar-23',0],['plain','jar-23',1],['plain','jar-19',0],['plain','jar-19',1]],
 'not-over#survival':[['survival','survival-19',0],['survival','survival-19',1],['survival','survival-7',0],['survival','survival-7',1],['survival','survival-23',0],['survival','survival-23',1]],
 // (Earthquake, 22 Dec; evidence/2026-12-22-scissors) at 10:00 at any score: it always fires, once in each mode
 'earthquake#plain':[['plain','jar-19',0]],
 'earthquake#jar':[['jar','jar-19',0]],
 'earthquake#survival':[['survival','survival-19',0]],
};
/** The engine builder's demo replays as index.json records them (engine seconds; moments [t, kind]); the four tuned cards' as
 *  regenerated on the tuned engine (cards-engine 31abebd28). (Review fixes, 22 Dec: M-9 whistles a carded match where nothing
 *  fires at full time on the same tick as without the card, one tick (1/60 s) earlier than before. Of these, only Ten Out of
 *  Ten's whistle changes at 0.1 s: 907.55 -> 907.533, so 907.6 -> 907.5; lab run 50993110924. The engine builder's files and
 *  index.json keep the old whistle.) */
const DEMO=[{power:'ten-out-of-ten',mode:'plain',seed:19,fired:451.9,until:null,played:907.5,score:[9,1],moments:[]},
 {power:'the-man-he-will-be',mode:'jar',seed:19,fired:452.5,until:578.1,played:911,score:[4,4],moments:[]},
 {power:'phantom-penalty',mode:'survival',seed:7,fired:489,until:489,played:907.1,score:[1,1],moments:[[489,'phantom']]},
 {power:'no-whistle',mode:'plain',seed:23,fired:451.7,until:571.7,played:907.3,score:[2,0],moments:[[484,'shaken'],[507.7,'shaken'],[516.5,'shaken'],[540.3,'shaken'],[545.6,'shaken'],[563.2,'shaken'],[563.2,'play-on']]},
 {power:'ghost-tackle',mode:'jar',seed:23,fired:605.6,until:665.6,played:908.1,score:[2,4],moments:[[618.7,'ghost'],[619.6,'ghost'],[622.4,'ghost'],[642.1,'ghost']]},
 {power:'the-line',mode:'plain',seed:19,fired:607.5,until:697.5,played:907.9,score:[6,1],moments:[[615.9,'offside'],[678.3,'offside']]},
 {power:'fly-keeper',mode:'survival',seed:19,fired:729.6,until:774.6,played:909.6,score:[3,3],moments:[[729.6,'keeper-up'],[774.6,'keeper-back']]},
 {power:'trojan-corner',mode:'plain',seed:7,fired:287.9,until:null,times:[287.9,607,780],played:908.2,score:[2,2],moments:[[287.9,'keeper-up'],[287.9,'note'],[299.1,'keeper-back'],[607,'keeper-up'],[607,'note'],[623.1,'keeper-back'],[780,'keeper-up'],[780,'note'],[791.6,'keeper-back']]},
 {power:'shut-the-shop',mode:'jar',seed:19,fired:788.1,until:null,played:908.1,score:[3,3],moments:[]},
 {power:'the-tunnel',mode:'survival',seed:19,fired:452.6,until:452.6,played:916,score:[3,3],moments:[[452.6,'tunnel']]},
 {power:'not-over',mode:'plain',seed:23,fired:907.3,until:1027.3,played:1027.3,score:[2,3],moments:[[907.3,'whistle']]}];

/** Every unit, in a stable order (the shards split it by index). `only`: unit ids to keep. */
export function units(only){
 const nat=Object.entries(NATURAL).map(([key,cands])=>({id:`natural:${key}`,kind:'natural',power:key.split('#')[0],
  candidates:cands.map(([mode,arm,side])=>({mode,arm,side}))}));
 const demo=DEMO.map(d=>({id:`demo:${d.power}`,kind:'demo',power:d.power,mode:d.mode,arm:`${d.mode==='survival'?'survival':'jar'}-${d.seed}`,side:0,
  forced:CONDITIONAL.has(d.power),expect:d}));
 return [...nat,...demo].filter(u=>!only||only.includes(u.id)||only.includes(u.power));
}
if(process.argv[1]?.endsWith('2026-12-22-cards-integration/set.mjs')){
 const u=units();
 console.log(`${u.length} units: ${u.filter(x=>x.kind==='natural').length} natural (${u.filter(x=>x.kind==='natural').reduce((n,x)=>n+x.candidates.length,0)} candidates at most), ${u.filter(x=>x.kind==='demo').length} demo replays`);
 for(const x of u)console.log(x.id,x.kind==='natural'?x.candidates.map(c=>`${c.mode}/${c.arm}/s${c.side}`).join(' '):`${x.mode}/${x.arm}${x.forced?' forced':''}`);
}
