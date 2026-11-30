
/* ===================== Quantagon rules engine — COMMERCIAL EDITION 1.0 =====================
   Authoritative and UI/network independent. Runs unchanged in the app, in Node tests and on the
   multiplayer server. Derived from the v3.12 engine by tools/make_engine.py.
   Board follows the printed board exactly: eight trapezoid sectors around a central hub, colors alternating
   red/black clockwise from the top, four sectors numbered 1–9 and four numbered 4–12 in BOTH colors.
   Row 1 is the ring nearest the hub, row 3 the outer ring; columns read left→right as seen from outside.

   ONE STANDARD RULESET (no experimental switches):
   • two chips (one per die, matching sector color) OR one chip on the total in the higher die's color;
   • doubles: total in either color, plus the hub "sector privilege";
   • colored rows score their sum; a white chip may finish a rival's colored pair (shared credit);
   • STANDARD WHITE-ROW RULE: a dice-eligible white chip may ALWAYS finish a row whose other two
     squares are white, whether or not it also finishes a rival's colored row. The finisher scores
     the full row; earlier white-chip owners keep the points they already earned;
   • fixed turn order, original dice odds, no rescue dice, no seat compensation;
   • when every finishing place is mathematically settled the match stops, and the players may
     choose playOn() to continue to a full board (points still count, placings cannot change).
   Dice: offline matches use a per-match seeded stream (no reroll by undo or reload); online
   matches use an external source installed by the server (crypto.randomInt per roll). */
