
/* ===================== Quantagon AI — personalities, memory, difficulty =====================
   Local, deterministic-rules opponents. No network, no language model, no recurring cost.

   FAIR PLAY: the AI reads only what is on the table — board, scores, the current roll, the public
   move log and its own memory of that log. It never reads the dice stream (tests trap any access)
   and it never invents moves: it can only pick from the engine's legal list.

   HOW A DECISION IS MADE
     utility = my expected final score
             − Σ over opponents  w[j] · (their score + block · their row threats)
             + my fair share of open white rows − w-weighted share the others will get
             + invest · points I hand to a reliable partner (expected to come back)
   Personality sets rivalry / focus / block / reciprocity / grudge / invest / pool.
   Memory sets trust per opponent, which bends w[j] up (grudge) or down (ally).
   Standing sets relevance: a runaway leader or a distant trailer barely affects my final place,
   so sharing with them is cheap — that is how a trailing AI rationally sides with a stronger player.
   Difficulty is separate: it changes how sharply the best option is picked and how well threats
   are seen, never the personality. */
(function(root,factory){
  const E=(typeof module!=='undefined'&&module.exports)?require('./engine.js'):root.QuantagonEngine;
  const api=factory(E);if(typeof module!=='undefined'&&module.exports)module.exports=api;root.QuantagonAI=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(E){
'use strict';

const PERSONAS={
  diplomat:{key:'diplomat',name:'The Diplomat',short:'Diplomat',tag:'Cooperative',icon:'🕊',
    blurb:'Shares credit freely and remembers who returns the favor.',
    rivalry:0.50,focus:0.30,block:0.55,reciprocity:0.90,grudge:0.50,forgive:0.08,invest:0.40,pool:0.60,floor:0.05,placement:0.20},
  pragmatist:{key:'pragmatist',name:'The Pragmatist',short:'Pragmatist',tag:'Flexible',icon:'⚖',
    blurb:'Allies with whoever is useful right now.',
    rivalry:0.78,focus:0.50,block:0.85,reciprocity:0.55,grudge:0.55,forgive:0.05,invest:0.22,pool:0.20,floor:0.08,placement:0.18,ally:true},
  opportunist:{key:'opportunist',name:'The Opportunist',short:'Opportunist',tag:'Self-interested',icon:'🦊',
    blurb:'Cooperates only when it gains ground.',
    rivalry:0.95,focus:0.65,block:0.95,reciprocity:0.20,grudge:0.35,forgive:0.10,invest:0.04,pool:0.00,floor:0.05,placement:0.22,sharp:0.7},
  rival:{key:'rival',name:'The Rival',short:'Rival',tag:'Competitive',icon:'⚔',
    blurb:'Plays for itself and blocks hard.',
    rivalry:1.05,focus:0.80,block:1.05,reciprocity:0.10,grudge:0.85,forgive:0.02,invest:0.00,pool:-0.50,floor:0.35,placement:0.06},
  strategist:{key:'strategist',name:'The Strategist',short:'Strategist',tag:'Adaptive',icon:'♟',
    blurb:'Shifts between ally and rival as the game changes.',
    rivalry:0.85,focus:0.60,block:1.00,reciprocity:0.50,grudge:0.60,forgive:0.05,invest:0.20,pool:0.20,floor:0.10,placement:0.18,adaptive:true},
};
const PERSONA_KEYS=Object.keys(PERSONAS);
/* margin/top: how far below the best option a pick may fall. sight: how fully rival threats are seen. */
const DIFFICULTY={
  easy:{key:'easy',name:'Relaxed',margin:8,top:10,sight:0.4,pools:false},
  normal:{key:'normal',name:'Standard',margin:2.2,top:4,sight:0.85,pools:true},
  hard:{key:'hard',name:'Expert',margin:0.25,top:2,sight:1,pools:true},
};
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const lerp=(a,b,t)=>a+(b-a)*t;
let LINES=null;const lines=()=>LINES||(LINES=Object.values(E.buildBoard().line_lookup));

/* ---------------- memory ---------------- */
function newMemory(state,pid,carry){
  const rel={};
  for(const p of state.players)if(p.player_id!==pid){
    const start=carry&&p.agent_type!=='ai'&&Number.isFinite(carry.trustHuman)?clamp(carry.trustHuman*0.5,-0.5,0.5):0;
    rel[p.player_id]={trust:start,got:0,gave:0,helps:0,blocks:0,carried:start!==0};
  }
  return {v:1,rel,trail:[],stance:null,ally:null,last:null};
}
function ensureMemory(state,carryByPersona){
  state.ai_memory=state.ai_memory||{};
  for(const p of state.players)if(p.agent_type==='ai'&&!state.ai_memory[p.player_id])
    state.ai_memory[p.player_id]=newMemory(state,p.player_id,carryByPersona&&carryByPersona[p.persona]);
  return state.ai_memory;
}
/* Trust after accounting for favours that were never returned. */
function effectiveTrust(mem,pid){
  const r=mem&&mem.rel&&mem.rel[pid];if(!r)return 0;
  const owed=r.gave-r.got;
  const unreturned=owed>18&&r.helps===0?0.25*Math.min(1,(owed-18)/30):0;
  return clamp(r.trust-unreturned,-1,1);
}
const reliability=r=>clamp((r.got+8)/(r.gave+8),0.25,1.5);
/* Update every AI's memory from one resolved move. `state` is the position AFTER the move; the
   position before it is recovered by treating the placed square as empty. Public log data only. */
function observe(state,ev){
  if(!ev||ev.event_type!=='move_resolved'||!state.ai_memory)return;
  const actor=ev.active_player,tile=ev.move.tile_id,face=ev.move.placement_face,tl=state.board.tile_lookup;
  for(const [pid,mem] of Object.entries(state.ai_memory)){
    if(pid===actor){                       // my own move: note what I handed out, and where I stand
      for(const [id,v] of Object.entries(ev.score_delta))if(id!==pid&&v>0&&mem.rel[id])mem.rel[id].gave+=v;
      const rank=1+state.players.filter(p=>state.score[p.player_id]>state.score[pid]).length;
      mem.trail.push({t:ev.turn_number,score:state.score[pid],rank});if(mem.trail.length>40)mem.trail.shift();
      for(const r of Object.values(mem.rel))r.trust*=r.trust<0?1-(PERSONAS[personaOf(state,pid)]||PERSONAS.pragmatist).forgive:0.985;
      continue;
    }
    const r=mem.rel[actor];if(!r)continue;
    const gained=ev.score_delta[pid]||0;
    if(gained>0){r.got+=gained;r.helps++;r.trust=clamp(r.trust+0.12+Math.min(0.2,gained/50),-1,1);}
    for(const line of E.linesThrough(state.board,tile)){
      const others=line.tile_ids.filter(t=>t!==tile).map(t=>tl[t].occupant);
      const mine=others.filter(o=>o&&o.face==='color'&&o.player_id===pid).length;
      if(mine===2&&face==='color'){r.blocks++;r.trust=clamp(r.trust-0.20,-1,1);}       // took my finishing square instead of sharing it
      else if(mine===1&&others.some(o=>!o)){r.trust=clamp(r.trust-0.03,-1,1);}          // crowded a row I had started
    }
  }
}
const personaOf=(state,pid)=>state.players.find(p=>p.player_id===pid)?.persona||'pragmatist';
/* How an AI currently regards another seat — for subtle UI cues only. */
function disposition(state,aiPid,towardPid){
  const mem=state.ai_memory&&state.ai_memory[aiPid];if(!mem)return {trust:0,mood:'neutral'};
  const t=effectiveTrust(mem,towardPid);
  return {trust:Number(t.toFixed(2)),mood:t>=0.22?'ally':t<=-0.22?'wary':'neutral'};
}
/* What may be carried into the next match (optional, local, resettable): trust toward the human. */
function exportCarry(state){
  const out={};
  for(const p of state.players)if(p.agent_type==='ai'&&state.ai_memory&&state.ai_memory[p.player_id]){
    const humans=state.players.filter(q=>q.agent_type!=='ai');if(!humans.length)continue;
    const t=humans.reduce((a,h)=>a+effectiveTrust(state.ai_memory[p.player_id],h.player_id),0)/humans.length;
    out[p.persona]={trustHuman:Number(t.toFixed(3))};
  }
  return out;
}

/* ---------------- position reading ---------------- */
function fork(s){
  const tl={},src=s.board.tile_lookup;for(const k in src)tl[k]={...src[k]};
  return {...s,score:{...s.score},meta:{...s.meta},board:{...s.board,tile_lookup:tl}};
}
function place(s,m){
  s.board.tile_lookup[m.tile_id].occupant={player_id:s.active_player_id,face:m.placement_face};
  for(const [id,pts] of Object.entries(m.immediate_score_delta))s.score[id]+=pts;
  return s;
}
/* Calibrated on 300 simulated matches: a row with two of one player's chips pays its owner about
   63–87% of the time early on (any seat may finish or block it, so what matters is whether ANYONE
   rolls that square before the board fills). A row with one chip pays about 27% of the time, but
   that value is earned by three chips, so a single chip is credited a third of it (≈0.09–0.10 of
   the row) — which also matches the average of ~4.7 points a chip earns over a match. */
const K2=0.75,K1=0.10,POOL_SURVIVAL=0.75;
/* One pass over the 64 rows: each player's row threats and every open white pair. */
function scan(s,reach){
  const tl=s.board.tile_lookup,pot={},pools=[];for(const p of s.players)pot[p.player_id]=0;
  for(const line of lines()){
    let whites=0,colors=0,owner=null,mixed=false;const blanks=[];
    for(const id of line.tile_ids){const o=tl[id].occupant;
      if(!o)blanks.push(id);else if(o.face==='white')whites++;
      else{colors++;if(owner===null)owner=o.player_id;else if(owner!==o.player_id)mixed=true;}}
    if(!blanks.length||mixed||(whites&&colors))continue;
    if(whites===2)pools.push({tile:blanks[0],sum:line.line_sum,line_id:line.line_id});
    else if(colors===2)pot[owner]+=K2*line.line_sum*reach(blanks[0]);
    else if(colors===1)pot[owner]+=K1*line.line_sum*reach(blanks[0])*reach(blanks[1]);
  }
  return {pot,pools};
}
function makeContext(s,me,personaIn,mem,diff){
  let persona={...personaIn};
  const ids=s.players.map(p=>p.player_id),n=ids.length,opp=ids.filter(id=>id!==me);
  const open=Object.values(s.board.tile_lookup).filter(t=>!t.occupant).length,phase=1-open/72;
  const rollsLeft=Math.max(1,open/1.35),turnsLeft=Math.max(1,rollsLeft/n),acc=E.rollAccess();
  const reach=tid=>1-Math.pow(1-acc[tid],rollsLeft);      // chance some roll opens this square before the end
  const {pot}=scan(s,reach),ef={};for(const id of ids)ef[id]=s.score[id]+pot[id];
  const S=(6+40*(open/72))*(persona.sharp||1);
  const best=Math.max(...opp.map(id=>ef[id]));
  const winChance=1/(1+Math.exp(-1.6*(ef[me]-best)/S));
  const rank=1+opp.filter(id=>ef[id]>ef[me]).length;
  const trail=mem.trail||[],momentum=trail.length>=4?trail[trail.length-4].rank-trail[trail.length-1].rank:0;   // + = climbing
  /* The Strategist re-reads the table every turn and slides between ally and rival. */
  let stance=null;
  if(persona.adaptive){
    stance=phase<0.35?0.25:phase<0.7?0.5:(rank===1?0.9:winChance>0.2?0.75:0.35);
    if(momentum<0)stance=Math.max(0.2,stance-0.1);
    persona={...persona,rivalry:lerp(0.55,1.05,stance),block:lerp(0.6,1.05,stance),focus:lerp(0.35,0.8,stance),invest:lerp(0.35,0.05,stance),pool:lerp(0.4,-0.3,stance)};
  }
  const close={};for(const id of opp)close[id]=Math.exp(-0.5*Math.pow((ef[id]-ef[me])/S,2));
  /* Who must I actually beat? While first place is in play: the strongest opponent still in
     contention. If first place is realistically gone, play for placing: the runaway leader stops
     mattering and the nearest rival in the standings becomes the one to beat. */
  const placementMode=winChance<persona.placement&&phase>0.25;
  let key=null,keyScore=-Infinity;
  const contenders=placementMode?[]:opp.filter(id=>close[id]>=0.5);
  if(contenders.length)for(const id of contenders){if(ef[id]>keyScore){keyScore=ef[id];key=id;}}
  else for(const id of opp){const t=close[id]*(ef[id]>ef[me]?1.3:1);if(t>keyScore){keyScore=t;key=id;}}
  /* The Pragmatist keeps one alliance of convenience and reviews it every turn. */
  let ally=null;
  if(persona.ally){let bestA=0.15;for(const id of opp){if(id===key)continue;const a=effectiveTrust(mem,id)+0.5*(1-close[id]);if(a>bestA){bestA=a;ally=id;}}}
  const w={},trust={};
  for(const id of opp){
    const t=trust[id]=effectiveTrust(mem,id);
    const rel=Math.max(persona.floor,close[id]);
    let adj=clamp(1-persona.reciprocity*0.75*t,0.2,1.8)+persona.grudge*0.5*Math.max(0,-t);
    if(id===ally)adj*=0.5;
    let weight=persona.rivalry*(id===key?1+0.3*phase*phase:1)*(persona.focus*(id===key?1:0)+(1-persona.focus)*rel)*adj;
    if(placementMode&&ef[id]-ef[me]>1.5*S)weight*=0.4;                 // uncatchable: their points no longer cost me a place
    w[id]=weight;
  }
  let invest=persona.invest*Math.min(1,turnsLeft/6);
  if(persona.ally&&momentum<0)invest*=1.5;                             // slipping → more open to deals
  if(persona.ally&&rank===1)for(const id of opp)w[id]*=1.12;           // ahead → protect the lead
  return {me,ids,opp,n,persona,diff,mem,w,trust,key,ally,stance,placementMode,winChance,rank,phase,open,reach,acc,
    block:persona.block*diff.sight,invest,poolLike:persona.pool,order:[...ids.slice(ids.indexOf(me)+1),...ids.slice(0,ids.indexOf(me)+1)]};
}
function utility(s,ctx){
  const {pot,pools}=scan(s,ctx.reach),me=ctx.me;
  let u=s.score[me]+0.5*pot[me];                    // points in hand count double an unfinished row (tuned by simulation)
  for(const id of ctx.opp)u-=ctx.w[id]*(s.score[id]+ctx.block*pot[id]);
  if(ctx.diff.pools)for(const pool of pools){
    /* Who lands the finishing roll first? Seats after me roll before I do again. */
    const h=ctx.acc[pool.tile],q=1-h,denom=1-Math.pow(q,ctx.n);let share=0;
    ctx.order.forEach((id,k)=>{const p=Math.pow(q,k)*h/denom;share+=id===me?p:-ctx.w[id]*p;});
    u+=POOL_SURVIVAL*pool.sum*share+ctx.poolLike*0.06*pool.sum;
  }
  return u;
}
/* What a placement means to the table, read from the position BEFORE it. */
function tagMove(s,m,name){
  const tl=s.board.tile_lookup,me=s.active_player_id,tags=[];
  if(m.completes_white_row)tags.push({type:'white_row',pts:m.immediate_score_delta[me]});
  if(m.placement_face==='white'){for(const l of m.completes_lines)tags.push({type:'share',with:l.owner,pts:m.immediate_score_delta[l.owner]});}
  else{
    if(m.completes_lines.length)tags.push({type:'score',pts:m.immediate_score_delta[me]});
    for(const line of E.linesThrough(s.board,m.tile_id)){
      const others=line.tile_ids.filter(t=>t!==m.tile_id).map(t=>tl[t].occupant);
      if(others.every(o=>o&&o.face==='color')&&others[0].player_id===others[1].player_id&&others[0].player_id!==me)tags.push({type:'block',target:others[0].player_id,pts:line.line_sum});
      else if(others.every(o=>o&&o.face==='white'))tags.push({type:'spoil',pts:line.line_sum});
    }
  }
  return tags;
}
function describe(s,tags){
  const nm=id=>s.players.find(p=>p.player_id===id)?.display_name||id,parts=[];
  for(const t of tags){
    if(t.type==='white_row')parts.push(`completed a white row for ${t.pts}`);
    else if(t.type==='share')parts.push(`shared a row with ${nm(t.with)} (+${t.pts} to ${nm(t.with)})`);
    else if(t.type==='score')parts.push(`scored ${t.pts}`);
    else if(t.type==='block')parts.push(`blocked ${nm(t.target)}'s row`);
    else if(t.type==='spoil')parts.push('closed off a white row');
  }
  return parts.length?parts.join(' · '):'built position';
}

/* ---------------- choosing a turn ---------------- */
function resolvePersona(p){return typeof p==='string'?(PERSONAS[p]||PERSONAS.pragmatist):(p&&p.rivalry!=null?p:PERSONAS.pragmatist);}
function choose(view,opts={}){
  const s=view;if(!s||s.status!=='active'||!s.legal_moves||!s.legal_moves.length)return null;
  const me=s.active_player_id,rand=opts.rand||Math.random;
  const persona=resolvePersona(opts.persona),diff=DIFFICULTY[opts.difficulty]||DIFFICULTY.normal;
  const mem=opts.memory||newMemory(s,me),ctx=makeContext(s,me,persona,mem,diff),base=utility(s,ctx);
  const cands=[];
  const rate=(moves,after,tags)=>{
    let u=utility(after,ctx)-base;
    for(const t of tags)if(t.type==='share'&&mem.rel[t.with])u+=ctx.invest*reliability(mem.rel[t.with])*t.pts;
    cands.push({moves,u,tags,whiteRow:tags.some(t=>t.type==='white_row')});
  };
  for(const first of s.legal_moves){
    const t1=tagMove(s,first),a=place(fork(s),first);
    rate([first],a,t1);
    if(s.meta.split||first.path!=='split_first')continue;
    const color=s.board.tile_lookup[first.tile_id].sector_color==='red'?'black':'red';
    a.meta.split={first_tile:first.tile_id,remaining_color:color,remaining_value:color==='red'?s.dice.red:s.dice.black};
    for(const second of E.generateLegalMoves(a))rate([first,second],place(fork(a),second),t1.concat(tagMove(a,second)));
  }
  cands.sort((x,y)=>y.u-x.u);
  let pool=cands.filter(c=>c.u>=cands[0].u-diff.margin).slice(0,diff.top);
  /* Every difficulty recognises a white-row finish: when the best line of play contains one,
     looser picking may vary the rest of the turn but never drops the white row. */
  if(cands[0].whiteRow)pool=pool.filter(c=>c.whiteRow);
  const pick=pool[Math.floor(rand()*pool.length)]||cands[0];
  mem.stance=ctx.stance;mem.ally=ctx.ally;
  mem.last={turn:s.turn_number,key:ctx.key,placement:ctx.placementMode,win:Number(ctx.winChance.toFixed(2))};
  return {actions:pick.moves.map(m=>({type:'place',tile_id:m.tile_id,face:m.placement_face})),
    tags:pick.tags,reason:describe(s,pick.tags),estimated_advantage:Number(pick.u.toFixed(2)),candidates_considered:cands.length,
    read:{key_rival:ctx.key,ally:ctx.ally,stance:ctx.stance,placement_mode:ctx.placementMode,win_chance:Number(ctx.winChance.toFixed(2)),weights:ctx.w}};
}
/* A view the AI may be given by a local driver: same object, minus the dice stream. */
function safeView(state){return {...state,meta:{...state.meta,prng_state:undefined,random_seed:undefined}};}
/* Optional player hint: a sound, even-handed suggestion with a one-line reason. */
function hint(view){
  const plan=choose(view,{persona:{...PERSONAS.pragmatist,ally:false},difficulty:'hard',rand:()=>0});
  if(!plan)return null;
  const t=plan.tags[0];
  const why=!t?'Builds toward a row of your own.':t.type==='white_row'?`Finishes a white row for ${t.pts}.`:t.type==='score'?`Completes your row for ${t.pts}.`:
    t.type==='share'?'Shares a row: you score your square, they score theirs.':t.type==='block'?'Takes a square a rival needs.':'Closes off an open white row.';
  return {actions:plan.actions,why};
}

/* ---------------- driving a match (one code path for the app, the server and the tests) ---------------- */
/* Apply one validated action and let every AI memory see what happened. Returns the new log events. */
function act(state,pid,action){
  const mark=state.history.length;
  E.applyAction(state,pid,action);
  const fresh=state.history.slice(mark);
  for(const ev of fresh)if(ev.event_type==='move_resolved')observe(state,ev);
  return fresh;
}
/* Plan the active seat's whole turn. A human seat on auto-play (turn timer) gets a throwaway memory. */
function plan(state,opts={}){
  const p=state.players.find(q=>q.player_id===state.active_player_id);
  ensureMemory(state);
  return choose(safeView(state),{persona:opts.persona||p.persona||'pragmatist',difficulty:opts.difficulty||state.ai_difficulty||'normal',
    memory:state.ai_memory[p.player_id]||newMemory(state,p.player_id),rand:opts.rand});
}
/* Play ONE chip of the plan (the UI and server pause between chips). cursor is any empty object kept by the caller. */
function step(state,cursor,opts){
  const pid=state.active_player_id,turn=state.turn_number;
  if(!cursor.plan||cursor.turn!==turn||cursor.pid!==pid){cursor.plan=plan(state,opts);cursor.i=0;cursor.turn=turn;cursor.pid=pid;}
  const a=cursor.plan&&cursor.plan.actions[cursor.i];let events;
  if(a&&state.legal_moves.some(m=>m.tile_id===a.tile_id&&m.placement_face===a.face)){events=act(state,pid,a);cursor.i++;}
  else if(state.meta.split){events=act(state,pid,{type:'end_turn'});}
  else{const m=state.legal_moves[0];events=act(state,pid,{type:'place',tile_id:m.tile_id,face:m.placement_face});cursor.i=99;}   // legal fallback
  const mine=()=>state.status==='active'&&state.turn_number===turn&&state.active_player_id===pid;
  if(mine()&&state.meta.split&&cursor.i>=cursor.plan.actions.length)events=events.concat(act(state,pid,{type:'end_turn'}));
  return {done:!mine(),events,plan:cursor.plan};
}
function playTurn(state,opts){const cursor={};let r;do{r=step(state,cursor,opts);}while(!r.done);return r;}

return {PERSONAS,PERSONA_KEYS,DIFFICULTY,newMemory,ensureMemory,observe,effectiveTrust,disposition,exportCarry,choose,hint,safeView,describe,
  act,plan,step,playTurn,_internals:{makeContext,utility,scan,fork,place,tagMove}};
});
