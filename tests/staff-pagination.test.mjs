import test from 'node:test';import assert from 'node:assert/strict';import ts from 'typescript';import {readFileSync} from 'node:fs';
const source=ts.transpileModule(readFileSync('lib/staff-pagination.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {paginateStaff}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
test('pagination handles empty results, exact page sizes, final partial pages and shrinking results without mutating source',()=>{
 for(const size of [6,10]){
  const rows=Array.from({length:23},(_,i)=>i);const before=[...rows];const first=paginateStaff(rows,1,size);assert.equal(first.items.length,size);assert.equal(first.start,1);assert.equal(first.end,size);
  const last=paginateStaff(rows,99,size);assert.equal(last.page,Math.ceil(23/size));assert.equal(last.end,23);assert.ok(last.items.length<=size);assert.deepEqual(rows,before);
  assert.deepEqual(paginateStaff([],3,size),{page:1,totalPages:1,items:[],start:0,end:0});assert.equal(paginateStaff(rows.slice(0,3),4,size).page,1);assert.equal(paginateStaff(rows,-2,size).page,1);assert.equal(paginateStaff(rows.slice(0,size),2,size).totalPages,1);
 }
});