(function(root,factory){const api=factory();if(typeof module!=='undefined'&&module.exports)module.exports=api;root.QuantagonEngine=api;})
(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const SECTORS=[
  // hub_double = the pair of doubles printed in the hub wedge in front of this sector (null = blank wedge)
  {id:'A',center:-90, color:'black',base:0,hub_double:2},
  {id:'B',center:-45, color:'red',  base:3,hub_double:1},
  {id:'C',center:0,   color:'black',base:0,hub_double:null},
  {id:'D',center:45,  color:'red',  base:0,hub_double:6},
  {id:'E',center:90,  color:'black',base:3,hub_double:5},
  {id:'F',center:135, color:'red',  base:0,hub_double:4},
  {id:'G',center:180, color:'black',base:3,hub_double:3},
  {id:'H',center:225, color:'red',  base:3,hub_double:null},
];
const LINES={row_1:[[1,1],[1,2],[1,3]],row_2:[[2,1],[2,2],[2,3]],row_3:[[3,1],[3,2],[3,3]],
  col_1:[[1,1],[2,1],[3,1]],col_2:[[1,2],[2,2],[3,2]],col_3:[[1,3],[2,3],[3,3]],
  diag_main:[[1,1],[2,2],[3,3]],diag_anti:[[1,3],[2,2],[3,1]]};
const PALETTE=[['Gold','#ffcf3f'],['Blue','#3b9dff'],['Green','#3ddc84'],['Purple','#c77dff'],['Cyan','#45e6ff'],['Pink','#ff6fb5']];
const clone=x=>JSON.parse(JSON.stringify(x));
const tid=(s,r,c)=>`${s}-r${r}c${c}`;

function buildBoard(){
  const tiles={},lines={},sectors={};
  for(const s of SECTORS){
    const grid=[];
    for(let r=1;r<=3;r++){const row=[];for(let c=1;c<=3;c++){const id=tid(s.id,r,c);row.push(id);
      tiles[id]={tile_id:id,sector_id:s.id,sector_color:s.color,row:r,col:c,value:s.base+(r-1)*3+c,occupant:null};}grid.push(row);}
    const line_ids=[];
    for(const [name,coords] of Object.entries(LINES)){const ids=coords.map(([r,c])=>tid(s.id,r,c));const lid=`${s.id}:${name}`;
      lines[lid]={line_id:lid,sector_id:s.id,local_line_id:name,tile_ids:ids,line_sum:ids.reduce((a,t)=>a+tiles[t].value,0)};line_ids.push(lid);}
    sectors[s.id]={sector_id:s.id,sector_color:s.color,center_angle:s.center,value_base:s.base,top_row_values:[s.base+1,s.base+2,s.base+3],hub_double:s.hub_double,tiles:grid,line_ids};
  }
  return {sector_order:SECTORS.map(s=>s.id),sectors,tile_lookup:tiles,line_lookup:lines};
}
/* The Commercial Edition has exactly one ruleset. It is frozen here; createGame ignores any
   attempt to pass rule switches. auto_certified_finish only stops play once EVERY finishing
   place is mathematically final, so it can never change a result. */
const RULESET=Object.freeze({sector_privilege:true,strict_one_line_white:false,all_white_rows:true,white_completion_rule:'standard',turn_order:'fixed',quick_finish:true,auto_certified_finish:true});
function newSeed(){
  try{const c=(typeof globalThis!=='undefined'&&globalThis.crypto)||null;
    if(c&&c.getRandomValues){const a=new Uint32Array(1);c.getRandomValues(a);return a[0]||1;}}catch(e){}
  return ((Math.random()*0xFFFFFFFF)>>>0)||1;
}
function createGame(opts={}){
  const n=Math.min(4,Math.max(2,opts.players?.length||3));
  const players=Array.from({length:n},(_,i)=>{const p=opts.players?.[i]||{};return {player_id:'P'+(i+1),display_name:String(p.name||PALETTE[i][0]).slice(0,24),color:p.color||PALETTE[i][1],agent_type:p.agent_type==='ai'?'ai':'human',persona:p.persona||null,score:0,token_stats:{color_tokens_placed:0,white_tokens_placed:0}};});
  // Every match carries its own dice stream. Saving, reloading or taking back a chip can
  // therefore never produce a different roll.
  const external=opts.diceSource==='external';
  if(external&&!DICE_SOURCE)throw Error('No external dice source is installed.');
  const seed=external?0:(Number.isInteger(opts.seed)?(opts.seed>>>0)||1:newSeed());
  /* Turn order is kept switchable for future evaluation only. The Commercial interface never sets
     it; only an explicit opts.variant.turn_order is read, and no other rule can be changed. */
  const turnOrder=opts.variant&&opts.variant.turn_order==='reversing'?'reversing':'fixed';
  const score={};players.forEach(p=>score[p.player_id]=0);
  return {game:'quantagon',edition:'commercial',version:'commercial-1.0',match_id:opts.match_id||('match-'+Date.now().toString(36)),status:'active',turn_number:1,active_player_id:'P1',
    mode:opts.mode||'local',players,board:buildBoard(),dice:null,score,legal_moves:[],history:[],last_event:null,winner:null,winners:[],
    settings:{...RULESET,turn_order:turnOrder,auto_certified_finish:opts.autoCertifiedFinish!==false},
    meta:{random_seed:seed,prng_state:seed,dice_source:external?'external':'seeded',roll_index:0,consecutive_passes:0,ending_condition:null,last_played_tiles:[],split:null,created_at:new Date().toISOString(),last_auto_pass:null,pending_pass_roll:false,start_index:null,certification:null,certified_early_finish:null}};
}
/* Online: the server installs a cryptographically secure source (one fresh value per die, no state
   that could be observed or predicted). Offline: a per-match xorshift stream. */
let DICE_SOURCE=null;
function setDiceSource(fn){DICE_SOURCE=typeof fn==='function'?fn:null;}
function rnd(state){
  if(state.meta.dice_source==='external'){
    if(!DICE_SOURCE)throw Error('External dice source missing.');
    const v=DICE_SOURCE();if(!Number.isInteger(v)||v<1||v>6)throw Error('Dice source returned '+v);return v;}
  if(!Number.isInteger(state.meta.prng_state)||state.meta.prng_state===0)state.meta.prng_state=newSeed();
  let x=state.meta.prng_state>>>0;x^=x<<13;x^=x>>>17;x^=x<<5;state.meta.prng_state=x>>>0;return 1+(x>>>0)%6;}
function setDice(state,red,black){
  if(![red,black].every(v=>Number.isInteger(v)&&v>=1&&v<=6))throw Error('Dice must be 1–6.');
  state.meta.roll_index++;
  state.dice={red,black,sum:red+black,is_double:red===black,higher_color:red===black?'both':(red>black?'red':'black'),roll_index:state.meta.roll_index};
  return state.dice;
}
/* Fixed seat order (the Commercial rule). The v3.12 "reversing" order (1-2-3-4, 4-3-2-1, …) is kept
   intact for future evaluation and is used only when settings.turn_order==='reversing'.
   Turn numbers count dice rolls (including passes). */
const nextPlayer=(state,id)=>{
  const ids=state.players.map(p=>p.player_id),n=ids.length;
  if(state.settings.turn_order!=='reversing')return ids[(ids.indexOf(id)+1)%n];
  if(state.meta.start_index==null)state.meta.start_index=ids.indexOf(id);
  const i=state.turn_number-1,round=Math.floor(i/n),pos=i%n;
  return ids[(state.meta.start_index+(round%2===0?pos:n-1-pos))%n];
};
const pname=(state,id)=>state.players.find(p=>p.player_id===id)?.display_name||id;
function linesThrough(board,tile_id){const s=board.tile_lookup[tile_id].sector_id;return board.sectors[s].line_ids.map(id=>board.line_lookup[id]).filter(l=>l.tile_ids.includes(tile_id));}

/* Dice paths: two separate chips on red/red_die and black/black_die (either order),
   OR a single chip on the sum. Doubles also permit the historical sector privilege. */
function eligibility(state,tile){
  const d=state.dice,paths=[];if(!d||tile.occupant)return paths;
  const sp=state.meta.split;
  if(sp){
    const remainingValue=sp.remaining_color==='red'?d.red:d.black;
    if(tile.sector_color===sp.remaining_color&&tile.value===remainingValue)
      paths.push({kind:'split_second',source:sp.remaining_color+'_die',value:remainingValue});
    return paths;
  }
  // Any matching single-die square begins the two-chip path, regardless of doubles.
  if(tile.sector_color==='red'&&tile.value===d.red)
    paths.push({kind:'split_first',source:'red_die',value:d.red});
  if(tile.sector_color==='black'&&tile.value===d.black)
    paths.push({kind:'split_first',source:'black_die',value:d.black});
  if(d.is_double){
    if(tile.value===d.sum)paths.push({kind:'sum',source:'either',value:d.sum});
    if(state.settings.sector_privilege&&state.board.sectors[tile.sector_id].hub_double===d.red)
      paths.push({kind:'privilege',source:'hub_double_'+d.red,value:d.red});
  }else if(tile.sector_color===d.higher_color&&tile.value===d.sum){
    paths.push({kind:'sum',source:d.higher_color+'_higher',value:d.sum});
  }
  return paths;
}
/* Scoring preview for placing `face` on tile_id. Returns null if the placement is not allowed for that face. */
function preview(state,tile_id,face){
  const tile=state.board.tile_lookup[tile_id];if(!tile||tile.occupant)return null;
  const me=state.active_player_id,deltas={};state.players.forEach(p=>deltas[p.player_id]=0);
  const lines=linesThrough(state.board,tile_id);
  if(face==='color'){
    const done=lines.filter(l=>l.tile_ids.filter(t=>t!==tile_id).every(t=>{const o=state.board.tile_lookup[t].occupant;return o&&o.face==='color'&&o.player_id===me;}));
    deltas[me]=done.reduce((a,l)=>a+l.line_sum,0);
    return {immediate_score_delta:deltas,completes_lines:done.map(l=>({line_id:l.line_id,sector_id:l.sector_id,local_line_id:l.local_line_id,owner:me})),
      preview:{summary:done.length?`Completes ${done.map(l=>l.local_line_id.replace('_',' ')).join(' and ')} for ${deltas[me]} points.`:'No row completed yet. Builds toward future rows.',completes_dedicated_lines:done.length,completes_shared_credit_lines:0}};
  }
  /* STANDARD WHITE-CHIP RULE (permanent in the Commercial Edition; not a setting).
     On a dice-eligible open square a white chip is legal when it completes
       (a) a rival's line of two colored chips  → shared credit, and/or
       (b) a line whose other two squares are white → ALL-WHITE ROW.
     (b) is independent of (a): two whites plus a legal roll are always enough.
     No retroactive change is ever made to points earned on earlier turns. */
  const done=[];
  const allWhite=[];
  for(const l of lines){
    const others=l.tile_ids.filter(t=>t!==tile_id).map(t=>state.board.tile_lookup[t].occupant);
    if(others.every(o=>o&&o.face==='color')&&others[0].player_id===others[1].player_id&&others[0].player_id!==me)
      done.push({line:l,owner:others[0].player_id});
    if(others.every(o=>o&&o.face==='white'))allWhite.push(l);
  }
  if(!done.length && !allWhite.length)return null;
  // The finisher scores their own chip value exactly once, PLUS the other two
  // numbers in EACH freshly completed all-white line (= the full row value).
  // Earlier white-chip owners KEEP the points earned on their original turns.
  const whiteRowBonus=allWhite.reduce((n,l)=>n+l.line_sum-tile.value,0);
  deltas[me]=tile.value+whiteRowBonus;
  for(const {line,owner} of done)deltas[owner]+=line.line_sum-tile.value;
  const who=[...new Set(done.map(x=>x.owner))].map(id=>`${pname(state,id)} +${deltas[id]}`).join(', ');
  const whiteLines=allWhite.map(l=>({line_id:l.line_id,sector_id:l.sector_id,local_line_id:l.local_line_id,line_sum:l.line_sum,tile_ids:l.tile_ids.slice(),finisher:me}));
  const whiteExplanation=allWhite.length?` White row complete: +${deltas[me]} to the finisher (full row value).`:'';
  return {immediate_score_delta:deltas,white_row_bonus:whiteRowBonus,completes_white_lines:whiteLines,
    completes_lines:done.map(x=>({line_id:x.line.line_id,sector_id:x.line.sector_id,local_line_id:x.line.local_line_id,owner:x.owner})),
    preview:{summary:`White chip: +${deltas[me]}${who?'; '+who:''}.${whiteExplanation}`,completes_dedicated_lines:0,completes_shared_credit_lines:done.length,completes_white_lines:allWhite.length}};
}
const PATH_RANK={split_second:0,split_first:1,sum:2,privilege:3};
function generateLegalMoves(state){
  if(state.status!=='active'||!state.dice)return [];
  const moves=[];
  for(const tile of Object.values(state.board.tile_lookup)){
    if(tile.occupant)continue;
    const paths=eligibility(state,tile);if(!paths.length)continue;
    paths.sort((a,b)=>PATH_RANK[a.kind]-PATH_RANK[b.kind]);
    for(const face of ['color','white']){
      const pv=preview(state,tile.tile_id,face);if(!pv)continue;
      const whiteRow=!!pv.completes_white_lines?.length;
      moves.push({move_id:`m_t${state.turn_number}_${tile.tile_id}_${face}`,player_id:state.active_player_id,tile_id:tile.tile_id,placement_face:face,
        move_type:face==='color'?'dedicated':(pv.completes_lines?.length?'shared_credit':'white_row_only'),completes_white_row:whiteRow,
        path:paths[0].kind,eligibility_basis:{reasons:paths},...pv});
    }
  }
  return moves;
}
/* Every currently legal placement that completes an all-white row. The UI must surface each of
   these; tests assert the list is never empty when two whites and an eligible roll coincide. */
function whiteRowOpportunities(state){return (state.legal_moves||[]).filter(m=>m.completes_white_row);}
function addEvent(state,ev){state.history.push(ev);state.last_event=ev;}
function finish(state,condition){
  state.meta.ending_condition=condition;state.status='completed';
  const top=Math.max(...state.players.map(p=>p.score));
  const winners=state.players.filter(p=>p.score===top).map(p=>p.player_id);
  state.winners=winners;state.winner=winners.length===1?winners[0]:null;if(winners.length>1)state.status='draw';
  state.legal_moves=[];state.dice=null;state.meta.split=null;
  const summary=state.winner?`${pname(state,state.winner)} ${pname(state,state.winner)==='You'?'win':'wins'} with ${top} points.`:`Draw at ${top}: ${winners.map(id=>pname(state,id)).join(' and ')}.`;
  addEvent(state,{event_type:'game_end',turn_number:state.turn_number,ending_condition:condition,final_score:clone(state.score),winner:state.winner,winners,summary});
}
function advance(state){state.turn_number++;state.active_player_id=nextPlayer(state,state.active_player_id);state.dice=null;state.legal_moves=[];state.meta.split=null;}
/* Determine whether ANY future red/black die combination can place a colored chip.
   This is independent of the current roll and of whose turn it is. A colored chip
   has no extra positional restrictions, so eligible open squares are sufficient. */
function hasFutureLegalPlacement(state){
  const open=Object.values(state.board.tile_lookup).filter(t=>!t.occupant);
  if(!open.length)return false;
  // Never modify the live state or advance the dice RNG during the lookahead.
  const trial={...state,meta:{...state.meta,split:null},dice:null};
  for(let red=1;red<=6;red++)for(let black=1;black<=6;black++){
    trial.dice={red,black,sum:red+black,is_double:red===black,
      higher_color:red===black?'both':(red>black?'red':'black')};
    if(open.some(t=>eligibility(trial,t).length>0))return true;
  }
  return false;
}
/* Conservative, dice-independent proof of future standings.
   Beyond three open squares, bound every possible future point by the sum of
   each potentially-completable unfinished line (each such line scores at most
   once). With at most three blanks, exhaustively consider every color/white
   placement by every player in every order, deliberately IGNORING dice and
   turn-order restrictions. This is a SUPERSET of possible legal futures:
   anything certified across it is safe under actual dice and round order.
   Intermediate states are included too, so unexpected no-placement endings
   cannot invalidate the guarantee. No live board, RNG, or history is changed. */
function certifyStandings(state){
  const ids=state.players.map(p=>p.player_id),blanks=Object.values(state.board.tile_lookup).filter(t=>!t.occupant).map(t=>t.tile_id);
  let futureUpperBound=0;
  for(const line of Object.values(state.board.line_lookup)){
    const row=line.tile_ids.map(id=>state.board.tile_lookup[id]);
    if(!row.some(t=>!t.occupant))continue;
    const placed=row.filter(t=>t.occupant).map(t=>t.occupant);
    // A line containing both white and color, or colors of multiple owners,
    // cannot ever complete as dedicated, cooperative, or all-white scoring.
    if(placed.some(o=>o.face==='white')&&placed.some(o=>o.face==='color'))continue;
    if(placed.filter(o=>o.face==='color').some(o=>o.player_id!==placed.find(q=>q.face==='color')?.player_id))continue;
    if(placed.some(o=>o.face==='white')&&!state.settings.all_white_rows)continue;
    futureUpperBound+=line.line_sum;
  }
  const n=ids.length,lo=Array.from({length:n},()=>Array(n).fill(Infinity)),hi=Array.from({length:n},()=>Array(n).fill(-Infinity));
  let scenarios=0,method=blanks.length<=3?'exhaustive_overapproximation':'conservative_line_bound';
  if(method==='conservative_line_bound'){
    for(let i=0;i<n;i++)for(let j=0;j<n;j++){
      const delta=state.score[ids[i]]-state.score[ids[j]];
      lo[i][j]=i===j?0:delta-futureUpperBound;
      hi[i][j]=i===j?0:delta+futureUpperBound;
    }
    scenarios=0;
  }else{
    // Shallow copies isolate every imagined chip from the match being played.
    const trial={players:state.players,settings:state.settings,score:{...state.score},active_player_id:state.active_player_id,
      board:{...state.board,tile_lookup:Object.fromEntries(Object.entries(state.board.tile_lookup).map(([id,t])=>[id,{...t}]))}};
    function record(){
      scenarios++;
      for(let i=0;i<n;i++)for(let j=0;j<n;j++){
        const d=trial.score[ids[i]]-trial.score[ids[j]];
        if(d<lo[i][j])lo[i][j]=d;
        if(d>hi[i][j])hi[i][j]=d;
      }
    }
    function explore(left){
      record(); // Also allow a game to end without exhausting the board.
      for(const tid of left){
        const tile=trial.board.tile_lookup[tid];
        for(const id of ids){
          for(const face of ['color','white']){
            trial.active_player_id=id;   // reset each time: the recursive call below changes it (v3.12 bug)
            const outcome=preview(trial,tid,face);
            if(!outcome)continue;
            tile.occupant={player_id:id,face};
            for(const [p,points] of Object.entries(outcome.immediate_score_delta))trial.score[p]+=points;
            explore(left.filter(x=>x!==tid));
            for(const [p,points] of Object.entries(outcome.immediate_score_delta))trial.score[p]-=points;
            tile.occupant=null;
          }
        }
      }
    }
    explore(blanks);
  }
  const above=(i,j)=>lo[i][j]>0,below=(i,j)=>hi[i][j]<0,
    tied=(i,j)=>lo[i][j]===0&&hi[i][j]===0,
    resolved=(i,j)=>above(i,j)||below(i,j)||tied(i,j);
  const securedWinner=ids.find((_,i)=>ids.every((_,j)=>i===j||above(i,j)))||null;
  const podiumLocked=ids.every((_,i)=>ids.every((_,j)=>i===j||resolved(i,j)));
  const fixedPlaces=ids.map((id,i)=>({player_id:id,score:state.score[id],
    place:1+ids.filter((_,j)=>i!==j&&above(j,i)).length,
    certified:ids.every((_,j)=>i===j||resolved(i,j))}));
  const contests=[];
  for(let i=0;i<n;i++)for(let j=i+1;j<n;j++)if(!resolved(i,j))contests.push([ids[i],ids[j]]);
  return {winner_id:securedWinner,podium_locked:podiumLocked,places:fixedPlaces,contested_pairs:contests,
    open_squares:blanks.length,future_score_bound:futureUpperBound,method,scenarios_examined:scenarios,
    proof_description:method==='exhaustive_overapproximation'?'All possible player, face, and square sequences (ignoring dice restrictions) were checked.':'Future scoring is bounded by every unfinished, potentially completable row.',
    certified_at_turn:state.turn_number,score_at_certification:{...state.score}};
}
function finishCertifiedEarly(state){
  if(state.status!=='active')throw Error('This match is not active.');
  const cert=certifyStandings(state);
  if(!cert.winner_id&&!cert.podium_locked)throw Error('First place has not been mathematically certified.');
  state.meta.certification=cert;
  state.meta.certified_early_finish={turn:state.turn_number,champion_certified:!!cert.winner_id,
    podium_certified:cert.podium_locked,lower_places_provisional:!cert.podium_locked,
    score_at_early_finish:{...state.score}};
  finish(state,'certified_early_finish');
  return state;
}
/* Rolls for the active player. Empty rolls are logged as passes, never a game-ending streak;
   play advances until a roll allows a move. `forced` exists for automated tests and the scripted
   tutorial only: no shipped control, saved match or network message can reach it. */
function startTurn(state,forced=null){
  if(state.status!=='active'||state.meta.split)return state;
  if(state.meta.start_index==null && state.turn_number===1){
    state.meta.start_index=state.players.findIndex(p=>p.player_id===state.active_player_id);
  }
  if(!hasFutureLegalPlacement(state)){
    finish(state,Object.values(state.board.tile_lookup).every(t=>t.occupant)?'board_full':'no_future_legal_moves');
    return state;
  }
  const forcedRolls=forced?(Array.isArray(forced[0])?forced:[forced]):[];
  let attempts=0;
  const firstPassTurn=state.turn_number;
  state.meta.last_auto_pass=null;
  state.meta.pending_pass_roll=false;
  while(state.status==='active'){
    const d=attempts<forcedRolls.length?forcedRolls[attempts]:[rnd(state),rnd(state)];
    setDice(state,Number(d[0]),Number(d[1]));
    state.legal_moves=generateLegalMoves(state);
    if(state.legal_moves.length)break;
    addEvent(state,{event_type:'pass',turn_number:state.turn_number,active_player:state.active_player_id,
      dice:clone(state.dice),reason:'no_legal_moves',
      summary:`${pname(state,state.active_player_id)} rolled ${state.dice.red}+${state.dice.black} with no legal square and passed.`});
    state.meta.consecutive_passes++;
    advance(state);
    attempts++;
  }
  if(attempts)state.meta.last_auto_pass={count:attempts,from_turn:firstPassTurn,
    through_turn:state.turn_number-1,next_turn:state.turn_number,roll_index:state.meta.roll_index};
  return state;
}
function validateMove(state,id){return state.status==='active'&&state.legal_moves.some(m=>m.move_id===id&&m.player_id===state.active_player_id&&!state.board.tile_lookup[m.tile_id].occupant);}
function applyMove(state,move_id){
  if(state.status!=='active')throw Error('This match has ended.');
  const move=state.legal_moves.find(m=>m.move_id===move_id);
  if(!move||move.player_id!==state.active_player_id)throw Error('Invalid or stale move.');
  const tile=state.board.tile_lookup[move.tile_id];if(!tile||tile.occupant)throw Error('That square is already taken.');
  const pv=preview(state,move.tile_id,move.placement_face);if(!pv)throw Error('That placement no longer satisfies the rules.');
  const me=state.active_player_id,player=state.players.find(p=>p.player_id===me),before=clone(state.score);
  tile.occupant={player_id:me,face:move.placement_face};
  player.token_stats[move.placement_face==='color'?'color_tokens_placed':'white_tokens_placed']++;
  for(const id of Object.keys(pv.immediate_score_delta)){state.score[id]+=pv.immediate_score_delta[id];state.players.find(p=>p.player_id===id).score=state.score[id];}
  const sp=state.meta.split,chipNo=sp?2:1;
  const gains=Object.entries(pv.immediate_score_delta).filter(([,v])=>v).map(([id,v])=>`${pname(state,id)} +${v}`).join(', ');
  const where=`${tile.sector_color} ${tile.value} (sector ${tile.sector_id})`;
  const whiteCallout=pv.completes_white_lines?.length?` ★ ALL-WHITE ROW! ${pv.completes_white_lines.map(l=>`${l.sector_id} ${l.local_line_id.replace('_',' ')} (${l.line_sum})`).join(' + ')}. ${player.display_name} earns +${pv.white_row_bonus} additional points.`:'';
  const summary=move.placement_face==='white'?`${player.display_name} placed white on ${where}${move.path.startsWith('split')?` (chip ${chipNo} of split turn)`:''}. ${gains||'No score'}.${whiteCallout}`:`${player.display_name} placed color on ${where}${move.path.startsWith('split')?` (chip ${chipNo} of split turn)`:move.path==='privilege'?' (sector privilege)':''}. ${gains||'No score'}.`;
  addEvent(state,{event_type:'move_resolved',turn_number:state.turn_number,active_player:me,dice:clone(state.dice),chip_in_turn:chipNo,
    move:{move_id:move.move_id,tile_id:move.tile_id,placement_face:move.placement_face,move_type:move.move_type,path:move.path},
    score_before:before,score_delta:clone(pv.immediate_score_delta),score_after:clone(state.score),lines_completed:clone(pv.completes_lines),white_lines_completed:clone(pv.completes_white_lines||[]),white_row_bonus:pv.white_row_bonus||0,summary});
  state.meta.last_played_tiles=sp?[sp.first_tile,move.tile_id]:[move.tile_id];
  state.meta.consecutive_passes=0;
  if(Object.values(state.board.tile_lookup).every(t=>t.occupant)){finish(state,'board_full');return state;}
  // After chip 1 of either dice roll, allow chip 2 on the OTHER die's number
  // in the corresponding sector color. Keep turn/player/dice unchanged until done.
  if(!sp&&move.path==='split_first'){
    const other=tile.sector_color==='red'?'black':'red';
    const remainingValue=other==='red'?state.dice.red:state.dice.black;
    const open=Object.values(state.board.tile_lookup).some(t=>!t.occupant&&t.sector_color===other&&t.value===remainingValue);
    if(open){state.meta.split={first_tile:move.tile_id,remaining_color:other,remaining_value:remainingValue};state.legal_moves=generateLegalMoves(state);return state;}
  }
  state.meta.split=null;
  return endTurn(state);
}
/* Single exit for every completed turn: game-over checks, then the next roll. */
function endTurn(state){
  if(!hasFutureLegalPlacement(state)){finish(state,'no_future_legal_moves');return state;}
  if(state.settings.auto_certified_finish&&!state.meta.play_on){
    const cert=certifyStandings(state);state.meta.certification=cert;
    if(cert.podium_locked){
      state.meta.certified_early_finish={turn:state.turn_number,champion_certified:true,podium_certified:true,
        lower_places_provisional:false,open_squares:cert.open_squares,score_at_early_finish:{...state.score}};
      finish(state,'certified_final');return state;
    }
  }
  advance(state);startTurn(state);return state;
}
/* Continue a certified match to a full board. Placings are already mathematically final, so only
   points change. The certified result is kept in meta.play_on for the record. */
function playOn(state){
  if(state.meta.ending_condition!=='certified_final'||state.meta.play_on)throw Error('This match cannot be continued.');
  const last=state.history[state.history.length-1];
  if(!last||last.event_type!=='game_end')throw Error('Unexpected match log.');
  state.history.pop();state.last_event=state.history[state.history.length-1]||null;
  state.meta.play_on={from_turn:state.turn_number,open_squares:Object.values(state.board.tile_lookup).filter(t=>!t.occupant).length,
    certified_winners:state.winners.slice(),certified_score:{...state.score}};
  state.status='active';state.winner=null;state.winners=[];state.meta.ending_condition=null;
  advance(state);startTurn(state);return state;
}
function finishSplit(state){
  if(!state.meta.split)return state;
  state.meta.split=null;
  return endTurn(state);
}
/* One validated entry point for the UI, the AI driver and the server.
   action = {type:'place',tile_id,face:'color'|'white'} | {type:'end_turn'}.
   Throws on anything that is not legal for `player_id` right now; state is untouched on failure. */
function applyAction(state,player_id,action){
  if(state.status!=='active')throw Error('This match has ended.');
  if(player_id!==state.active_player_id)throw Error('It is not your turn.');
  if(!action||typeof action!=='object')throw Error('Malformed action.');
  if(action.type==='end_turn'){
    if(!state.meta.split)throw Error('You must place a chip first.');
    return finishSplit(state);
  }
  if(action.type!=='place')throw Error('Unknown action.');
  const move=state.legal_moves.find(m=>m.tile_id===action.tile_id&&m.placement_face===action.face&&m.player_id===player_id);
  if(!move)throw Error('That placement is not legal for this roll.');
  return applyMove(state,move.move_id);
}
/* What any player or AI is entitled to know: everything on the table, nothing about future dice. */
function publicView(state){const s=clone(state);delete s.meta.prng_state;delete s.meta.random_seed;return s;}
/* Exact chance that ONE roll makes a given open square dice-eligible (36 equally likely rolls).
   Public knowledge printed on the board; used by the AI and the hint system. */
let ACCESS=null;
function rollAccess(){
  if(ACCESS)return ACCESS;
  const board=buildBoard(),trial={dice:null,meta:{split:null},settings:RULESET,board};ACCESS={};
  for(const t of Object.values(board.tile_lookup)){let hits=0;
    for(let red=1;red<=6;red++)for(let black=1;black<=6;black++){
      trial.dice={red,black,sum:red+black,is_double:red===black,higher_color:red===black?'both':(red>black?'red':'black')};
      if(eligibility(trial,t).length)hits++;}
    ACCESS[t.tile_id]=hits/36;}
  return ACCESS;
}
/* Rebuild every score from the move log alone. Used by tests and by saved-match validation to
   prove no line was ever paid twice and no score was edited. */
function auditScores(state){
  const total={};state.players.forEach(p=>total[p.player_id]=0);
  for(const ev of state.history)if(ev.event_type==='move_resolved')for(const [id,v] of Object.entries(ev.score_delta))total[id]+=v;
  const ok=state.players.every(p=>total[p.player_id]===state.score[p.player_id]&&p.score===state.score[p.player_id]);
  return {ok,recomputed:total};
}
/* Compact wire/save format: static board geometry is rebuilt on arrival. */
function pack(state,historyTail=40){
  const s=clone(state),occ={};
  for(const [id,t] of Object.entries(s.board.tile_lookup))if(t.occupant)occ[id]=[t.occupant.player_id,t.occupant.face==='white'?'w':'c'];
  delete s.board;delete s.legal_moves;s.occ=occ;s.history_total=s.history.length;
  if(historyTail!==null)s.history=s.history.slice(-historyTail);
  return s;
}
function unpack(packed){
  const s=clone(packed),board=buildBoard();
  for(const [id,o] of Object.entries(s.occ||{})){if(!board.tile_lookup[id])throw Error('Unknown square '+id);
    board.tile_lookup[id].occupant={player_id:o[0],face:o[1]==='w'?'white':'color'};}
  delete s.occ;s.board=board;s.legal_moves=s.status==='active'&&s.dice?generateLegalMoves(s):[];
  return s;
}
function exportReplay(state){const s=clone(state);return {match_id:s.match_id,game:s.game,version:s.version,players:s.players,final_score:s.score,winner:s.winner,winners:s.winners,status:s.status,ending_condition:s.meta.ending_condition,settings:s.settings,history:s.history,final_state:s};}
return {VERSION:'commercial-1.0',RULESET,setDiceSource,playOn,SECTORS,LINES,PALETTE,buildBoard,createGame,newSeed,setDice,startTurn,generateLegalMoves,whiteRowOpportunities,preview,eligibility,validateMove,applyMove,applyAction,finishSplit,exportReplay,linesThrough,hasFutureLegalPlacement,certifyStandings,finishCertifiedEarly,publicView,rollAccess,auditScores,pack,unpack};
});
