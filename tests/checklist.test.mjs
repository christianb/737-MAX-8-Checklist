import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const src=readFileSync(new URL('../index.html',import.meta.url),'utf8');

function literal(name,next){
  const a=src.indexOf('const '+name+'=');
  const b=src.indexOf('const '+next+'=',a);
  if(a<0||b<0)throw new Error('Could not extract '+name+' from index.html');
  return JSON.parse(src.slice(a+('const '+name+'=').length,b).trim().replace(/;$/,''));
}

const ZONES=literal('ZONES','C');
const C=literal('C','PHASES');
const PHASES=literal('PHASES','BRIEFS');
const PSTATES=literal('PSTATES','blank');

const ITEMS={};
const DUPLICATES=[];
const ORDER={};
for(const p of PHASES){
  for(const [li,l] of p.lists.entries()){
    let i=0,n=0;
    ORDER[l.t]=ORDER[l.t]||[];
    for(const x of l.items){
      if(x&&!Array.isArray(x)&&x.h)continue;
      const o=x[4]||{};
      let id;
      if(o.id)id=o.id;
      else if(o.a)id=`${p.id}-${li}-a${n++}`;
      else id=`${p.id}-${li}-${i++}`;
      if(ITEMS[id])DUPLICATES.push(id);
      ITEMS[id]={t:x[1],c:x[3],o};
      ORDER[l.t].push(id);
    }
  }
}

test('checklist item IDs are unique and complete',()=>{
  assert.deepEqual(DUPLICATES,[]);
  const count=PHASES.reduce((sum,p)=>sum+p.lists.reduce((s,l)=>s+l.items.filter(x=>!x||Array.isArray(x)||!x.h).length,0),0);
  assert.equal(Object.keys(ITEMS).length,count);
});

test('new ATC steps exist in the expected order',()=>{
  const pre=ORDER['Preliminary preflight procedure'];
  assert.ok(ITEMS['preflight-0-atis']?.t==='ATIS');
  assert.ok(ITEMS['preflight-0-ifrclr']?.t==='IFR CLEARANCE');
  assert.ok(pre.indexOf('preflight-0-atis')<pre.indexOf('preflight-0-ifrclr'));
  assert.ok(pre.indexOf('preflight-0-ifrclr')<pre.indexOf('preflight-0-12'));

  const gpu=ORDER['Establishing GPU power'];
  assert.ok(ITEMS['gpu-power-0-gpureq']?.t==='GROUND POWER');
  assert.ok(gpu.indexOf('gpu-power-0-gpureq')<gpu.indexOf('gpu-power-0-1'));

  const pushback=ORDER['Pushback'];
  assert.equal(ITEMS['pushback-0-3']?.t,'PUSHBACK AND ENGINE START CLEARANCE');
  assert.equal(pushback[0],'pushback-0-3');
  assert.ok(!Object.hasOwn(ITEMS,'engine-start-0-0'));
  assert.equal(ORDER['Engine start'][0],'engine-start-0-1');

  const beforeTaxi=ORDER['Before taxi procedure'];
  assert.equal(ITEMS['taxi-0-0']?.t,'TAXI CLEARANCE');
  assert.ok(beforeTaxi.indexOf('before-taxi-0-7')<beforeTaxi.indexOf('taxi-0-0'));
  assert.ok(!ORDER['Before taxi checklist'].includes('taxi-0-0'));
  const taxi=ORDER['Taxi'];
  assert.ok(ITEMS['taxi-0-rwycross']?.t==='RUNWAY CROSSING CLEARANCE');
  assert.ok(!taxi.includes('taxi-0-0'));
  assert.equal(taxi[taxi.length-1],'taxi-0-rwycross');

  const lineup=ORDER['Lineup'];
  assert.ok(!Object.hasOwn(ITEMS,'before-takeoff-2-0-lineup'));
  assert.equal(lineup[0],'before-takeoff-2-0-0');
  assert.equal(ITEMS['takeoff-0-6']?.t,'TAKEOFF CLEARANCE');
  assert.equal(lineup[lineup.length-1],'takeoff-0-6');
  assert.equal(ITEMS['before-takeoff-2-0-taxi']?.t,'TAXI LIGHTS');
  assert.equal(lineup[lineup.indexOf('before-takeoff-2-0-taxi')-1],'before-takeoff-2-0-3');
  assert.ok(!ORDER['Line up'].includes('takeoff-0-6'));
});

test('After takeoff shows all steps in a single card',()=>{
  const p=PHASES.find(x=>x.id==='after-takeoff');
  assert.equal(p.lists.length,1);
  assert.equal(p.lists[0].t,'After takeoff');
  assert.deepEqual(ORDER['After takeoff'],[
    'after-takeoff-0-0','after-takeoff-0-1','after-takeoff-0-2',
    'after-takeoff-1-0','after-takeoff-1-1','after-takeoff-1-2','after-takeoff-1-3',
    'after-takeoff-2-0','after-takeoff-2-1','after-takeoff-2-2','after-takeoff-2-3','after-takeoff-2-4','after-takeoff-2-5','after-takeoff-2-6'
  ]);
});

