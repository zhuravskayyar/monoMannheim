import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root=new URL('../print/',import.meta.url),manifest=JSON.parse(readFileSync(new URL('illustrated-manifest.json',root),'utf8'));
for(const lang of ['uk','de','en','tr','ar'])test('illustrated print edition '+lang,()=>{
 for(const id of ['a2','a3','a2-4xa4','a3-2xa4']){const name='mannheim-'+id+'-'+lang+'.pdf',b=readFileSync(new URL(name,root));assert.equal(b.subarray(0,5).toString(),'%PDF-');assert.equal(createHash('sha256').update(b).digest('hex'),manifest[name].sha256);}
 for(const id of ['a2','a3']){const name='mannheim-'+id+'-'+lang+'-300dpi.png',b=readFileSync(new URL(name,root));assert.equal(b.readUInt32BE(0),0x89504e47);assert.equal(createHash('sha256').update(b).digest('hex'),manifest[name].sha256);assert.ok(b.readUInt32BE(16)>b.readUInt32BE(20));let offset=8,dpi=false;while(offset+12<=b.length){const n=b.readUInt32BE(offset),type=b.toString('ascii',offset+4,offset+8);if(type==='pHYs')dpi=b.readUInt32BE(offset+8)===11811&&b.readUInt32BE(offset+12)===11811&&b[offset+16]===1;offset+=n+12}assert.ok(dpi);}
 const name='previews/mannheim-'+lang+'.png',b=readFileSync(new URL(name,root));assert.equal(createHash('sha256').update(b).digest('hex'),manifest[name].sha256);
});
