'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context={atob,self:{},importScripts:()=>{}};
for(const file of ['cnn-data.js','cnn-worker.js']){
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../dist',file),'utf8'),context);
}
// Synthetic, deterministic inputs with reference outputs from the CPU model.
const pixels=Uint8Array.from({length:8*4096*3},(_,i)=>Math.floor(i/3)**2%251);
const result=context.ranks(pixels);
assert.deepEqual(Array.from(result,p=>p[0]),[13,4,4,13,4,4,13,4]);
const confidence=[.2460,.2794,.2040,.3378,.2410,.1863,.2580,.2588];
result.forEach((p,i)=>assert(Math.abs(p[1]-confidence[i])<.0001));
assert.equal(context.turn(new Uint8Array(288000*4)),null);
console.log('PASS offline CNN rank parity and missing-caption fallback');
