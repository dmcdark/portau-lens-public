'use strict';
const assert=require('node:assert/strict');
const dealer=require('../dist/observed-dealer.js');
const counts=dealer.policies.map(()=>0);
dealer.policies=dealer.policies.map((act,i)=>(...args)=>{
 counts[i]++;
 return act(...args);
});
require('../dist/model.js');
const {forecastPortau}=require('../dist/forecast.js');
const state={board:[1,2,3,4,5,6,7,8,9],jokers:[],me:[10,12,0,2],opp:[11,13,3,4],mine:16,theirs:18};
const actions=forecastPortau(state);
assert.ok(actions.length>1);
assert.ok(counts.every(n=>n>0));
assert.ok(actions.every(a=>a.samples===128 && a.win+a.draw+a.loss===1));