test('After takeoff sets both engine start switches OFF',()=>{
  for(const id of ['after-takeoff-2-5','after-takeoff-2-6']){
    assert.match(ITEMS[id]?.t,/ENGINE START SWITCHES$/);
  }
  assert.ok(ITEMS['after-takeoff-2-5'].t.startsWith('LEFT'));
  assert.ok(ITEMS['after-takeoff-2-6'].t.startsWith('RIGHT'));
  assert.ok(ITEMS['climb-1-2']);
});

test('Climb shows all steps in a single card',()=>{
  const p=PHASES.find(x=>x.id==='climb');
  assert.equal(p.lists.length,1);
  assert.equal(p.lists[0].t,'Climb');
  assert.deepEqual(ORDER['Climb'],[
    'climb-0-0','climb-0-1','climb-0-2','climb-1-0','climb-1-1','climb-1-2'
  ]);
});

test('Lineup arms LNAV and VNAV on the MCP before takeoff clearance',()=>{
  const lineup=ORDER['Lineup'];
  const id='before-takeoff-2-0-ap';
  assert.equal(ITEMS[id]?.t,'AUTOPILOT');
  assert.deepEqual(ITEMS[id]?.c,['rollmode','pitchmode']);
  assert.ok(lineup.indexOf('takeoff-0-4')<lineup.indexOf(id));
  assert.ok(lineup.indexOf(id)<lineup.indexOf('takeoff-0-6'));
});

test('critical existing item IDs keep their titles',()=>{
  const critical={
    'preflight-0-12':'CDU',
    'preflight-0-45':'CABIN PRESSURIZATION PANEL',
    'takeoff-0-1':'RUNWAY AND ENTRY POINT',
    'takeoff-0-6':'TAKEOFF CLEARANCE',
    'climb-1-2':'ALTIMETERS',
    'arrival-0-0':'ALTIMETERS',
    'taxi-0-w1':'WING LIGHT',
    'taxi-0-1':'TRANSPONDER',
    'taxi-0-2':'PARKING BRAKE',
    'before-takeoff-2-0-2':'AUTOBRAKE SELECTOR',
    'before-takeoff-2-0-3':'RUNWAY TURNOFF LIGHTS'
  };
  for(const [id,title] of Object.entries(critical)){
    assert.equal(ITEMS[id]?.t,title,id);
  }
});

test('panel state step IDs resolve and use the new ATC steps consistently',()=>{
  for(const st of PSTATES){
    for(const k of ['done','skip']){
      const ids=st[k]||[];
      assert.equal(new Set(ids).size,ids.length,`${st.k} ${k} has duplicates`);
      for(const id of ids)assert.ok(ITEMS[id],`${st.k} ${k} references missing ${id}`);
    }
    const overlap=(st.done||[]).filter(id=>(st.skip||[]).includes(id));
    assert.deepEqual(overlap,[],`${st.k} has done and skip overlap`);
  }
  const gpu=PSTATES.find(s=>s.k==='gpu');
  const grd=PSTATES.find(s=>s.k==='grd');
  const rtt=PSTATES.find(s=>s.k==='rtt');
  const rwy=PSTATES.find(s=>s.k==='rwy');
  assert.ok(gpu.done.includes('gpu-power-0-gpureq'));
  assert.ok(grd.done.includes('gpu-power-0-gpureq'));
  for(const id of ['preflight-0-atis','preflight-0-ifrclr','taxi-0-rwycross']){
    assert.ok(rtt.skip.includes(id),id);
    assert.ok(rwy.skip.includes(id),id);
  }
  assert.ok(!rwy.skip.includes('before-takeoff-2-0-lineup'));
});

test('all item controls resolve to known controls and zones',()=>{
  for(const [id,it] of Object.entries(ITEMS)){
    const keys=[].concat(it.c);
    for(const k of keys){
      assert.ok(C[k],`${id} uses missing control ${k}`);
      assert.ok(ZONES[C[k][1]]||C[k][1]==='__briefing',`${id} control ${k} uses missing zone ${C[k][1]}`);
    }
  }
});

test('Before landing has LANDING FLAPS but no duplicate FLAP LEVER step',()=>{
  const proc=ORDER['Before landing procedure'];
  const titles=proc.map(id=>ITEMS[id]?.t);
  assert.equal(titles.includes('FLAP LEVER'),false);
  for(const id of ['landing-0-2','landing-0-a1','landing-0-a3'])assert.equal(ITEMS[id]?.t,'LANDING FLAPS');
  assert.ok(!Object.hasOwn(ITEMS,'landing-0-0'));
});

test('landing clearance appears once on the Before landing page',()=>{
  const proc=ORDER['Before landing procedure'];
  const list=ORDER['Landing checklist'];
  const clearance=[...proc,...list].filter(id=>ITEMS[id]?.t==='LANDING CLEARANCE');
  assert.deepEqual(clearance,['landing-0-4']);
  assert.equal(ITEMS['landing-1-4'],undefined);
  for(const id of ['landing-1-3','landing-1-2','landing-1-1','landing-1-0']){
    assert.ok(list.includes(id),id);
  }
  assert.ok(!list.includes('landing-1-4'));
  assert.ok(proc.includes('landing-0-4'));
});
