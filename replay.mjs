// SPDX-License-Identifier: Apache-2.0
import {execFileSync} from 'node:child_process';
import {copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {withServer} from './mcp.mjs';
import {cases, matchReceipt, readCard, compareCards} from './evidence.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const args = process.argv.slice(2);
const build = args.length === 1 && args[0] === '--build';
assert(build || !args.length, 'usage: node replay.mjs [--build]');
const dest = join(root, 'proof');
const tmp = mkdtempSync(join(tmpdir(), 'span-ceiling-'));
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const pretty = value => JSON.stringify(value, null, 2) + '\n';
const text = file => readFileSync(file, 'utf8').replaceAll('\r\n', '\n').trim();

function environment(home) {
  const env = {HOME:home, USERPROFILE:home, TMPDIR:tmp, TEMP:tmp, TMP:tmp};
  for (const k of ['SystemRoot', 'WINDIR']) if (process.env[k]) env[k] = process.env[k];
  return env;
}

function command(home, pkg, main, ...args) {
  const bin = join(root, 'node_modules', '@knolo', pkg, 'bin', main + '.mjs');
  return execFileSync(process.execPath, [bin, ...args], {
    env:environment(home), cwd:home, encoding:'utf8', timeout:20000, stdio:['ignore','pipe','pipe']
  });
}

function rebuild() {
  const home = join(tmp, 'author');
  const skills = join(home, 'skills');
  const managed = join(home, 'managed');
  mkdirSync(managed, {recursive:true});
  for (const id of cases) {
    mkdirSync(join(skills, id), {recursive:true});
    const card = text(join(root, 'cards', id, 'SKILL.md'));
    readCard(card, id);
    writeFileSync(join(skills, id, 'SKILL.md'), card + '\n');
  }
  const config = join(home, 'config.json');
  const box = (...args) => command(home, 'box', 'knolo-box', ...args);
  box('init', '--config', config, '--skills', skills, '--managed-skills', managed, '--agent', 'publisher');
  box('build', '--config', config);
  const dir = join(home, '.knolo', 'box');
  const {scopes} = json(join(dir, 'pins.json'));
  assert.deepEqual(Object.keys(scopes), ['skills']);
  return {dir, pin:{byteSha256:scopes.skills.sha256, stateRoot:scopes.skills.stateRoot}};
}

async function replay() {
  const {dir, pin} = rebuild();
  if (build) {
    // Never overwrite the submitted evidence during normal review.
    mkdirSync(dest);
    for (const name of ['skills.v5','policy.json']) copyFileSync(join(dir,name),join(dest,name));
    writeFileSync(join(dest,'pin.json'),pretty(pin));
  }
  assert.deepEqual(json(join(dest,'pin.json')),pin);
  for (const name of ['skills.v5','policy.json']) {
    assert(readFileSync(join(dest,name)).equals(readFileSync(join(dir,name))), name + ' did not reproduce');
  }
  const home = join(tmp,'reader');
  const audit = join(home,'audit');
  mkdirSync(audit, {recursive:true});
  const config = join(home,'config.json');
  const pack = join(dest,'skills.v5');
  const cli = (...args) => command(home, 'cli', 'knolo', ...args);
  cli('mount','add','sha256:' + pin.byteSha256,'--path',pack,'--config',config,
    '--policy',join(dest,'policy.json'),'--id','timings','--agent','reviewer','--audit-dir',audit);
  const check = file => {
    const verified = JSON.parse(cli('receipt','verify',file,'--pack',pack));
    const cited = JSON.parse(cli('receipt','cite',file,'--pack',pack));
    assert.equal(verified.ok,true);
    assert.equal(verified.integrity,'record-and-replay');
    assert.equal(verified.decision,'allow');
    assert.equal(verified.redactedCaller,true);
    assert.equal(verified.byteSha256,pin.byteSha256);
    assert.equal(verified.stateRoot,pin.stateRoot);
    assert.deepEqual(cited.pack,pin);
    assert.equal(cited.version,'knolo-verified-answer-v1');
    return {verified,cited};
  };
  const entries = [];
  const records = [];
  const hits = [];
  await withServer(config,environment(home),async call => {
    const {results} = await call('knolo_verify',{imageId:'timings'});
    assert.equal(results.length,1);
    assert.equal(results[0].valid,true);
    assert.equal(results[0].stateRoot,pin.stateRoot);
    console.log('Rebuilt + mounted',pin.byteSha256);
    for (const id of cases) {
      const {hits:matches} = await call('knolo_search',{query:id,limit:1});
      assert.equal(matches.length,1);
      const hit = matches[0];
      const {imageId,objectId,stateRoot,receiptId} = hit;
      assert.equal(stateRoot,pin.stateRoot);
      const doc = await call('knolo_get',{imageId,objectId,stateRoot});
      assert.equal(doc.objectId,objectId);
      assert.equal(doc.stateRoot,stateRoot);
      const source = text(join(root,'cards',id,'SKILL.md'));
      assert.equal(doc.content.slice(doc.content.indexOf('\n\n')+2).trim(),source);
      const card = readCard(doc.content,id);
      entries.push(card);
      const fresh = join(home,id+'.json');
      cli('receipt','export',receiptId,'--config',config,'--out',fresh,'--redact');
      const liveCheck = check(fresh);
      assert.equal(liveCheck.verified.receiptId,receiptId);
      matchReceipt(json(fresh).receipt,id,hit);
      const bundle = join(dest,id+'.receipt.json');
      const report = join(dest,id+'.check.json');
      if (build) {
        copyFileSync(fresh,bundle);
        writeFileSync(report,pretty(liveCheck));
      }
      const archived = check(bundle);
      assert.deepEqual(archived,json(report));
      const record = json(bundle).receipt;
      matchReceipt(record,id,hit);
      records.push(record);
      hits.push(hit);
      const r = card.result;
      console.log(id, r.beforeMs+' -> '+r.afterMs+' ms, saved '+r.savedMs+' ms, floor '+r.floorMs+' ms');
      console.log('  submitted and fresh receipts verified, citation',archived.cited.bundleSha256);
    }
  });
  compareCards(entries);
  // A receipt for another topology still passes the CLI. Pair all six wrong
  // combinations and make sure the application's binding rejects every one.
  for (let i=0;i<cases.length;i++) for (let j=0;j<cases.length;j++) {
    if (i!==j) assert.throws(()=>matchReceipt(records[i],cases[j],hits[j]),/wrong question/);
  }
  console.log('Six wrong-case pairings rejected. The graph model is synthetic.');
}
try {
  await replay();
} catch (e) {
  if (e.stderr) console.error(String(e.stderr).slice(0,600));
  throw e;
} finally {
  rmSync(tmp, {recursive:true,force:true});
}
