// SPDX-License-Identifier: Apache-2.0
import {readFileSync, writeFileSync} from 'node:fs';
import {cases, readCard, compareCards} from './evidence.mjs';
import {analyze} from './model.mjs';
import assert from 'node:assert/strict';

const url = s => new URL(s, import.meta.url);
const load = s => readFileSync(url(s),'utf8').replaceAll('\r\n','\n');
const [cmd, value] = process.argv.slice(2);
if (cmd === '--input') {
  const data = JSON.parse(readFileSync(value,'utf8'));
  console.log(JSON.stringify(analyze(data),null,2));
} else {
  const entries = cases.map(id => readCard(load('cards/'+id+'/SKILL.md'),id));
  compareCards(entries);
  if (cmd === '--html' || cmd === '--check-html') {
    const cards = entries.map(({id, input}) => ({id,input}));
    const body = load('lab.template.html')
      .replace('/*MODEL*/', () => load('model.mjs').replace('export function analyze','function analyze'))
      .replace('/*CARDS*/', () => JSON.stringify(cards).replaceAll('<','\\u003c'));
    if (cmd === '--html') writeFileSync(url('lab.html'),body);
    else assert.equal(body,load('lab.html'),'run node lab.mjs --html to resync the offline lab');
  } else {
    const x = Number(cmd ?? 20);
    assert(Number.isSafeInteger(x) && x>=0 && x<=80,'expected rank duration 0..80 ms');
    console.log('Rank 80 -> '+x+' ms. Same durations, different dependencies.');
    for (const {id,input} of entries) {
      const r=analyze({...input,reducedMs:x});
      console.log(id.padEnd(13), r.beforeMs+' -> '+r.afterMs+' ms, saved '+r.savedMs+
        ' ms, floor '+r.floorMs+' ms at rank <= '+r.kneeMs+' ms');
      console.log(' '.repeat(13),r.beforePath.join(' / ')+'  =>  '+r.afterPath.join(' / '));
    }
    if(x!==20) console.log('Exploration only. The published examples use 20 ms.');
  }
}
