'use strict';
const R=require('../dist/rules.js'),F=require('../dist/forecast.js');
// Full reference shuffle for synthetic test games.
function deal(seed){
 let state=seed;
 const deck=Array.from({length:56},(_,i)=>i<52?i%13+1:0);
 for(let i=55;i>=0;i--){
  state=Math.fround(state*48271)%Math.fround(2147483647);
  const j=state%(i+1);
  [deck[i],deck[j]]=[deck[j],deck[i]];
 }
 const hands=[[],[]];
 for(let i=0;i<8;i++)hands[i%2].push(deck.pop());
 const board=deck.splice(deck.findLastIndex(r=>r!==0),1);
 return R.start({board,jokers:[],me:hands[0],opp:hands[1],mine:0,theirs:0,tradeSlots:[0,1,2,3]},deck,F.rng(seed^0x568dc));
}
function screen(g,t){
 return {state:{me:[...g.hands[t]],opp:[...g.hands[1-t]],board:[...g.board],jokers:[...g.jokers]},
  scores:{player:g.scores[t],dealer:g.scores[1-t]}};
}
module.exports={deal,screen};
