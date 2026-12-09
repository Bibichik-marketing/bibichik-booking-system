import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyStaffBuild} from '../scripts/verify-staff-build.mjs';
test('production build refuses the observed old Staff bundle, missing output and mixed route builds',()=>{
 const root=mkdtempSync(join(tmpdir(),'bbc-staff-output-'));
 try{
  assert.throws(()=>verifyStaffBuild(root));
  writeFileSync(join(root,'prerender-manifest.json'),JSON.stringify({routes:{}}));
  const route=join(root,'static/chunks/app/staff');mkdirSync(route,{recursive:true});
  writeFileSync(join(route,'page-99c58700b8701853.js'),'className:"staff-stats",children:[["Today"],["Guests"],["Pending"],["Confirmed"]]');
  assert.throws(()=>verifyStaffBuild(root),/Outdated/);
  writeFileSync(join(route,'page-99c58700b8701853.js'),'className:"staff-stats staff-stats-single"');
  assert.equal(verifyStaffBuild(root),'page-99c58700b8701853.js');
  writeFileSync(join(root,'prerender-manifest.json'),JSON.stringify({routes:{'/staff':{}}}));
  assert.throws(()=>verifyStaffBuild(root),/must not be prerendered/);
  writeFileSync(join(root,'prerender-manifest.json'),JSON.stringify({routes:{}}));
  writeFileSync(join(route,'page-abcdef.js'),'staff-stats-single');assert.throws(()=>verifyStaffBuild(root),/ambiguous/);
 }finally{rmSync(root,{recursive:true,force:true})}
});
test('clean production compilation precedes Next startup and verifies output before success',()=>{
 const source=readFileSync('scripts/build-production.mjs','utf8');
 assert.ok(source.indexOf("rmSync(new URL('../.next'")<source.indexOf('const child=spawn'));
 assert.ok(source.includes('verifyStaffBuild(new URL'));
 assert.ok(!source.includes('.env.local'));
});
