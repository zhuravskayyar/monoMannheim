import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('../print/',import.meta.url);
const dims={a2:[[420,594]],a3:[[297,420]],'a2-4xa4':Array(4).fill([210,297]),'a3-2xa4':Array(2).fill([297,210])};
for(const lang of ['uk','de','en','tr','ar']){
 test('print edition '+lang+' has 40 fields and all PDF formats',()=>{
  const svg=readFileSync(new URL('mannheim-board-'+lang+'.svg',root),'utf8');
  assert.equal(new Set([...svg.matchAll(/data-cell="(\d+)"/g)].map(m=>m[1])).size,40);
  assert.ok(svg.includes('xml:lang="'+lang+'"'));assert.ok(!svg.includes('<text '));
  for(const [id,expected] of Object.entries(dims)){
   const raw=readFileSync(new URL('mannheim-'+id+'-'+lang+'.pdf',root)).toString('latin1');
   assert.ok(raw.startsWith('%PDF-1.4'));
   const found=[...raw.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(m=>[Math.round(+m[1]*25.4/72),Math.round(+m[2]*25.4/72)]);
   assert.deepEqual(found,expected);
   const pos=Number(raw.match(/startxref\n(\d+)\n%%EOF/)[1]);assert.equal(raw.slice(pos,pos+4),'xref');
   const lines=raw.slice(pos).split('\n'),count=Number(lines[1].split(' ')[1]);
   for(let i=1;i<count;i++)assert.ok(raw.startsWith(i+' 0 obj',Number(lines[i+2].slice(0,10))));
   assert.ok(raw.includes('/Subtype /Form'));assert.ok(!raw.includes('/Subtype /Image'));
  }
 });
}
