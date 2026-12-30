// The league inputs frozen after an AI club's captain was sold into a thirteen-man club (verificare/transfers-move-db.test.ts
// writes them with TRANSFERS_WRITE=1: both clubs' matches, fitness off and on), through the app's own validator and into the
// engine's shape. Runs on the public lab (compute.ts can play matches); no match is played here.
import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {validateInput} from '../lib/ballers/compute';

const kept=JSON.parse(readFileSync(path.join(__dirname,'fixtures/transfers-frozen.json'),'utf8')) as {fitness:boolean;input:any}[];
describe('frozen after a move',()=>{
 it('four inputs, two with fitness on, one side of fourteen men',()=>{
  expect(kept.map(k=>k.fitness)).toEqual([false,false,true,true]);
  expect(kept.filter(k=>k.input.sides.some((s:any)=>s.players.length===14))).toHaveLength(2);
 });
 for(const [i,k] of kept.entries())it(`input ${i+1} (fitness ${k.fitness?'on':'off'}) is accepted as it is`,()=>{
  expect(validateInput(k.input)).toEqual(k.input);
 });
 it('and one that still starts the sold man is not (what a move used to leave behind)',()=>{
  const bad=structuredClone(kept[0].input);bad.sides[0].players=bad.sides[0].players.filter((p:any)=>p.id!==bad.sides[0].captain);
  expect(()=>validateInput(bad)).toThrow('invalid_input');
 });
});
