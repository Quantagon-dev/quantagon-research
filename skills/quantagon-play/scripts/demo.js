// Quantagon research preview. Node 18+; no dependencies or network calls.
const E = require('./engine.js');
const AI = require('./ai.js');
function rng(seed) { let x=seed>>>0||1; return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;}; }
// Example external policy: one legal action at a time. Replace with your own.
function greedy(view) {
  const me=view.active_player_id;
  const moves=[...view.legal_moves].sort((a,b)=>value(b)-value(a));
  function value(m) {return (m.immediate_score_delta[me]||0)-Object.entries(m.immediate_score_delta).filter(([id])=>id!==me).reduce((s,[,v])=>s+v,0);}
  const m=moves[0];
  return {type:'place',tile_id:m.tile_id,face:m.placement_face};
}
function match(seed, seat, policy=greedy) {
  const state=E.createGame({seed,match_id:`demo-${seed}-${seat}`,players:Array.from({length:4},(_,i)=>({name:i===seat?'Challenger':`Baseline ${i+1}`,agent_type:i===seat?'human':'ai',persona:'pragmatist'}))});
  AI.ensureMemory(state); E.startTurn(state);
  const random=Array.from({length:4},(_,i)=>rng((seed^Math.imul(i+1,0x9e3779b9))>>>0));
  const id='P'+(seat+1); let steps=0;
  while(state.status==='active') {
    if(++steps>200)throw Error('Unexpected action limit');
    const pid=state.active_player_id;
    if(pid===id){const view=E.publicView(state);delete view.ai_memory;AI.act(state,pid,policy(view));}
    else AI.playTurn(state,{difficulty:'normal',rand:random[Number(pid.slice(1))-1]});
  }
  if(!E.auditScores(state).ok)throw Error('Score audit failed');
  return {seed,seat:seat+1,score:state.score,winners:state.winners,challengerWinShare:state.winners.includes(id)?1/state.winners.length:0,rank:1+Object.values(state.score).filter(v=>v>state.score[id]).length,ending:state.meta.ending_condition,history:state.history};
}
if(require.main===module){const seeds=Number(process.argv[2]||4);if(!Number.isInteger(seeds)||seeds<1||seeds>10000)throw Error('Specify 1–10000 seeds');const results=[];for(let i=0;i<seeds;i++)for(let seat=0;seat<4;seat++)results.push(match(12001+i,seat));const mean=key=>results.reduce((s,r)=>s+r[key],0)/results.length;console.log(JSON.stringify({purpose:'Illustrative smoke test, not a scientific result',matches:results.length,winShare:mean('challengerWinShare'),meanRank:mean('rank'),scoreAuditsPassed:results.length,results},null,2));}
module.exports={match,greedy};
