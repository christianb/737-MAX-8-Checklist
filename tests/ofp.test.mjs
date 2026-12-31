import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const REAL_LANDING = `LANDING PERFORMANCE
B-2131 B737 MAX 8 166 SEATS LEAP-1B28

RUNWAY AND WEATHER:
   APT    EHAM/AMS     WIND     250/18
   RWY       27/+0     HW/XW     17/ 6
   LENGTH    11329     OAT          11
   LDA       11329     QNH       30.06
   ELEV        -11     RWY COND    DRY

INPUTS:
   WEIGHT    134.4     FLAPS        30
   VREF ADD      5     BRAKES     AUTO
   METHOD INFLIGHT     REVERSE     YES

OUTPUTS:
   ACTUAL LANDING DISTANCE     6805 FT
   FACTORED LANDING DISTANCE   8632 FT
   FACTORED DISTANCE MARGIN    2697 FT

   RWY LIM   152.8     FLAPS        30
   VAPP        144     BRAKES  A/BRK 1

MESSAGES:
NONE`;

const HTML_OFP = `<html><body><script>var decoy="LANDING PERFORMANCE VAPP 250 BRAKES 3";</script><style>.x{content:"FLAPS 5"}</style><h1>TAKEOFF PERFORMANCE</h1><div>FLAPS 5 V1 145</div><div class="ofp"><pre>${REAL_LANDING}</pre></div></body></html>`;

const ENTITY_HTML = `<div><script>var x="VAPP 200 BRAKES 3";</script><style>.VAPP{color:red}</style>
<h1>TAKEOFF PERFORMANCE</h1>
<p>FLAPS&nbsp;5 V1&nbsp;145</p>
<h2>LANDING&nbsp;PERFORMANCE</h2>
<p>RWY&nbsp;LIM&nbsp;152.8&nbsp;FLAPS&nbsp;30</p>
<p>INPUTS:&nbsp;FLAPS&nbsp;30</p>
<p>VAPP&nbsp;144&nbsp;VREF&nbsp;ADD&nbsp;5</p>
<p>BRAKES&nbsp;A/BRK&nbsp;1</p>
<p>MESSAGES:&nbsp;NONE</p></div>`;

class XmlEl {
  constructor(name){this.localName=String(name).replace(/^.*:/,'');this.children=[];this._text=''}
  get textContent(){return this.children.length?this.children.map(c=>c.textContent).join(''):this._text}
  getElementsByTagName(n){const out=[];(function walk(e){for(const c of e.children){if(c.localName===n)out.push(c);walk(c)}})(this);return out}
}

const decodeXml=s=>String(s).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');

class DOMParserStub {
  parseFromString(s){
    const root=new XmlEl('#document'),stack=[root];let i=0;s=String(s);
    while(i<s.length){
      if(s[i]!=='<'){
        const j=s.indexOf('<',i),k=j<0?s.length:j,txt=s.slice(i,k);
        if(txt)stack[stack.length-1]._text+=decodeXml(txt);
        i=k;continue;
      }
      if(s.startsWith('<![CDATA[',i)){
        const j=s.indexOf(']]>',i),k=j<0?s.length:j;
        stack[stack.length-1]._text+=s.slice(i+9,k);
        i=j<0?s.length:j+3;continue;
      }
      if(s.startsWith('<!--',i)){const j=s.indexOf('-->',i);i=j<0?s.length:j+3;continue}
      if(s.startsWith('<?',i)||s.startsWith('<!',i)){const j=s.indexOf('>',i);i=j<0?s.length:j+1;continue}
      if(s.startsWith('</',i)){const j=s.indexOf('>',i);stack.pop();i=j<0?s.length:j+1;continue}
      const j=s.indexOf('>',i),raw=s.slice(i+1,j),self=/\/\s*$/.test(raw),name=raw.replace(/\/\s*$/,'').trim().split(/\s+/)[0];
      const el=new XmlEl(name);stack[stack.length-1].children.push(el);
      if(!self)stack.push(el);
      i=j+1;
    }
    const documentElement=root.children[0]||new XmlEl('root');
    return {documentElement,getElementsByTagName:n=>{const out=[];(function walk(e){for(const c of e.children){if(c.localName===n)out.push(c);walk(c)}})(root);return out}};
  }
}

const src=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=src.indexOf('function ofpLandHtml'),end=src.indexOf('function ofpFile',start);
if(start<0||end<0)throw new Error('Could not extract ofp helpers from index.html');
const {ofpLandHtml,ofpTakeoffHtml,ofpRead,ofpQnhInHg,ofpSlope,ofpWind,ofpSel,ofpOat,ofpThrust,ofpAice,qnhInUser,perfErr}=new Function('DOMParser',src.slice(start,end)+'\nreturn {ofpLandHtml,ofpTakeoffHtml,ofpRead,ofpQnhInHg,ofpSlope,ofpWind,ofpSel,ofpOat,ofpThrust,ofpAice,qnhInUser,perfErr};')(DOMParserStub);

const baseOfp=over=>JSON.stringify({
  fetch:{status:'Success'},
  origin:{icao_code:'EGLL',elevation:'80'},
  destination:{icao_code:'EHAM',elevation:'-11'},
  ...over
});

test('ofpLandHtml reads the real SimBrief landing performance block',()=>{
  assert.deepEqual(ofpLandHtml(REAL_LANDING),{ldgflaps:'30',vref:'139',ab:'1',ldgrwy:'27',arrqnh:'30.06'});
});

test('ofpLandHtml reads FLAPS 40 from the landing performance block',()=>{
  const landing40=REAL_LANDING.replace(/FLAPS\s+30/g,'FLAPS        40');
  assert.deepEqual(ofpLandHtml(landing40),{ldgflaps:'40',vref:'139',ab:'1',ldgrwy:'27',arrqnh:'30.06'});
});

test('ofpLandHtml reads the Wet EHAM FLAPS 40 block with VREF ADD 5',()=>{
  const block=REAL_LANDING.replace(/WIND\s+250\/18/,'WIND     240/18').replace(/HW\/XW\s+17\/ 6/,'HW/XW     16/ 8').replace(/QNH\s+30\.06/,'QNH       30.03').replace(/RWY COND\s+DRY/,'RWY COND    WET').replace(/FLAPS\s+30/g,'FLAPS        40').replace(/VAPP\s+144/,'VAPP        137');
  assert.deepEqual(ofpLandHtml(block),{ldgflaps:'40',vref:'132',ab:'1',ldgrwy:'27',arrqnh:'30.03'});
});

test('OFP import plan_html performance overrides structured landing and fills takeoff performance',()=>{
  const landing40=REAL_LANDING.replace(/FLAPS\s+30/g,'FLAPS        40');
  const html40=HTML_OFP.replace(REAL_LANDING,landing40);
  const r=ofpRead(baseOfp({
    tlr:{landing:{
      conditions:{surface_condition:'DRY',flap_setting:'30'},
      distance_dry:{flap_setting:'30',brake_setting:'AUTO 2',speeds_vref:'139'}
    }},
    text:{plan_html:html40}
  }));
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.ldgflaps,'40');
  assert.equal(r.R.vref,'139');
  assert.equal(r.R.ab,'1');
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(r.R.arrqnh,'30.06');
  assert.equal(r.R.toflaps,'5');
  assert.equal(r.R.v1,'145');
  assert.equal(Object.hasOwn(r.R,'mins'),false);
});

test('full JSON OFP fills plan_html performance when structured TLR is generic',()=>{
  const r=ofpRead(baseOfp({
    tlr:{landing:{
      conditions:{surface_condition:'DRY',flap_setting:'LDG'},
      distance_dry:{flap_setting:'LDG',brake_setting:'MAX MAN'}
    }},
    text:{plan_html:HTML_OFP}
  }));
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.landalt,'-11');
  assert.equal(r.R.ldgflaps,'30');
  assert.equal(r.R.vref,'139');
  assert.equal(r.R.ab,'1');
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(r.R.arrqnh,'30.06');
  assert.equal(r.R.toflaps,'5');
  assert.equal(r.R.v1,'145');
  assert.equal(Object.hasOwn(r.R,'mins'),false);
});

test('ofpLandHtml strips HTML tags, script/style blocks and entities',()=>{
  assert.deepEqual(ofpLandHtml(ENTITY_HTML),{ldgflaps:'30',vref:'139',ab:'1'});
});

test('JSON OFP fills structured TLR landing performance',()=>{
  const r=ofpRead(baseOfp({
    destination:{icao_code:'EHAM',elevation:'-11',plan_rwy:'27'},
    tlr:{landing:{
      conditions:{planned_runway:'27',altimeter:'30.06',surface_condition:'DRY'},
      distance_dry:{flap_setting:'30',brake_setting:'AUTO 2',speeds_vref:'142'}
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(r.R.arrqnh,'30.06');
  assert.equal(r.R.ldgflaps,'30');
  assert.equal(r.R.vref,'142');
  assert.equal(r.R.ab,'2');
});

test('wet and dry TLR surface conditions select the matching landing distance block',()=>{
  const wet=ofpRead(baseOfp({
    destination:{icao_code:'EHAM',elevation:'-11',plan_rwy:'27'},
    tlr:{landing:{
      conditions:{planned_runway:'27',altimeter:'29.92',surface_condition:'WET'},
      distance_dry:{speeds_vref:'140',flap_setting:'30',brake_setting:'AUTO 1'},
      distance_wet:{speeds_vref:'150',flap_setting:'40',brake_setting:'AUTO 2'}
    }}
  }));
  assert.equal(wet.err,undefined);
  assert.equal(Object.hasOwn(wet,'land'),false);
  assert.equal(wet.R.ldgrwy,'27');
  assert.equal(wet.R.arrqnh,'29.92');
  assert.equal(wet.R.ldgflaps,'40');
  assert.equal(wet.R.vref,'150');
  assert.equal(wet.R.ab,'2');
  const dry=ofpRead(baseOfp({
    tlr:{landing:{
      conditions:{surface_condition:'DRY'},
      distance_dry:{speeds_vref:'140',flap_setting:'30',brake_setting:'AUTO 1'}
    }}
  }));
  assert.equal(Object.hasOwn(dry,'land'),false);
  assert.equal(dry.R.ldgflaps,'30');
  assert.equal(dry.R.vref,'140');
  assert.equal(dry.R.ab,'1');
  assert.equal(Object.hasOwn(dry.R,'ldgrwy'),false);
  assert.equal(Object.hasOwn(dry.R,'arrqnh'),false);
});

test('full JSON OFP reads departure transition altitude and arrival transition level in feet',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',trans_alt:'6000'},
    destination:{icao_code:'EHAM',elevation:'-11',trans_level:'4000'}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.ta,'6000');
  assert.equal(r.R.tl,'4000');
});

test('no TLR and no plan_html leaves landing fields absent',()=>{
  const r=ofpRead(baseOfp({}));
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  for(const k of ['ldgflaps','vref','ab','ldgrwy','arrqnh'])assert.equal(Object.hasOwn(r.R,k),false);
});

test('generic LDG and MAX MAN never fill landing performance',()=>{
  const r=ofpRead(baseOfp({
    tlr:{landing:{
      conditions:{surface_condition:'DRY',flap_setting:'LDG'},
      distance_dry:{flap_setting:'LDG',brake_setting:'MAX MAN'}
    }}
  }));
  assert.equal(Object.hasOwn(r,'land'),false);
  for(const k of ['ldgflaps','vref','ab','ldgrwy','arrqnh'])assert.equal(Object.hasOwn(r.R,k),false);
});

test('XML OFP fills structured TLR landing performance',()=>{
  const xml=`<?xml version="1.0"?>
<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><elevation>80</elevation></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><landing>
    <conditions><surface_condition>DRY</surface_condition><flap_setting>30</flap_setting></conditions>
    <distance_dry><speeds_vref>142</speeds_vref><flap_setting>30</flap_setting><brake_setting>AUTO 2</brake_setting></distance_dry>
  </landing></tlr>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.landalt,'-11');
  assert.equal(r.R.ldgflaps,'30');
  assert.equal(r.R.vref,'142');
  assert.equal(r.R.ab,'2');
  assert.equal(Object.hasOwn(r.R,'ldgrwy'),false);
  assert.equal(Object.hasOwn(r.R,'arrqnh'),false);
});

test('XML OFP fills plan_html performance when structured TLR is generic',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><landing><conditions><surface_condition>DRY</surface_condition><flap_setting>LDG</flap_setting></conditions><distance_dry><brake_setting>MAX MAN</brake_setting></distance_dry></landing></tlr>
  <text><plan_html><![CDATA[${HTML_OFP}]]></plan_html></text>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.landalt,'-11');
  assert.equal(r.R.ldgflaps,'30');
  assert.equal(r.R.vref,'139');
  assert.equal(r.R.ab,'1');
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(r.R.arrqnh,'30.06');
  assert.equal(r.R.toflaps,'5');
  assert.equal(r.R.v1,'145');
});

test('ofpLandHtml ignores FULL/LDG, out-of-range values and takeoff FLAPS decoy',()=>{
  const decoy=`TAKEOFF PERFORMANCE
INPUTS: FLAPS 5
RUNWAY: FLAPS 5
LANDING PERFORMANCE
INPUTS: FLAPS FULL BRAKES MAX MAN
OUTPUTS: RWY LIM 152.8 FLAPS lDG
VAPP 300 VREF ADD 5
MESSAGES: NONE`;
  assert.deepEqual(ofpLandHtml(decoy),{});
  assert.deepEqual(ofpLandHtml(`LANDING PERFORMANCE
RWY LIM 152.8 FLAPS 50
INPUTS: FLAPS 50
VREF 300
MESSAGES: NONE`),{});
});

test('ofpLandHtml returns empty object for absent or non-landing HTML',()=>{
  assert.deepEqual(ofpLandHtml(''),{});
  assert.deepEqual(ofpLandHtml('<div>TAKEOFF PERFORMANCE FLAPS 5 VAPP 144</div>'),{});
  assert.deepEqual(ofpLandHtml('<div>NO PERFORMANCE SECTION</div>'),{});
});

test('ofpTakeoffHtml reads the real SimBrief takeoff performance block',()=>{
  const block=`TAKEOFF PERFORMANCE N359SB A350-900 TRENT XWB-84

RUNWAY AND WEATHER:
   APT KJFK/JFK     WIND     150/11
   RWY 13R/+0       HW/XW     10/ 5
   TORA 14511       OAT          24
   QNH 1021         ELEV         13

INPUTS:
   WEIGHT 590.8     FLAPS AUTO
   THRUST AUTO      BLEEDS AUTO
   FLEX/ATM AUTO    A/ICE AUTO

OUTPUTS:
   FLAPS 1          V1 160
   THRUST FLEX      VR 168
   SEL TEMP 49      V2 175

RWY LIM 590.8      BLEEDS ON
LIM CODE FIELD     A/ICE OFF

MESSAGES: NONE`;
  assert.deepEqual(ofpTakeoffHtml(block),{toflaps:'1',v1:'160',vr:'168',v2:'175',qnh:'30.15',slope:'+0.0',rwwind:'150/11',sel:'49',oat:'24',thrust:'TO',aice:'OFF'});
});

test('ofpAice normalises anti-ice values',()=>{
  for(const v of ['OFF','off',' Off '])assert.equal(ofpAice(v),'OFF');
  for(const v of ['ON','on','ENG','engine','ENG & WING','ENG+WING','ENG/WING','ENG WING','ENG & WINGS'])assert.equal(ofpAice(v),'ON');
  for(const v of ['AUTO','',null,undefined,'AUTO ON','UNKNOWN','ENG?','WING'])assert.equal(ofpAice(v),'');
});

test('ofpTakeoffHtml reads A/ICE ON and OFF, skipping AUTO and invalid',()=>{
  const block=(a,b='')=>`TAKEOFF PERFORMANCE
INPUTS: A/ICE ${a}${b?'\n'+b:''}
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  assert.equal(ofpTakeoffHtml(block('OFF')).aice,'OFF');
  assert.equal(ofpTakeoffHtml(block('ON')).aice,'ON');
  assert.equal(ofpTakeoffHtml(block('ENG & WING')).aice,'ON');
  assert.equal(ofpTakeoffHtml(block('ENGINE')).aice,'ON');
  assert.equal(ofpTakeoffHtml(block('AUTO','A/ICE OFF')).aice,'OFF');
  assert.equal(ofpTakeoffHtml(block('AUTO','A/ICE ON')).aice,'ON');
  assert.equal(ofpTakeoffHtml(block('AUTO','A/ICE BAD')).aice,undefined);
  assert.equal(Object.hasOwn(ofpTakeoffHtml(block('AUTO')),'aice'),false);
  assert.equal(Object.hasOwn(ofpTakeoffHtml(block('BOGUS')),'aice'),false);
  assert.equal(Object.hasOwn(ofpTakeoffHtml(`LANDING PERFORMANCE\nA/ICE OFF\nMESSAGES: NONE`),'aice'),false);
});

test('ofpTakeoffHtml reads QNH in inHg',()=>{
  const block=`TAKEOFF PERFORMANCE
QNH 29.92
OUTPUTS: FLAPS 5 V1 145 VR 148 V2 152
MESSAGES: NONE`;
  assert.deepEqual(ofpTakeoffHtml(block),{toflaps:'5',v1:'145',vr:'148',v2:'152',qnh:'29.92'});
});

test('ofpTakeoffHtml ignores invalid or out-of-range QNH',()=>{
  for(const q of ['QNH 900','QNH 1100','QNH 27.50','QNH 31.50','QNH abc']){
    const out=ofpTakeoffHtml(`TAKEOFF PERFORMANCE
${q}
FLAPS 5 V1 145 VR 148 V2 152
MESSAGES: NONE`);
    assert.equal(Object.hasOwn(out,'qnh'),false);
  }
});

test('ofpTakeoffHtml leaves qnh absent when the block has no QNH',()=>{
  const out=ofpTakeoffHtml(`TAKEOFF PERFORMANCE
FLAPS 5 V1 145 VR 148 V2 152
MESSAGES: NONE`);
  assert.equal(Object.hasOwn(out,'qnh'),false);
});

test('ofpTakeoffHtml reads the real SimBrief takeoff block including HDG, QNH, FLAPS and V-speeds',()=>{
  const block=`TAKEOFF PERFORMANCE
B-2131 B737 MAX 8 166 SEATS LEAP-1B28

RUNWAY AND WEATHER:
   APT    EGLL/LHR     WIND     250/12
   RWY      27R/+0     HW/XW     11/ 4
   TORA      12736     OAT          13
   HDG         269     QNH       30.30
   ELEV         83     RWY COND    DRY

INPUTS:
   WEIGHT      140.0     FLAPS         5

OUTPUTS:
   FLAPS         5     V1          140
   VR          142     V2          150

MESSAGES:
NONE`;
  assert.deepEqual(ofpTakeoffHtml(block),{toflaps:'5',v1:'140',vr:'142',v2:'150',qnh:'30.30',hdg:'269',slope:'+0.0',rwwind:'250/12',oat:'13'});
});

test('ofpTakeoffHtml normalises runway heading to three digits',()=>{
  const block=h=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
${h}
QNH 30.30
FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  assert.equal(ofpTakeoffHtml(block('HDG 24')).hdg,'024');
  assert.equal(ofpTakeoffHtml(block('HDG 0')).hdg,'360');
  assert.equal(ofpTakeoffHtml(block('HDG 360')).hdg,'360');
  assert.equal(ofpTakeoffHtml(block('HDG 269')).hdg,'269');
});

test('ofpTakeoffHtml omits invalid, out-of-range and absent runway heading',()=>{
  const block=h=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
${h}
QNH 30.30
FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  for(const h of ['HDG 361','HDG 400','HDG 999','HDG 1000','HDG abc','HDG -5','']){
    const out=ofpTakeoffHtml(block(h));
    assert.equal(Object.hasOwn(out,'hdg'),false);
    assert.equal(out.qnh,'30.30');
    assert.equal(out.toflaps,'5');
  }
});

test('qnhInUser converts canonical inHg to hPa and inHg',()=>{
  assert.equal(qnhInUser('30.15','hPa'),'1021');
  assert.equal(qnhInUser('29.92','hPa'),'1013');
  assert.equal(qnhInUser('29.92','inHg'),'29.92');
  assert.equal(qnhInUser('30.15','inHg'),'30.15');
  assert.equal(qnhInUser('','hPa'),'');
  assert.equal(qnhInUser('abc','inHg'),'');
  assert.equal(qnhInUser('27.00','hPa'),'');
  assert.equal(qnhInUser('31.50','inHg'),'');
  assert.equal(qnhInUser('27.00','inHg'),'');
});

test('ofpQnhInHg normalises hPa and inHg and rejects invalid values',()=>{
  assert.equal(ofpQnhInHg('1021'),'30.15');
  assert.equal(ofpQnhInHg('29.92'),'29.92');
  assert.equal(ofpQnhInHg('948'),(948/33.8639).toFixed(2));
  assert.equal(ofpQnhInHg('1050'),(1050/33.8639).toFixed(2));
  assert.equal(ofpQnhInHg('31.01'),'31.01');
  assert.equal(ofpQnhInHg('900'),'');
  assert.equal(ofpQnhInHg('1100'),'');
  assert.equal(ofpQnhInHg('27.99'),'');
  assert.equal(ofpQnhInHg('31.02'),'');
  assert.equal(ofpQnhInHg(''),'');
});

test('ofpSlope normalises signed runway slope percentages',()=>{
  assert.equal(ofpSlope('+0'),'+0.0');
  assert.equal(ofpSlope('-0'),'+0.0');
  assert.equal(ofpSlope('0'),'+0.0');
  assert.equal(ofpSlope(0),'+0.0');
  assert.equal(ofpSlope('-0.04'),'+0.0');
  assert.equal(ofpSlope('0.4'),'+0.4');
  assert.equal(ofpSlope('+0.4%'),'+0.4');
  assert.equal(ofpSlope('-0.2'),'-0.2');
  assert.equal(ofpSlope('-2.35'),'-2.4');
  assert.equal(ofpSlope('10'),'+10.0');
  assert.equal(ofpSlope('-10%'),'-10.0');
});

test('ofpSlope rejects invalid and out-of-range percentages',()=>{
  for(const v of ['','abc','%','+','+10.1','-10.1','12','0.4x'])assert.equal(ofpSlope(v),'');
  assert.equal(ofpSlope(null),'');
  assert.equal(ofpSlope(undefined),'');
});

test('ofpTakeoffHtml reads and normalises runway slope from the takeoff block',()=>{
  const block=v=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   RWY       27R/${v}     HW/XW     11/ 4
   QNH       30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  assert.equal(ofpTakeoffHtml(block('+0')).slope,'+0.0');
  assert.equal(ofpTakeoffHtml(block('0')).slope,'+0.0');
  assert.equal(ofpTakeoffHtml(block('+0.4%')).slope,'+0.4');
  assert.equal(ofpTakeoffHtml(block('-0.2')).slope,'-0.2');
});

test('ofpTakeoffHtml omits invalid, out-of-range and absent runway slope',()=>{
  const block=v=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   RWY       27R/${v}     HW/XW     11/ 4
   QNH       30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  for(const v of ['+10.1','abc','%','']){
    const out=ofpTakeoffHtml(block(v));
    assert.equal(Object.hasOwn(out,'slope'),false);
    assert.equal(out.qnh,'30.30');
    assert.equal(out.toflaps,'5');
  }
  const landingOnly=`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   QNH 30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
LANDING PERFORMANCE
   RWY 27R/+0.4
MESSAGES: NONE`;
  assert.equal(Object.hasOwn(ofpTakeoffHtml(landingOnly),'slope'),false);
});

test('ofpWind formats runway wind and rejects invalid values',()=>{
  assert.equal(ofpWind('250/12'),'250/12');
  assert.equal(ofpWind('025 / 5'),'025/5');
  assert.equal(ofpWind(' 025 / 005 '),'025/5');
  assert.equal(ofpWind('12/005'),'012/5');
  assert.equal(ofpWind('0/0'),'000/0');
  assert.equal(ofpWind('360/400'),'360/400');
  for(const v of ['','/','250','abc/12','250/abc','361/12','250/401','-5/10','250/-5','250/12/3','250/12.5',null,undefined])assert.equal(ofpWind(v),'');
});

test('ofpTakeoffHtml reads and normalises runway wind from the takeoff block',()=>{
  const block=w=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   APT EGLL/LHR     WIND     ${w}
   RWY 27R/+0       HW/XW     11/ 4
   QNH 30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  assert.equal(ofpTakeoffHtml(block('250/12')).rwwind,'250/12');
  assert.equal(ofpTakeoffHtml(block('025 / 5')).rwwind,'025/5');
  assert.equal(ofpTakeoffHtml(block('0/0')).rwwind,'000/0');
});

test('ofpTakeoffHtml omits invalid, out-of-range and absent runway wind',()=>{
  const block=w=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   APT EGLL/LHR     WIND     ${w}
   QNH 30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  for(const w of ['361/12','250/401','abc/12','250/abc','250/12/3','']){
    const out=ofpTakeoffHtml(block(w));
    assert.equal(Object.hasOwn(out,'rwwind'),false);
    assert.equal(out.qnh,'30.30');
    assert.equal(out.toflaps,'5');
  }
  const noWind=`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   QNH 30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  assert.equal(Object.hasOwn(ofpTakeoffHtml(noWind),'rwwind'),false);
  const landingOnly=`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   QNH 30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
LANDING PERFORMANCE
   WIND 250/12
MESSAGES: NONE`;
  assert.equal(Object.hasOwn(ofpTakeoffHtml(landingOnly),'rwwind'),false);
});

test('ofpSel normalises assumed temperature and rejects invalid values',()=>{
  assert.equal(ofpSel('49'),'49');
  assert.equal(ofpSel(49),'49');
  assert.equal(ofpSel('+49'),'49');
  assert.equal(ofpSel('-5'),'-5');
  assert.equal(ofpSel(-5),'-5');
  assert.equal(ofpSel('-0'),'0');
  assert.equal(ofpSel(' 000 '),'0');
  assert.equal(ofpSel('099'),'99');
  assert.equal(ofpSel('-60'),'-60');
  assert.equal(ofpSel(99),'99');
  for(const v of ['','abc','49.5',49.5,'100','-61','+','-',null,undefined,Infinity,NaN])assert.equal(ofpSel(v),'');
});

test('ofpOat normalises outside air temperature and rejects invalid values',()=>{
  assert.equal(ofpOat('13'),'13');
  assert.equal(ofpOat(13),'13');
  assert.equal(ofpOat('+13'),'13');
  assert.equal(ofpOat('-2'),'-2');
  assert.equal(ofpOat(-2),'-2');
  assert.equal(ofpOat('-0'),'0');
  assert.equal(ofpOat(' 005 '),'5');
  assert.equal(ofpOat('-60'),'-60');
  assert.equal(ofpOat(60),'60');
  for(const v of ['','abc','13.5',13.5,'61','-61','+','-',null,undefined,Infinity,NaN])assert.equal(ofpOat(v),'');
});

test('ofpThrust maps SimBrief takeoff thrust to CDU modes and rejects AUTO',()=>{
  for(const [v,e] of [
    ['D-TO2','TO-2'],['TO-2','TO-2'],['TO2','TO-2'],['D-TO 2','TO-2'],['D-TO-2','TO-2'],[' d-to 2 ','TO-2'],
    ['D-TO1','TO-1'],['TO-1','TO-1'],['TO1','TO-1'],['D-TO 1','TO-1'],['D-TO-1','TO-1'],
    ['TO','TO'],['D-TO','TO'],['FULL','TO'],['FLEX','TO'],['ATM','TO'],['TOGA','TO'],[' flex ','TO']
  ])assert.equal(ofpThrust(v),e,String(v));
  for(const v of ['',null,undefined,'AUTO','auto','TO-3','D-TO3','N1','abc',0])assert.equal(ofpThrust(v),'',String(v));
});

test('ofpTakeoffHtml reads OAT and SEL/FLEX/ASSUMED temperature from takeoff data',()=>{
  const block=lines=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
${lines}
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  const base=ofpTakeoffHtml(block('OAT 13\nSEL TEMP 49'));
  assert.equal(base.oat,'13');
  assert.equal(base.sel,'49');
  const neg=ofpTakeoffHtml(block('OAT -2\nSEL TEMP -5'));
  assert.equal(neg.oat,'-2');
  assert.equal(neg.sel,'-5');
  assert.equal(ofpTakeoffHtml(block('OAT +04')).oat,'4');
  assert.equal(ofpTakeoffHtml(block('FLEX TEMP 52')).sel,'52');
  assert.equal(ofpTakeoffHtml(block('ASSUMED TEMP 48')).sel,'48');
});

test('ofpTakeoffHtml omits invalid, out-of-range and absent OAT and SEL',()=>{
  const block=lines=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
${lines}
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  for(const v of ['61','-61','13.5','abc']){
    const out=ofpTakeoffHtml(block(`OAT ${v}`));
    assert.equal(Object.hasOwn(out,'oat'),false);
    assert.equal(out.toflaps,'5');
  }
  for(const v of ['100','-61','49.5','abc']){
    for(const label of ['SEL TEMP','FLEX TEMP','ASSUMED TEMP']){
      const out=ofpTakeoffHtml(block(`${label} ${v}`));
      assert.equal(Object.hasOwn(out,'sel'),false);
      assert.equal(out.toflaps,'5');
    }
  }
  const none=ofpTakeoffHtml(block('QNH 30.30'));
  assert.equal(Object.hasOwn(none,'oat'),false);
  assert.equal(Object.hasOwn(none,'sel'),false);
  const landingOnly=`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
QNH 30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
LANDING PERFORMANCE
OAT 13
SEL TEMP 49
MESSAGES: NONE`;
  const lo=ofpTakeoffHtml(landingOnly);
  assert.equal(Object.hasOwn(lo,'oat'),false);
  assert.equal(Object.hasOwn(lo,'sel'),false);
});

test('ofpTakeoffHtml reads THRUST lines and maps them to TO, TO-1 or TO-2',()=>{
  const block=lines=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   QNH 30.30
${lines}
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  for(const [line,want] of [
    ['THRUST D-TO2','TO-2'],['THRUST TO-2','TO-2'],['THRUST TO2','TO-2'],['THRUST D-TO 2','TO-2'],['THRUST D-TO-2','TO-2'],
    ['THRUST D-TO1','TO-1'],['THRUST TO-1','TO-1'],['THRUST TO1','TO-1'],['THRUST D-TO 1','TO-1'],['THRUST D-TO-1','TO-1'],
    ['THRUST TO','TO'],['THRUST D-TO','TO'],['THRUST FLEX','TO'],['THRUST FULL','TO'],['THRUST ATM','TO'],['THRUST TOGA','TO']
  ]){
    const out=ofpTakeoffHtml(block(`${line}\nSEL TEMP 51`));
    assert.equal(out.thrust,want,line);
    assert.equal(out.sel,'51',line);
  }
  assert.equal(ofpTakeoffHtml(block('THRUST D-TO1\nTHRUST D-TO2')).thrust,'TO-1');
});

test('ofpTakeoffHtml skips THRUST AUTO input and uses the next recognized THRUST line',()=>{
  const block=`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   QNH 30.30
INPUTS:
   THRUST AUTO
OUTPUTS:
   FLAPS 5 V1 140 VR 142 V2 150
   THRUST D-TO2
   SEL TEMP 51
MESSAGES: NONE`;
  const out=ofpTakeoffHtml(block);
  assert.equal(out.thrust,'TO-2');
  assert.equal(out.sel,'51');
});

test('ofpTakeoffHtml leaves thrust absent for AUTO, invalid and landing-only THRUST',()=>{
  const block=lines=>`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   QNH 30.30
${lines}
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
MESSAGES: NONE`;
  for(const line of ['THRUST AUTO','THRUST TO-3','THRUST D-TO3','THRUST N1','THRUST','THRUST abc']){
    const out=ofpTakeoffHtml(block(line));
    assert.equal(Object.hasOwn(out,'thrust'),false,line);
    assert.equal(out.toflaps,'5',line);
  }
  assert.equal(Object.hasOwn(ofpTakeoffHtml(block('QNH 30.30')),'thrust'),false);
  const landingOnly=`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
   QNH 30.30
OUTPUTS: FLAPS 5 V1 140 VR 142 V2 150
LANDING PERFORMANCE
   THRUST D-TO2
MESSAGES: NONE`;
  assert.equal(Object.hasOwn(ofpTakeoffHtml(landingOnly),'thrust'),false);
});

test('ofpTakeoffHtml strips HTML and entities',()=>{
  const html=`<script>var x="TAKEOFF PERFORMANCE FLAPS 5 V1 100 VR 101 V2 102";</script><style>.x{content:"FLAPS 25"}</style><div><h2>TAKEOFF&nbsp;PERFORMANCE</h2><p>INPUTS: FLAPS&nbsp;AUTO</p><p>OUTPUTS: FLAPS&nbsp;15 V1&nbsp;145 VR&nbsp;148 V2&nbsp;152</p><p>MESSAGES:&nbsp;NONE</p></div>`;
  assert.deepEqual(ofpTakeoffHtml(html),{toflaps:'15',v1:'145',vr:'148',v2:'152'});
});

test('ofpTakeoffHtml ignores invalid flaps, out-of-range speeds and other sections',()=>{
  assert.deepEqual(ofpTakeoffHtml(`LANDING PERFORMANCE
FLAPS 30 V1 145 VR 148 V2 152
MESSAGES: NONE`),{});
  assert.deepEqual(ofpTakeoffHtml(`TAKEOFF PERFORMANCE
OUTPUTS: FLAPS 30 V1 300 VR 40 V2 151
MESSAGES: NONE`),{v2:'151'});
  assert.deepEqual(ofpTakeoffHtml(`TAKEOFF PERFORMANCE
TAKEOFF PERFORMANCE
OUTPUTS: FLAPS 5 V1 145 VR 148 V2 152
MESSAGES: NONE`),{});
  assert.deepEqual(ofpTakeoffHtml(''),{});
});

test('JSON OFP fills runway heading and QNH from TLR takeoff',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'16L',magnetic_course:'163',gradient:'+0.4'},{identifier:'34R',magnetic_course:'343',gradient:'-0.2'}]
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.rwy,'16L');
  assert.equal(r.R.hdg,'163');
  assert.equal(r.R.qnh,'29.70');
  assert.equal(r.R.slope,'+0.4');
});

test('JSON OFP matches bare runway number to a unique runway with a side',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'6'},
    tlr:{takeoff:{
      conditions:{planned_runway:'06',altimeter:'1021'},
      runway:[{identifier:'06L',magnetic_course:'63'},{identifier:'24R',magnetic_course:'243'}]
    }}
  }));
  assert.equal(r.R.hdg,'063');
  assert.equal(r.R.qnh,'30.15');
});

test('JSON OFP matches bare planned runway when the plan has none and prefers exact side',()=>{
  const r=ofpRead(baseOfp({
    tlr:{takeoff:{
      conditions:{planned_runway:'RWY 06',altimeter:'29.92'},
      runway:[{identifier:'06L',magnetic_course:'63'}]
    }}
  }));
  assert.equal(r.R.hdg,'063');
  const exact=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'06R'},
    tlr:{takeoff:{
      conditions:{planned_runway:'06',altimeter:'29.92'},
      runway:[{identifier:'06L',magnetic_course:'63'},{identifier:'06R',magnetic_course:'64'}]
    }}
  }));
  assert.equal(exact.R.hdg,'064');
});

test('JSON OFP without TLR leaves hdg and qnh absent',()=>{
  const r=ofpRead(baseOfp({origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'}}));
  assert.equal(Object.hasOwn(r.R,'hdg'),false);
  assert.equal(Object.hasOwn(r.R,'qnh'),false);
});

test('JSON OFP with no matching TLR runway leaves hdg absent but keeps qnh',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'34R',magnetic_course:'343',gradient:'+0.4'}]
    }}
  }));
  assert.equal(Object.hasOwn(r.R,'hdg'),false);
  assert.equal(Object.hasOwn(r.R,'slope'),false);
  assert.equal(r.R.qnh,'29.70');
});

test('JSON OFP ignores invalid magnetic course and altimeter',()=>{
  const badMag=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'16L',magnetic_course:'abc'}]
    }}
  }));
  assert.equal(Object.hasOwn(badMag.R,'hdg'),false);
  assert.equal(badMag.R.qnh,'29.70');
  const badAlt=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'1200'},
      runway:[{identifier:'16L',magnetic_course:'0'}]
    }}
  }));
  assert.equal(badAlt.R.hdg,'360');
  assert.equal(Object.hasOwn(badAlt.R,'qnh'),false);
  const badBoth=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'abc'},
      runway:[{identifier:'16L',magnetic_course:'400'}]
    }}
  }));
  assert.equal(Object.hasOwn(badBoth.R,'hdg'),false);
  assert.equal(Object.hasOwn(badBoth.R,'qnh'),false);
});

test('JSON OFP fills runway slope independently of magnetic course',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'16L',magnetic_course:'abc',gradient:'-0.2%'}]
    }}
  }));
  assert.equal(Object.hasOwn(r.R,'hdg'),false);
  assert.equal(r.R.slope,'-0.2');
  assert.equal(r.R.qnh,'29.70');
});

test('JSON OFP ignores invalid gradient but keeps heading and QNH',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'16L',magnetic_course:'163',gradient:'+12'}]
    }}
  }));
  assert.equal(r.R.hdg,'163');
  assert.equal(r.R.qnh,'29.70');
  assert.equal(Object.hasOwn(r.R,'slope'),false);
});

test('JSON OFP fills anti-ice from the matched departure runway',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'34R',magnetic_course:'343',anti_ice_setting:'OFF'},{identifier:'16L',magnetic_course:'163',anti_ice_setting:'ENG & WING'}]
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.aice,'ON');
  const off=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'16L',magnetic_course:'abc',anti_ice_setting:'OFF'}]
    }}
  }));
  assert.equal(Object.hasOwn(off.R,'hdg'),false);
  assert.equal(off.R.aice,'OFF');
});

test('JSON OFP omits anti-ice when invalid or the runway is unmatched',()=>{
  for(const anti of ['AUTO','','BOGUS']){
    const r=ofpRead(baseOfp({
      origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
      tlr:{takeoff:{
        conditions:{planned_runway:'16L',altimeter:'29.70'},
        runway:[{identifier:'16L',magnetic_course:'163',anti_ice_setting:anti}]
      }}
    }));
    assert.equal(Object.hasOwn(r.R,'aice'),false);
  }
  const unmatched=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'34R',magnetic_course:'343',anti_ice_setting:'ON'}]
    }}
  }));
  assert.equal(Object.hasOwn(unmatched.R,'aice'),false);
});

test('XML OFP fills anti-ice from the matched departure runway',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter></conditions>
    <runway><identifier>34R</identifier><magnetic_course>343</magnetic_course><anti_ice_setting>OFF</anti_ice_setting></runway>
    <runway><identifier>16L</identifier><magnetic_course>163</magnetic_course><anti_ice_setting>ON</anti_ice_setting></runway>
  </takeoff></tlr>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(r.R.aice,'ON');
  const bad=xml.replace('<anti_ice_setting>ON</anti_ice_setting>','<anti_ice_setting>AUTO</anti_ice_setting>');
  assert.equal(Object.hasOwn(ofpRead(bad).R,'aice'),false);
});

test('JSON OFP fills runway wind from TLR takeoff conditions',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70',wind_direction:'25',wind_speed:'5'},
      runway:[{identifier:'16L',magnetic_course:'163'}]
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.rwwind,'025/5');
  assert.equal(r.R.qnh,'29.70');
});

test('JSON OFP omits invalid or absent runway wind',()=>{
  for(const [d,w] of [['361','12'],['abc','12'],['250','401'],['250','abc']]){
    const r=ofpRead(baseOfp({
      origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
      tlr:{takeoff:{
        conditions:{planned_runway:'16L',altimeter:'29.70',wind_direction:d,wind_speed:w},
        runway:[{identifier:'16L',magnetic_course:'163'}]
      }}
    }));
    assert.equal(r.err,undefined);
    assert.equal(Object.hasOwn(r.R,'rwwind'),false);
    assert.equal(r.R.qnh,'29.70');
  }
  const absent=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'16L',magnetic_course:'163'}]
    }}
  }));
  assert.equal(Object.hasOwn(absent.R,'rwwind'),false);
});

test('JSON OFP fills OAT and SEL from TLR takeoff conditions and runway',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70',temperature:'13'},
      runway:[{identifier:'16L',magnetic_course:'163',flex_temperature:'49'}]
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.oat,'13');
  assert.equal(r.R.sel,'49');
  const neg=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70',temperature:'-2'},
      runway:[{identifier:'16L',magnetic_course:'163',flex_temperature:'-5'}]
    }}
  }));
  assert.equal(neg.R.oat,'-2');
  assert.equal(neg.R.sel,'-5');
});

test('JSON OFP omits invalid or absent OAT and SEL',()=>{
  for(const t of ['61','-61','13.5','abc']){
    const r=ofpRead(baseOfp({
      origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
      tlr:{takeoff:{
        conditions:{planned_runway:'16L',altimeter:'29.70',temperature:t},
        runway:[{identifier:'16L',magnetic_course:'163',flex_temperature:'49'}]
      }}
    }));
    assert.equal(r.err,undefined);
    assert.equal(Object.hasOwn(r.R,'oat'),false);
    assert.equal(r.R.sel,'49');
  }
  const absent=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[{identifier:'16L',magnetic_course:'163',flex_temperature:'49'}]
    }}
  }));
  assert.equal(Object.hasOwn(absent.R,'oat'),false);
  assert.equal(absent.R.sel,'49');
  for(const t of ['100','-61','49.5','abc']){
    const r=ofpRead(baseOfp({
      origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
      tlr:{takeoff:{
        conditions:{planned_runway:'16L',altimeter:'29.70'},
        runway:[{identifier:'16L',magnetic_course:'163',flex_temperature:t}]
      }}
    }));
    assert.equal(Object.hasOwn(r.R,'sel'),false,String(t));
  }
});

test('JSON OFP fills takeoff thrust from TLR takeoff runway',()=>{
  for(const [t,want] of [['D-TO2','TO-2'],['TO-2','TO-2'],['TO-1','TO-1'],['FULL','TO'],['AUTO','']]){
    const r=ofpRead(baseOfp({
      origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
      tlr:{takeoff:{
        conditions:{planned_runway:'16L',altimeter:'29.70'},
        runway:[{identifier:'16L',magnetic_course:'163',thrust_setting:t}]
      }}
    }));
    assert.equal(r.err,undefined);
    if(want)assert.equal(r.R.thrust,want,t);else assert.equal(Object.hasOwn(r.R,'thrust'),false,t);
  }
});

test('JSON OFP accepts a single runway object defensively',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'24'},
    tlr:{takeoff:{
      conditions:{planned_runway:'24',altimeter:'29.80'},
      runway:{identifier:'24',magnetic_course:'245'}
    }}
  }));
  assert.equal(r.R.hdg,'245');
  assert.equal(r.R.qnh,'29.80');
});

test('XML OFP fills runway heading and QNH from repeated TLR takeoff runways',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><elevation>80</elevation><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter></conditions>
    <runway><identifier>34R</identifier><magnetic_course>343</magnetic_course><gradient>+1.0</gradient></runway>
    <runway><identifier>16L</identifier><magnetic_course>163</magnetic_course><gradient>-0.2</gradient></runway>
  </takeoff></tlr>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(r.R.hdg,'163');
  assert.equal(r.R.qnh,'29.70');
  assert.equal(r.R.slope,'-0.2');
});

test('XML OFP fills runway wind from TLR takeoff conditions',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><elevation>80</elevation><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter><wind_direction>250</wind_direction><wind_speed>12</wind_speed></conditions>
    <runway><identifier>16L</identifier><magnetic_course>163</magnetic_course></runway>
  </takeoff></tlr>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(r.R.rwwind,'250/12');
  assert.equal(r.R.qnh,'29.70');
});

test('XML OFP omits invalid or absent runway wind',()=>{
  const base=(wind)=>`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><elevation>80</elevation><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter>${wind}</conditions>
    <runway><identifier>16L</identifier><magnetic_course>163</magnetic_course></runway>
  </takeoff></tlr>
</ofp>`;
  for(const wind of ['<wind_direction>361</wind_direction><wind_speed>12</wind_speed>','<wind_direction>250</wind_direction><wind_speed>401</wind_speed>','<wind_direction>abc</wind_direction><wind_speed>12</wind_speed>','']){
    const r=ofpRead(base(wind));
    assert.equal(r.err,undefined);
    assert.equal(Object.hasOwn(r.R,'rwwind'),false);
    assert.equal(r.R.qnh,'29.70');
  }
});

test('XML OFP fills OAT and SEL from TLR takeoff conditions and runway',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><elevation>80</elevation><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter><temperature>13</temperature></conditions>
    <runway><identifier>16L</identifier><magnetic_course>163</magnetic_course><flex_temperature>49</flex_temperature></runway>
  </takeoff></tlr>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(r.R.oat,'13');
  assert.equal(r.R.sel,'49');
});

test('XML OFP omits invalid or absent OAT and SEL',()=>{
  const xml=t=>`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><elevation>80</elevation><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter>${t}</conditions>
    <runway><identifier>16L</identifier><magnetic_course>163</magnetic_course><flex_temperature>49</flex_temperature></runway>
  </takeoff></tlr>
</ofp>`;
  for(const t of ['<temperature>61</temperature>','<temperature>-61</temperature>','<temperature>13.5</temperature>','<temperature>abc</temperature>','']){
    const r=ofpRead(xml(t));
    assert.equal(r.err,undefined);
    assert.equal(Object.hasOwn(r.R,'oat'),false);
    assert.equal(r.R.sel,'49');
  }
  for(const f of ['100','-61','49.5','abc']){
    const r=ofpRead(xml('').replace('<flex_temperature>49</flex_temperature>',`<flex_temperature>${f}</flex_temperature>`));
    assert.equal(Object.hasOwn(r.R,'sel'),false,f);
  }
});

test('XML OFP fills takeoff thrust from TLR takeoff runway',()=>{
  const xml=t=>`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><elevation>80</elevation><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter></conditions>
    <runway><identifier>16L</identifier><magnetic_course>163</magnetic_course><thrust_setting>${t}</thrust_setting></runway>
  </takeoff></tlr>
</ofp>`;
  assert.equal(ofpRead(xml('D-TO2')).R.thrust,'TO-2');
  assert.equal(ofpRead(xml('TO-2')).R.thrust,'TO-2');
  assert.equal(ofpRead(xml('D-TO1')).R.thrust,'TO-1');
  assert.equal(ofpRead(xml('FULL')).R.thrust,'TO');
  for(const t of ['AUTO','TO-3','abc']){
    const r=ofpRead(xml(t));
    assert.equal(r.err,undefined);
    assert.equal(Object.hasOwn(r.R,'thrust'),false,t);
  }
});

test('JSON OFP fills all structured TLR takeoff performance fields',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70',wind_direction:'250',wind_speed:'12',temperature:'13'},
      runway:[{identifier:'16L',magnetic_course:'163',gradient:'-0.2',anti_ice_setting:'ENG & WING',flap_setting:'FLAPS 5',thrust_setting:'D-TO2',flex_temperature:'49',speeds_v1:'140',speeds_vr:'142',speeds_v2:'150'}]
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.hdg,'163');
  assert.equal(r.R.slope,'-0.2');
  assert.equal(r.R.aice,'ON');
  assert.equal(r.R.qnh,'29.70');
  assert.equal(r.R.rwwind,'250/12');
  assert.equal(r.R.oat,'13');
  assert.equal(r.R.toflaps,'5');
  assert.equal(r.R.thrust,'TO-2');
  assert.equal(r.R.v1,'140');
  assert.equal(r.R.vr,'142');
  assert.equal(r.R.v2,'150');
  assert.equal(r.R.sel,'49');
});

test('XML OFP fills all structured TLR takeoff performance fields',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><elevation>80</elevation><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter><wind_direction>250</wind_direction><wind_speed>12</wind_speed><temperature>13</temperature></conditions>
    <runway><identifier>16L</identifier><magnetic_course>163</magnetic_course><gradient>-0.2</gradient><anti_ice_setting>OFF</anti_ice_setting><flap_setting>5</flap_setting><thrust_setting>D-TO1</thrust_setting><flex_temperature>48</flex_temperature><speeds_v1>141</speeds_v1><speeds_vr>143</speeds_vr><speeds_v2>151</speeds_v2></runway>
  </takeoff></tlr>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(r.R.hdg,'163');
  assert.equal(r.R.slope,'-0.2');
  assert.equal(r.R.aice,'OFF');
  assert.equal(r.R.qnh,'29.70');
  assert.equal(r.R.rwwind,'250/12');
  assert.equal(r.R.oat,'13');
  assert.equal(r.R.toflaps,'5');
  assert.equal(r.R.thrust,'TO-1');
  assert.equal(r.R.v1,'141');
  assert.equal(r.R.vr,'143');
  assert.equal(r.R.v2,'151');
  assert.equal(r.R.sel,'48');
});

test('JSON OFP bare runway match fills all structured TLR takeoff performance fields',()=>{
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'6'},
    tlr:{takeoff:{
      conditions:{planned_runway:'06',altimeter:'1021'},
      runway:[{identifier:'06L',magnetic_course:'63',gradient:'+0.4',anti_ice_setting:'ON',flap_setting:'1',thrust_setting:'TO-1',flex_temperature:'45',speeds_v1:'130',speeds_vr:'132',speeds_v2:'140'}]
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.rwy,'06');
  assert.equal(r.R.toflaps,'1');
  assert.equal(r.R.thrust,'TO-1');
  assert.equal(r.R.v1,'130');
  assert.equal(r.R.vr,'132');
  assert.equal(r.R.v2,'140');
  assert.equal(r.R.sel,'45');
  assert.equal(r.R.hdg,'063');
  assert.equal(r.R.slope,'+0.4');
  assert.equal(r.R.aice,'ON');
  assert.equal(r.R.qnh,'30.15');
});

test('JSON OFP ignores invalid or out-of-range structured TLR takeoff performance',()=>{
  const bad={identifier:'16L',magnetic_course:'163',flap_setting:'FLAPS 30',thrust_setting:'AUTO',flex_temperature:'100',speeds_v1:'79',speeds_vr:'251',speeds_v2:'99'};
  const r=ofpRead(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    tlr:{takeoff:{
      conditions:{planned_runway:'16L',altimeter:'29.70'},
      runway:[bad]
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.hdg,'163');
  for(const k of ['toflaps','thrust','sel','v1','vr','v2'])assert.equal(Object.hasOwn(r.R,k),false,k);
  for(const [k,v] of [['flap_setting','LDG'],['speeds_v1','80.5'],['speeds_vr','abc'],['speeds_v2','251']]){
    const q=ofpRead(baseOfp({
      origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
      tlr:{takeoff:{conditions:{planned_runway:'16L',altimeter:'29.70'},runway:[{identifier:'16L',magnetic_course:'163',[k]:v}]}}
    }));
    const field={flap_setting:'toflaps',speeds_v1:'v1',speeds_vr:'vr',speeds_v2:'v2'}[k];
    assert.equal(Object.hasOwn(q.R,field),false,String(v));
  }
});

test('XML OFP leaves slope absent when the takeoff runway does not match',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code><plan_rwy>16L</plan_rwy></origin>
  <destination><icao_code>EHAM</icao_code></destination>
  <tlr><takeoff>
    <conditions><planned_runway>16L</planned_runway><altimeter>29.70</altimeter></conditions>
    <runway><identifier>34R</identifier><magnetic_course>343</magnetic_course><gradient>+0.4</gradient></runway>
  </takeoff></tlr>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r.R,'hdg'),false);
  assert.equal(Object.hasOwn(r.R,'slope'),false);
  assert.equal(r.R.qnh,'29.70');
});

test('XML OFP leaves hdg and qnh absent without TLR takeoff',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code></origin>
  <destination><icao_code>EHAM</icao_code></destination>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r.R,'hdg'),false);
  assert.equal(Object.hasOwn(r.R,'qnh'),false);
});


test('approach checklist ALTIMETERS prefills Arrival QNH and falls back to takeoff QNH',()=>{
  const m=/function autoVal\([\s\S]*?\n/.exec(src);
  assert.ok(m);
  const autoVal=new Function('S',`${m[0]};return autoVal`)({set:{qnh:'29.92',arrqnh:'30.06'}});
  assert.equal(autoVal({t:'ALTIMETERS',p:{id:'approach'}},'ALTIMETERS'),'30.06');
  const fallback=new Function('S',`${m[0]};return autoVal`)({set:{qnh:'29.92'}});
  assert.equal(fallback({t:'ALTIMETERS',p:{id:'approach'}},'ALTIMETERS'),'29.92');
  assert.equal(fallback({t:'ALTIMETERS',p:{id:'departure'}},'ALTIMETERS'),'29.92');
});

test('ofpLandHtml reads landing runway and Arrival QNH in hPa and ignores invalid values',()=>{
  const block=`LANDING PERFORMANCE
RUNWAY AND WEATHER:
   RWY       06L/+0     QNH       1021
INPUTS: FLAPS 30
MESSAGES: NONE`;
  assert.equal(ofpLandHtml(block).ldgrwy,'06L');
  assert.equal(ofpLandHtml(block).arrqnh,'30.15');
  const bad=ofpLandHtml(`LANDING PERFORMANCE
RWY 99 QNH 27.00
INPUTS: FLAPS 30
MESSAGES: NONE`);
  assert.equal(Object.hasOwn(bad,'ldgrwy'),false);
  assert.equal(Object.hasOwn(bad,'arrqnh'),false);
});

test('JSON OFP fills landing runway, Arrival QNH and performance from destination and TLR landing',()=>{
  const r=ofpRead(baseOfp({
    destination:{icao_code:'EHAM',elevation:'-11',plan_rwy:'27'},
    tlr:{landing:{
      conditions:{planned_runway:'27',altimeter:'30.06',surface_condition:'DRY',flap_setting:'30'},
      distance_dry:{speeds_vref:'139',flap_setting:'30',brake_setting:'AUTO 1'}
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(r.R.arrqnh,'30.06');
  assert.equal(r.R.ldgflaps,'30');
  assert.equal(r.R.vref,'139');
  assert.equal(r.R.ab,'1');
});

test('JSON OFP falls back to the TLR landing planned runway and normalises bare runway numbers',()=>{
  const r=ofpRead(baseOfp({
    destination:{icao_code:'EHAM',elevation:'-11'},
    tlr:{landing:{
      conditions:{planned_runway:'6',altimeter:'1021'},
      distance_dry:{speeds_vref:'139',flap_setting:'30',brake_setting:'AUTO 1'}
    }}
  }));
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.ldgrwy,'06');
  assert.equal(r.R.arrqnh,'30.15');
  assert.equal(r.R.ldgflaps,'30');
  assert.equal(r.R.vref,'139');
  assert.equal(r.R.ab,'1');
});

test('structured TLR landing falls back to the other distance block and normalises values',()=>{
  const wetFallback=ofpRead(baseOfp({
    tlr:{landing:{
      conditions:{surface_condition:'WET',flap_setting:'LDG'},
      distance_dry:{speeds_vref:'142.6',flap_setting:'FLAPS 30',brake_setting:'MAX AUTO'}
    }}
  }));
  assert.equal(wetFallback.err,undefined);
  assert.equal(wetFallback.R.vref,'143');
  assert.equal(wetFallback.R.ldgflaps,'30');
  assert.equal(wetFallback.R.ab,'MAX');
  const dryFallback=ofpRead(baseOfp({
    tlr:{landing:{
      conditions:{surface_condition:'DRY'},
      distance_wet:{speeds_vref:'160',flap_setting:'40',brake_setting:'A/BRK 2'}
    }}
  }));
  assert.equal(dryFallback.R.vref,'160');
  assert.equal(dryFallback.R.ldgflaps,'40');
  assert.equal(dryFallback.R.ab,'2');
  const both=ofpRead(baseOfp({
    tlr:{landing:{
      conditions:{surface_condition:'ICE',flap_setting:'LDG'},
      distance_dry:{speeds_vref:'999',brake_setting:'MAX MAN'},
      distance_wet:{speeds_vref:'155',flap_setting:'30',brake_setting:'AUTO 3'}
    }}
  }));
  assert.equal(both.R.vref,'155');
  assert.equal(both.R.ldgflaps,'30');
  assert.equal(both.R.ab,'3');
});

test('structured TLR landing normalises autobrake values and rejects manual braking',()=>{
  for(const [raw,want] of [['AUTO 1','1'],['AUTO 2','2'],['AUTO 3','3'],['A/BRK 1','1'],['A/BRK 2','2'],['A/BRK 3','3'],['OFF','OFF'],['1','1'],['2','2'],['3','3'],['MAX','MAX'],['MAX AUTO','MAX'],['AUTO MAX','MAX'],[' A/BRK MAX ','MAX']]){
    const r=ofpRead(baseOfp({tlr:{landing:{conditions:{surface_condition:'DRY'},distance_dry:{brake_setting:raw}}}}));
    assert.equal(r.R.ab,want,String(raw));
  }
  for(const raw of ['MAX MAN','AUTO MAX MAN','A/BRK 1 MAN','FULL','AUTO 4','']){
    const r=ofpRead(baseOfp({tlr:{landing:{conditions:{surface_condition:'DRY'},distance_dry:{brake_setting:raw}}}}));
    assert.equal(Object.hasOwn(r.R,'ab'),false,String(raw));
  }
});

test('JSON OFP keeps landing runway without TLR and leaves Arrival QNH absent',()=>{
  const r=ofpRead(baseOfp({
    destination:{icao_code:'EHAM',elevation:'-11',plan_rwy:'27'}
  }));
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(Object.hasOwn(r.R,'arrqnh'),false);
});

test('plan_html performance overrides structured landing values',()=>{
  const r=ofpRead(baseOfp({
    destination:{icao_code:'EHAM',elevation:'-11',plan_rwy:'18'},
    tlr:{landing:{conditions:{planned_runway:'18',altimeter:'30.00',surface_condition:'DRY'}}},
    text:{plan_html:HTML_OFP}
  }));
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(r.R.arrqnh,'30.06');
  assert.equal(r.R.ldgflaps,'30');
  assert.equal(r.R.vref,'139');
  assert.equal(r.R.ab,'1');
});

test('plan_html performance fills landing and takeoff values when structured values are absent',()=>{
  const r=ofpRead(baseOfp({text:{plan_html:HTML_OFP}}));
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.ldgflaps,'30');
  assert.equal(r.R.vref,'139');
  assert.equal(r.R.ab,'1');
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(r.R.arrqnh,'30.06');
  assert.equal(r.R.toflaps,'5');
  assert.equal(r.R.v1,'145');
});

test('XML OFP fills landing runway and Arrival QNH',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code></origin>
  <destination><icao_code>EHAM</icao_code><elevation>-11</elevation><plan_rwy>27</plan_rwy></destination>
  <tlr><landing><conditions><planned_runway>27</planned_runway><altimeter>30.06</altimeter><surface_condition>DRY</surface_condition></conditions></landing></tlr>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(Object.hasOwn(r,'land'),false);
  assert.equal(r.R.ldgrwy,'27');
  assert.equal(r.R.arrqnh,'30.06');
  for(const k of ['ldgflaps','vref','ab'])assert.equal(Object.hasOwn(r.R,k),false);
});

test('ofpApply fills imported performance fields, clears stale ones and omits the empty-performance note',()=>{
  const m=/function ofpApply\(txt\)\{[\s\S]*?\n(?=function clipPaste)/.exec(src);
  assert.ok(m);
  const S={qu:'inHg',set:{toflaps:'5',v1:'140',vr:'142',v2:'150',sel:'45',thrust:'TO-2',ldgflaps:'30',vref:'139',ab:'1',aice:'ON',rwy:'16L',slope:'+1.0',rwwind:'300/5',oat:'20'},flight:{}};
  let saved=false,toast='',undoOld=null;
  const ofpApply=new Function('S','ofpRead','qnhInUser','alertMsg','save','render','undoToast','$','requestAnimationFrame',`${m[0]};return ofpApply;`)(S,ofpRead,qnhInUser,()=>{},()=>{saved=true},()=>{},(msg,old)=>{toast=msg;undoOld=old},()=>null,()=>{});
  const r=ofpApply(baseOfp({
    origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'},
    destination:{icao_code:'EHAM',elevation:'-11',plan_rwy:'27'},
    general:{route:'DVR L9 KONAN'},
    tlr:{landing:{conditions:{planned_runway:'27',altimeter:'30.06',surface_condition:'DRY',flap_setting:'30'},distance_dry:{speeds_vref:'139',flap_setting:'30',brake_setting:'AUTO 1'}},takeoff:{conditions:{planned_runway:'16L',altimeter:'29.70',wind_direction:'250',wind_speed:'12',temperature:'13'},runway:[{identifier:'16L',magnetic_course:'163',gradient:'-0.2',flex_temperature:'49',anti_ice_setting:'OFF'}]}},
    weights:{pax_count:'120',est_zfw:'12000',est_tow:'14000',cargo:'2000'},
    fuel:{plan_ramp:'12500'},
    text:{plan_html:HTML_OFP}
  }));
  assert.equal(r,true);
  assert.equal(saved,true);
  assert.equal(S.set.toflaps,'5');
  assert.equal(S.set.v1,'145');
  assert.equal(S.set.sel,'49');
  assert.equal(S.set.ldgflaps,'30');
  assert.equal(S.set.vref,'139');
  assert.equal(S.set.ab,'1');
  for(const k of ['vr','v2','thrust'])assert.equal(Object.hasOwn(S.set,k),false);
  assert.equal(S.set.rwy,'16L');
  assert.equal(S.set.ldgrwy,'27');
  assert.equal(S.set.arrqnh,'30.06');
  assert.equal(S.set.qnh,'29.70');
  assert.equal(S.set.slope,'-0.2');
  assert.equal(S.set.rwwind,'250/12');
  assert.equal(S.set.oat,'13');
  assert.equal(S.set.aice,'OFF');
  assert.equal(S.set.pax,'120');
  assert.equal(S.set.fuel,'12.5');
  assert.equal(S.set.route,'DVR L9 KONAN');
  assert.equal(S.flight.from,'EGLL');
  assert.equal(S.flight.to,'EHAM');
  assert.ok(undoOld && undoOld.set.ldgflaps==='30' && undoOld.set.toflaps==='5' && undoOld.set.slope==='+1.0' && undoOld.set.rwwind==='300/5' && undoOld.set.sel==='45' && undoOld.set.thrust==='TO-2' && undoOld.set.oat==='20');
  assert.doesNotMatch(toast,/Performance fields left empty/);
  assert.doesNotMatch(toast,/SimBrief sent no takeoff or landing performance/);
});

test('ofpApply clears stale performance fields and notes when the OFP has no performance',()=>{
  const m=/function ofpApply\(txt\)\{[\s\S]*?\n(?=function clipPaste)/.exec(src);
  assert.ok(m);
  const S={qu:'inHg',set:{toflaps:'5',v1:'140',vr:'142',v2:'150',sel:'45',thrust:'TO-2',ldgflaps:'30',vref:'139',ab:'1',rwy:'16L'},flight:{}};
  let toast='';
  const ofpApply=new Function('S','ofpRead','qnhInUser','alertMsg','save','render','undoToast','$','requestAnimationFrame',`${m[0]};return ofpApply;`)(S,ofpRead,qnhInUser,()=>{},()=>{},()=>{},(msg)=>{toast=msg},()=>null,()=>{});
  assert.equal(ofpApply(baseOfp({origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'}})),true);
  for(const k of ['toflaps','v1','vr','v2','sel','thrust','ldgflaps','vref','ab'])assert.equal(Object.hasOwn(S.set,k),false,k);
  assert.equal(S.set.rwy,'16L');
  assert.match(toast,/SimBrief sent no takeoff or landing performance \(use the Read buttons\)\./);
  assert.doesNotMatch(toast,/Performance fields left empty/);
});

test('ofpApply clears stale anti-ice when the OFP has none',()=>{
  const m=/function ofpApply\(txt\)\{[\s\S]*?\n(?=function clipPaste)/.exec(src);
  assert.ok(m);
  const S={qu:'inHg',set:{aice:'ON',rwy:'16L'},flight:{}};
  const ofpApply=new Function('S','ofpRead','qnhInUser','alertMsg','save','render','undoToast','$','requestAnimationFrame',`${m[0]};return ofpApply;`)(S,ofpRead,qnhInUser,()=>{},()=>{},()=>{},()=>{},()=>null,()=>{});
  assert.equal(ofpApply(baseOfp({origin:{icao_code:'EGLL',elevation:'80',plan_rwy:'16L'}})),true);
  assert.equal(Object.hasOwn(S.set,'aice'),false);
  assert.equal(S.set.rwy,'16L');
});

test('hintOf shows ENG ON and ENG OFF for Before taxi anti-ice steps',()=>{
  const hs=src.indexOf('function hintOf(it)'),he=src.indexOf('function valHTML',hs);
  if(hs<0||he<0)throw new Error('Could not extract hintOf from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,he)}\nreturn hintOf;`)(S,ofpAice);
  for(const id of ['before-taxi-0-0','before-taxi-1-2']){
    assert.equal(mk({set:{aice:'ON'}})({id}),'ENG ON');
    assert.equal(mk({set:{aice:'OFF'}})({id}),'ENG OFF');
    assert.equal(mk({set:{aice:'AUTO'}})({id}),'');
    assert.equal(mk({set:{aice:''}})({id}),'');
    assert.equal(mk({})({id}),'');
  }
});

test('valHTML shows only the anti-ice value for the Before taxi ANTI-ICE steps',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal','ofpAice',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'',ofpAice);
  for(const id of ['before-taxi-0-0','before-taxi-1-2']){
    const it={id,v:'AS REQUIRED'};
    assert.equal(mkVal({set:{aice:'OFF'},vals:{}})(it),'<span class="av">ENG OFF</span>');
    assert.equal(mkVal({set:{aice:'ON'},vals:{}})(it),'<span class="av">ENG ON</span>');
    assert.equal(mkVal({set:{aice:'AUTO'},vals:{}})(it),'AS REQUIRED');
    assert.equal(mkVal({set:{},vals:{}})(it),'AS REQUIRED');
  }
});

test('hintOf shows takeoff flaps for the Before taxi flap lever step',()=>{
  const hs=src.indexOf('function hintOf(it)'),he=src.indexOf('function valHTML',hs);
  if(hs<0||he<0)throw new Error('Could not extract hintOf from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,he)}\nreturn hintOf;`)(S,ofpAice);
  assert.equal(mk({set:{toflaps:'5'}})({id:'before-taxi-0-2'}),'FLAPS 5');
  assert.equal(mk({set:{toflaps:''}})({id:'before-taxi-0-2'}),'');
  assert.equal(mk({set:{}})({id:'before-taxi-0-2'}),'');
  assert.equal(mk({})({id:'before-taxi-0-2'}),'');
  for(const id of ['before-taxi-0-0','before-taxi-1-2','takeoff-0-1','climb-1-2','arrival-0-0']){
    assert.equal(mk({set:{toflaps:'5'}})({id}),'');
  }
});

test('valHTML shows only the takeoff flaps value for the Before taxi FLAP LEVER step',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal','ofpAice',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'',ofpAice);
  const it={id:'before-taxi-0-2',v:'TAKEOFF FLAPS PER CDU AND PWB'};
  assert.equal(mkVal({set:{toflaps:'5'},vals:{}})(it),'<span class="av">FLAPS 5</span>');
  assert.equal(mkVal({set:{toflaps:'1'},vals:{}})(it),'<span class="av">FLAPS 1</span>');
  assert.equal(mkVal({set:{},vals:{}})(it),'TAKEOFF FLAPS PER CDU AND PWB');
});

test('hintOf shows landing flaps for the Before landing LANDING FLAPS steps',()=>{
  const hs=src.indexOf('function hintOf(it)'),he=src.indexOf('function valHTML',hs);
  if(hs<0||he<0)throw new Error('Could not extract hintOf from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,he)}\nreturn hintOf;`)(S,ofpAice);
  assert.equal(mk({set:{ldgflaps:'30'}})({id:'landing-0-2'}),'FLAPS 30, SET AT GLIDESLOPE CAPTURE');
  assert.equal(mk({set:{ldgflaps:'40'}})({id:'landing-0-2'}),'FLAPS 40, SET AT GLIDESLOPE CAPTURE');
  assert.equal(mk({set:{ldgflaps:'30'}})({id:'landing-0-a1'}),'FLAPS 30, SET BEFORE 500 FT, STABILIZED');
  assert.equal(mk({set:{ldgflaps:'30'}})({id:'landing-0-a3'}),'FLAPS 30, SET AT THE FINAL APPROACH FIX');
  for(const S of [{set:{ldgflaps:''}},{set:{}},{}]){
    for(const id of ['landing-0-2','landing-0-a1','landing-0-a3']){
      assert.equal(mk(S)({id}),'');
    }
  }
  assert.equal(mk({set:{ldgflaps:'30'}})({id:'landing-1-0'}),'');
});

test('valHTML shows the landing flaps and timing for the Before landing LANDING FLAPS step',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal','ofpAice',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'',ofpAice);
  const it={id:'landing-0-2',v:'SET AT GLIDESLOPE CAPTURE'};
  assert.equal(mkVal({set:{ldgflaps:'30'},vals:{}})(it),'<span class="av">FLAPS 30, SET AT GLIDESLOPE CAPTURE</span>');
  assert.equal(mkVal({set:{ldgflaps:'40'},vals:{}})(it),'<span class="av">FLAPS 40, SET AT GLIDESLOPE CAPTURE</span>');
  assert.equal(mkVal({set:{},vals:{}})(it),'SET AT GLIDESLOPE CAPTURE');
});

test('hintOf shows MCP speed in knots for the Pre-start MCP SPEED step',()=>{
  const hs=src.indexOf('function hintOf(it)'),he=src.indexOf('function valHTML',hs);
  if(hs<0||he<0)throw new Error('Could not extract hintOf from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,he)}\nreturn hintOf;`)(S,ofpAice);
  assert.equal(mk({set:{v2:'140'}})({id:'before-start-0-1'}),'140 (V2) + 14 (10%) = 154 KTS');
  assert.equal(mk({set:{v2:'145'}})({id:'before-start-0-1'}),'145 (V2) + 15 (10%) = 160 KTS');
  assert.equal(mk({set:{v2:'142'}})({id:'before-start-0-1'}),'142 (V2) + 14 (10%) = 156 KTS');
  assert.equal(mk({set:{v2:'100'}})({id:'before-start-0-1'}),'100 (V2) + 10 (10%) = 110 KTS');
  assert.equal(mk({set:{v2:'250'}})({id:'before-start-0-1'}),'250 (V2) + 25 (10%) = 275 KTS');
  for(const S of [{set:{v2:''}},{set:{v2:'99'}},{set:{v2:'251'}},{set:{v2:'abc'}},{set:{}},{}]){
    assert.equal(mk(S)({id:'before-start-0-1'}),'');
  }
  assert.equal(mk({set:{v2:'140'}})({id:'before-start-0-3'}),'');
  assert.equal(mk({set:{v2:'140'}})({id:'before-start-0-2'}),'');
});

test('valHTML shows only the MCP speed value for the Pre-start MCP SPEED step',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'');
  const it={id:'before-start-0-1',v:'V2 + 10%'};
  assert.equal(mkVal({set:{v2:'162'},vals:{}})(it),'<span class="av">162 (V2) + 16 (10%) = 178 KTS</span>');
  assert.equal(mkVal({set:{v2:'140'},vals:{}})(it),'<span class="av">140 (V2) + 14 (10%) = 154 KTS</span>');
  for(const S of [{set:{v2:''},vals:{}},{set:{v2:'99'},vals:{}},{set:{v2:'abc'},vals:{}},{set:{},vals:{}}]){
    const empty=mkVal(S)(it);
    assert.equal(empty,'V2 + 10%');
    assert.equal(empty.includes('<small class="vh">'),false);
  }
});

test('hintOf and valHTML show the SimBrief transition altitude for the Climb ALTIMETERS step',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,vs)}\nreturn hintOf;`)(S,ofpAice);
  assert.equal(mk({set:{ta:'7000'}})({id:'climb-1-2'}),'STD AT 7000 FT');
  assert.equal(mk({set:{ta:'5000'}})({id:'climb-1-2'}),'STD AT 5000 FT');
  assert.equal(mk({set:{ta:''}})({id:'climb-1-2'}),'');
  assert.equal(mk({set:{ta:'7000'}})({id:'arrival-0-0'}),'');
  assert.equal(mk({set:{tl:'14000'}})({id:'arrival-0-0'}),'QNH AT 14000 FT');
  assert.equal(mk({set:{tl:'6000'}})({id:'arrival-0-0'}),'QNH AT 6000 FT');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal','ofpAice',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'',ofpAice);
  const it={id:'climb-1-2',v:'STD AT TRANSITION ALTITUDE'};
  assert.equal(mkVal({set:{ta:'7000'},vals:{}})(it),'<span class="av">STD AT 7000 FT</span>');
  assert.equal(mkVal({set:{},vals:{}})(it),'STD AT TRANSITION ALTITUDE');
  const arr={id:'arrival-0-0',v:'SET QNH AT TRANSITION'};
  assert.equal(mkVal({set:{tl:'14000'},vals:{}})(arr),'<span class="av">QNH AT 14000 FT</span>');
  assert.equal(mkVal({set:{},vals:{}})(arr),'SET QNH AT TRANSITION');
});

test('hintOf shows runway heading for the Pre-start HEADING step',()=>{
  const hs=src.indexOf('function hintOf(it)'),he=src.indexOf('function valHTML',hs);
  if(hs<0||he<0)throw new Error('Could not extract hintOf from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,he)}\nreturn hintOf;`)(S,ofpAice);
  const it={id:'before-start-0-hdg'};
  assert.equal(mk({set:{hdg:'163'}})(it),'163°');
  assert.equal(mk({set:{hdg:'5'}})(it),'005°');
  assert.equal(mk({set:{hdg:360}})(it),'360°');
  assert.equal(mk({set:{hdg:'1'}})(it),'001°');
  assert.equal(mk({set:{hdg:'97'}})(it),'097°');
  for(const S of [{set:{hdg:''}},{set:{hdg:'0'}},{set:{hdg:'361'}},{set:{hdg:'abc'}},{set:{}},{}]){
    assert.equal(mk(S)(it),'');
  }
  assert.equal(mk({set:{hdg:'163'}})({id:'before-start-0-alt'}),'');
  assert.equal(mk({set:{hdg:'163'}})({id:'before-start-0-1'}),'');
});

test('valHTML shows only the runway heading value for the Pre-start RUNWAY HEADING step',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'');
  const it={id:'before-start-0-hdg',v:'RUNWAY HEADING'};
  assert.equal(mkVal({set:{hdg:'163'},vals:{}})(it),'<span class="av">163°</span>');
  assert.equal(mkVal({set:{hdg:'97'},vals:{}})(it),'<span class="av">097°</span>');
  const empty=mkVal({set:{hdg:''},vals:{}})(it);
  assert.equal(empty,'RUNWAY HEADING');
  assert.equal(empty.includes('<small class="vh">'),false);
});

test('hintOf shows landing flaps and VREF for the Descent CDU step',()=>{
  const hs=src.indexOf('function hintOf(it)'),he=src.indexOf('function valHTML',hs);
  if(hs<0||he<0)throw new Error('Could not extract hintOf from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,he)}\nreturn hintOf;`)(S,ofpAice);
  const h=mk({set:{ldgflaps:'30',vref:'139'}});
  assert.equal(h({id:'descent-0-2'}),'FLAPS 30, VREF 139');
  assert.equal(mk({set:{ldgflaps:'30'}})({id:'descent-0-2'}),'FLAPS 30');
  assert.equal(mk({set:{vref:'139'}})({id:'descent-0-2'}),'VREF 139');
  assert.equal(mk({set:{}})({id:'descent-0-2'}),'');
  assert.equal(mk({})({id:'descent-0-2'}),'');
  assert.equal(h({id:'descent-0-1'}),'');
  assert.equal(h({id:'before-taxi-0-2'}),'');
  const ov=mk({set:{ldgflaps:'30',vref:'139'},vals:{'descent-1-3-v0':'145'}});
  assert.equal(ov({id:'descent-0-2'}),'FLAPS 30, VREF 145');
  assert.equal(mk({set:{ldgflaps:'30',vref:'139'},vals:{'descent-1-3-v0':''}})({id:'descent-0-2'}),'FLAPS 30, VREF 139');
  assert.equal(mk({set:{ldgflaps:'30'},vals:{'descent-1-3-v0':'145'}})({id:'descent-0-2'}),'FLAPS 30, VREF 145');
  assert.equal(mk({set:{},vals:{'descent-1-3-v0':'145'}})({id:'descent-0-2'}),'VREF 145');
  assert.equal(mk({set:{vref:'139'},vals:{}})({id:'descent-0-2'}),'VREF 139');
});

test('hintOf shows flight altitude and landing altitude in feet for the Preflight cabin pressurization panel step',()=>{
  const hs=src.indexOf('function hintOf(it)'),he=src.indexOf('function valHTML',hs);
  if(hs<0||he<0)throw new Error('Could not extract hintOf from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,he)}\nreturn hintOf;`)(S,ofpAice);
  const h=mk({set:{fl:'350',landalt:'430'}});
  assert.equal(h({id:'preflight-0-45'}),'FLT ALT 35000 FT, LAND ALT 450 FT, MODE AUTO');
  assert.equal(mk({set:{fl:'350'}})({id:'preflight-0-45'}),'FLT ALT 35000 FT, MODE AUTO');
  assert.equal(mk({set:{fl:'320'}})({id:'preflight-0-45'}),'FLT ALT 32000 FT, MODE AUTO');
  assert.equal(mk({set:{landalt:'430'}})({id:'preflight-0-45'}),'LAND ALT 450 FT, MODE AUTO');
  assert.equal(mk({set:{landalt:'420'}})({id:'preflight-0-45'}),'LAND ALT 400 FT, MODE AUTO');
  assert.equal(mk({set:{landalt:'425'}})({id:'preflight-0-45'}),'LAND ALT 450 FT, MODE AUTO');
  assert.equal(mk({set:{landalt:'-11'}})({id:'preflight-0-45'}),'LAND ALT 0 FT, MODE AUTO');
  assert.equal(mk({set:{landalt:'0'}})({id:'preflight-0-45'}),'LAND ALT 0 FT, MODE AUTO');
  assert.equal(mk({set:{landalt:''}})({id:'preflight-0-45'}),'');
  assert.equal(mk({set:{landalt:'abc'}})({id:'preflight-0-45'}),'');
  assert.equal(mk({set:{fl:'350',landalt:'abc'}})({id:'preflight-0-45'}),'FLT ALT 35000 FT, MODE AUTO');
  assert.equal(mk({set:{fl:'abc',landalt:'430'}})({id:'preflight-0-45'}),'LAND ALT 450 FT, MODE AUTO');
  assert.equal(mk({set:{fl:'abc'}})({id:'preflight-0-45'}),'');
  assert.equal(mk({set:{}})({id:'preflight-0-45'}),'');
  assert.equal(mk({})({id:'preflight-0-45'}),'');
  assert.equal(h({id:'descent-0-2'}),'');
  assert.equal(h({id:'before-taxi-0-2'}),'');
});

test('valHTML shows only the flight and landing altitude value for the Preflight cabin pressurization panel step',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'');
  const it={id:'preflight-0-45',v:'FLT ALT AND LAND ALT SET, MODE AUTO'};
  assert.equal(mkVal({set:{fl:'320',landalt:'0'},vals:{}})(it),'<span class="av">FLT ALT 32000 FT, LAND ALT 0 FT, MODE AUTO</span>');
  assert.equal(mkVal({set:{},vals:{}})(it),'FLT ALT AND LAND ALT SET, MODE AUTO');
});

test('valHTML shows only the landing flaps and VREF value for the Descent CDU step',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'');
  const it={id:'descent-0-2',v:'SET LANDING FLAPS AND VREF'};
  assert.equal(mkVal({set:{ldgflaps:'30',vref:'139'},vals:{}})(it),'<span class="av">FLAPS 30, VREF 139</span>');
  assert.equal(mkVal({set:{ldgflaps:'30',vref:'139'},vals:{'descent-1-3-v0':'145'}})(it),'<span class="av">FLAPS 30, VREF 145</span>');
  assert.equal(mkVal({set:{ldgflaps:'30'},vals:{}})(it),'<span class="av">FLAPS 30</span>');
  assert.equal(mkVal({set:{vref:'139'},vals:{}})(it),'<span class="av">VREF 139</span>');
  const empty=mkVal({set:{},vals:{}})(it);
  assert.equal(empty,'SET LANDING FLAPS AND VREF');
  assert.equal(empty.includes('<small class="vh">'),false);
  const mkStub=(S,hintOf)=>new Function('S','esc','autoVal','hintOf',`${src.slice(vs,ve)}\nreturn valHTML;`)(S,esc,()=>'',hintOf);
  assert.equal(mkStub({},()=>'FLAPS 5')({id:'before-taxi-9-9',v:'SET FLAPS'}),'SET FLAPS<small class="vh">FLAPS 5</small>');
});

test('hintOf shows autobrake for the Descent autobrake step',()=>{
  const hs=src.indexOf('function hintOf(it)'),he=src.indexOf('function valHTML',hs);
  if(hs<0||he<0)throw new Error('Could not extract hintOf from index.html');
  const mk=S=>new Function('S','ofpAice',`${src.slice(hs,he)}\nreturn hintOf;`)(S,ofpAice);
  assert.equal(mk({set:{ab:'2'}})({id:'descent-0-5'}),'2');
  assert.equal(mk({set:{ab:'MAX'}})({id:'descent-0-5'}),'MAX');
  assert.equal(mk({set:{ab:'OFF'}})({id:'descent-0-5'}),'OFF');
  assert.equal(mk({set:{ab:''}})({id:'descent-0-5'}),'');
  assert.equal(mk({set:{}})({id:'descent-0-5'}),'');
  assert.equal(mk({})({id:'descent-0-5'}),'');
  assert.equal(mk({set:{ab:'2'},vals:{'descent-1-2-v0':'3'}})({id:'descent-0-5'}),'3');
  assert.equal(mk({set:{ab:'2'},vals:{'descent-1-2-v0':''}})({id:'descent-0-5'}),'2');
  assert.equal(mk({set:{ab:'2'}})({id:'descent-0-2'}),'');
  assert.equal(mk({set:{ldgflaps:'30',vref:'139'}})({id:'descent-0-5'}),'');
});

test('valHTML shows only the autobrake value for the Descent autobrake step',()=>{
  const hs=src.indexOf('function hintOf(it)'),vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(hs<0||vs<0||ve<0)throw new Error('Could not extract hintOf and valHTML from index.html');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const mkVal=S=>new Function('S','esc','autoVal',`${src.slice(hs,ve)}\nreturn valHTML;`)(S,esc,()=>'');
  const it={id:'descent-0-5',v:'1, 2, 3 OR MAX AS NEEDED'};
  assert.equal(mkVal({set:{ab:'2'},vals:{}})(it),'<span class="av">2</span>');
  const empty=mkVal({set:{ab:''},vals:{}})(it);
  assert.equal(empty,'1, 2, 3 OR MAX AS NEEDED');
  assert.equal(empty.includes('<small class="vh">'),false);
});

test('syncStepVals refreshes visible step values and hints without touching focused rows or using render',()=>{
  const vs=src.indexOf('function valHTML'),ve=src.indexOf('function planeHTML',vs);
  if(vs<0||ve<0)throw new Error('Could not extract valHTML and syncStepVals from index.html');
  const slice=src.slice(vs,ve);
  const ITEMS={'descent-0-2':{id:'descent-0-2',t:'CDU',v:'SET LANDING FLAPS AND VREF'},'descent-1-3':{id:'descent-1-3',t:'LANDING DATA',v:'VREF ___, MINIMUMS ___'}};
  const hintOf=it=>it.id==='descent-0-2'?'FLAPS 30, VREF 139':'';
  const esc=s=>String(s);
  const run=(S,rows,active,flv,flowItems,flowIdx)=>{
    const main={querySelector:sel=>sel==='.flv'?flv:null};
    const $=sel=>sel==='#main'?main:null;
    const $$=()=>rows;
    const document={activeElement:active};
    new Function('S','esc','autoVal','hintOf','$','$$','document','ITEMS','flowItems','flowIdx',`${slice}\nreturn syncStepVals;`)(S,esc,()=>'',hintOf,$,$$,document,ITEMS,flowItems,flowIdx)();
  };
  const mkRow=(id,contains=()=>false)=>{const val={innerHTML:'keep'};return{dataset:{id},val,querySelector:sel=>sel==='.val'?val:null,contains}};
  const row0=mkRow('descent-0-2');
  const activeRow={};
  const row1=mkRow('descent-1-3',x=>x===activeRow);
  const S={ui:'checklist',set:{ldgflaps:'30',vref:'139'},vals:{}};
  run(S,[row0,row1],activeRow,null,()=>[],()=>0);
  assert.equal(row0.val.innerHTML,'<span class="av">FLAPS 30, VREF 139</span>');
  assert.equal(row1.val.innerHTML,'keep');
  const row2=mkRow('descent-0-2',x=>x===activeRow);
  run(S,[row2],activeRow,null,()=>[],()=>0);
  assert.equal(row2.val.innerHTML,'keep');
  const flv={innerHTML:'keep',contains:()=>false};
  const cdItem=ITEMS['descent-0-2'];
  run({ui:'flow',set:{ldgflaps:'30',vref:'139'},vals:{}},[],null,flv,()=>[cdItem],()=>0);
  assert.equal(flv.innerHTML,'<span class="av">FLAPS 30, VREF 139</span>');
});

test('perfErr reports empty clipboard for both kinds',()=>{
  assert.equal(perfErr('takeoff',''),'The clipboard is empty. Copy a SimBrief TAKEOFF PERFORMANCE block first.');
  assert.equal(perfErr('takeoff','   \n  '),'The clipboard is empty. Copy a SimBrief TAKEOFF PERFORMANCE block first.');
  assert.equal(perfErr('landing',''),'The clipboard is empty. Copy a SimBrief LANDING PERFORMANCE block first.');
  assert.equal(perfErr('landing','   '),'The clipboard is empty. Copy a SimBrief LANDING PERFORMANCE block first.');
});

test('perfErr detects wrong performance block in both directions',()=>{
  assert.equal(perfErr('takeoff',REAL_LANDING),'That is landing performance data. Use Read landing from SimBrief in Arrival data.');
  assert.equal(perfErr('landing',`TAKEOFF PERFORMANCE
RUNWAY AND WEATHER:
QNH 1021
OUTPUTS: FLAPS 5 V1 145 VR 148 V2 152
MESSAGES: NONE`),'That is takeoff performance data. Use Read takeoff from SimBrief in Takeoff Performance.');
});

test('perfErr reports unrecognized text for both kinds',()=>{
  assert.equal(perfErr('takeoff','hello world'),'That clipboard text has no takeoff flaps, V-speeds, QNH, runway heading, runway slope, runway wind, takeoff thrust, SEL temperature, OAT or anti-ice.');
  assert.equal(perfErr('landing','hello world'),'That clipboard text has no landing runway, QNH, landing flaps, VREF or autobrake values.');
  assert.equal(perfErr('takeoff','LANDING PERFORMANCE\nTAKEOFF PERFORMANCE\nNOTHING'),'That clipboard text has no takeoff flaps, V-speeds, QNH, runway heading, runway slope, runway wind, takeoff thrust, SEL temperature, OAT or anti-ice.');
  assert.equal(perfErr('takeoff',`TAKEOFF PERFORMANCE
THRUST AUTO
MESSAGES: NONE`),'That clipboard text has no takeoff flaps, V-speeds, QNH, runway heading, runway slope, runway wind, takeoff thrust, SEL temperature, OAT or anti-ice.');
  assert.equal(perfErr('landing','LANDING PERFORMANCE\nTAKEOFF PERFORMANCE\nNOTHING'),'That clipboard text has no landing runway, QNH, landing flaps, VREF or autobrake values.');
});

test('perfErr returns empty message for valid blocks and computes both-block text normally',()=>{
  assert.equal(perfErr('landing',REAL_LANDING),'');
  assert.equal(perfErr('takeoff',`TAKEOFF PERFORMANCE
QNH 1021
OUTPUTS: FLAPS 5 V1 145 VR 148 V2 152
MESSAGES: NONE`),'');
  assert.equal(perfErr('takeoff',`TAKEOFF PERFORMANCE
RWY 27R/+0.4
MESSAGES: NONE`),'');
  assert.equal(perfErr('takeoff',`TAKEOFF PERFORMANCE
WIND 250/12
MESSAGES: NONE`),'');
  assert.equal(perfErr('takeoff',`TAKEOFF PERFORMANCE
OAT 13
MESSAGES: NONE`),'');
  assert.equal(perfErr('takeoff',`TAKEOFF PERFORMANCE
SEL TEMP 49
MESSAGES: NONE`),'');
  assert.equal(perfErr('takeoff',`TAKEOFF PERFORMANCE
THRUST D-TO2
MESSAGES: NONE`),'');
  assert.equal(perfErr('takeoff',`TAKEOFF PERFORMANCE
QNH 1021
OUTPUTS: FLAPS 5 V1 145 VR 148 V2 152
LANDING PERFORMANCE
VAPP 144 VREF ADD 5 FLAPS 30 BRAKES A/BRK 1`),'');
  assert.equal(perfErr('landing',`TAKEOFF PERFORMANCE
QNH 1021
LANDING PERFORMANCE
VAPP 144 VREF ADD 5 FLAPS 30 BRAKES A/BRK 1`),'');
});


test('JSON OFP converts KG fuel and weights to LB',()=>{
  const r=ofpRead(baseOfp({
    params:{units:'kgs'},
    fuel:{plan_ramp:'5000',reserve:'2000',alternate_burn:'500',min_takeoff:'4000'},
    weights:{est_zfw:'60000',est_tow:'80000',cargo:'3000'}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.fuel,'11.1');
  assert.equal(r.R.zfw,'132.3');
  assert.equal(r.R.resv,'5.6');
  assert.equal(r.R.mintof,'8.9');
  assert.equal(r.R.tow,'176.4');
  assert.equal(r.R.cargo,'6.6');
  assert.equal(Object.hasOwn(r.R,'fu'),false);
});

test('JSON OFP stores LB plan fuel and min takeoff fuel in 1000 LB',()=>{
  const r=ofpRead(baseOfp({
    params:{units:'lbs'},
    fuel:{plan_ramp:'12500',reserve:'5200',min_takeoff:'9800'}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.fuel,'12.5');
  assert.equal(r.R.resv,'5.2');
  assert.equal(r.R.mintof,'9.8');
});


test('JSON OFP reads STAR and STAR transition from general',()=>{
  const r=ofpRead(baseOfp({general:{star_ident:'KIDDZ5',star_trans:'ELLVR'}}));
  assert.equal(r.err,undefined);
  assert.equal(r.R.star,'KIDDZ5');
  assert.equal(r.R.startrans,'ELLVR');
});

test('XML OFP reads STAR and STAR transition from general',()=>{
  const xml=`<ofp>
  <fetch><status>Success</status></fetch>
  <origin><icao_code>EGLL</icao_code></origin>
  <destination><icao_code>EHAM</icao_code></destination>
  <general><star_ident>KIDDZ5</star_ident><star_trans>ELLVR</star_trans></general>
</ofp>`;
  const r=ofpRead(xml);
  assert.equal(r.err,undefined);
  assert.equal(r.R.star,'KIDDZ5');
  assert.equal(r.R.startrans,'ELLVR');
});

test('JSON OFP falls back to the DSC navlog fix for STAR and does not derive STAR transition',()=>{
  const r=ofpRead(baseOfp({
    navlog:{fix:[
      {ident:'SUMMA',via_airway:'SUMMA2',is_sid_star:'1',stage:'CLB'},
      {ident:'KIDDZ',via_airway:'KIDDZ5',is_sid_star:'1',stage:'DSC'}
    ]}
  }));
  assert.equal(r.err,undefined);
  assert.equal(r.R.star,'KIDDZ5');
  assert.equal(Object.hasOwn(r.R,'startrans'),false);
});

test('JSON OFP ignores absent or invalid STAR values',()=>{
  const absent=ofpRead(baseOfp({}));
  assert.equal(Object.hasOwn(absent.R,'star'),false);
  assert.equal(Object.hasOwn(absent.R,'startrans'),false);
  const dct=ofpRead(baseOfp({general:{star_ident:'DCT',star_trans:'dct'}}));
  assert.equal(Object.hasOwn(dct.R,'star'),false);
  assert.equal(Object.hasOwn(dct.R,'startrans'),false);
});

test('CDU N1 LIMIT highlights takeoff thrust and leaves climb derates at their default',()=>{
  const cs=src.indexOf('function cdwSteps'),ce=src.indexOf('function cdwScreen',cs);
  if(cs<0||ce<0)throw new Error('Could not extract cdwSteps from index.html');
  const run=thrust=>new Function('S','cdwLegs','cdwAirac','cdwPos','cdwDay','ofpSlope','ofpWind','ofpSel','ofpOat','ofpThrust',`${src.slice(cs,ce)}\nreturn cdwSteps();`)(
    {set:{thrust,sel:'54',oat:'13'},flight:{}},
    ()=>[],()=>null,()=>'',()=>'',
    ofpSlope,ofpWind,ofpSel,ofpOat,ofpThrust
  );
  const hasSelU=v=>v==null?false:typeof v==='string'?false:Array.isArray(v)?v.some(hasSelU):v.u!=null?String(v.u).includes('<SEL>'):false;
  for(const [thrust,hl,rowIdx] of [['TO',['2L'],1],['TO-1',['3L'],2],['TO-2',['4L'],3]]){
    const step=run(thrust).find(x=>x.pg==='N1 LIMIT');
    assert.ok(step,thrust);
    assert.equal(JSON.stringify(step.s).includes('<SEL>'),false,`${thrust} JSON`);
    for(let i=1;i<=3;i++){
      const right=step.s.r[i][3];
      assert.equal(JSON.stringify(right).includes('<SEL>'),false,`${thrust} climb row ${i} right`);
      assert.equal(hasSelU(right),false,`${thrust} climb row ${i} SEL wrapper`);
    }
    assert.match(JSON.stringify(step.s.r[rowIdx][1]),/"u":"<ACT>"/,thrust);
    assert.deepEqual(step.s.hl,hl,thrust);
  }
});

test('CDU walkthrough adds arrival and approach step and checks complete route on LEGS',()=>{
  const cs=src.indexOf('function cdwSteps'),ce=src.indexOf('function cdwScreen',cs);
  if(cs<0||ce<0)throw new Error('Could not extract cdwSteps from index.html');
  const run=cdwLegs=>new Function('S','cdwLegs','cdwAirac','cdwPos','cdwDay','ofpSlope','ofpWind','ofpSel','ofpOat','ofpThrust',`${src.slice(cs,ce)}\nreturn cdwSteps();`)(
    {set:{to:'KSFO',star:'KIDDZ5',startrans:'ELLVR',ldgrwy:'28R'},flight:{},appr:'ils'},
    cdwLegs,()=>null,()=>'',()=>'',
    ofpSlope,ofpWind,ofpSel,ofpOat,ofpThrust
  );
  const steps=run(()=>[]);
  const depI=steps.findIndex(x=>x.pg==='DEP/ARR'&&x.s.t==='---- DEPARTURES');
  const arrI=steps.findIndex(x=>x.pg==='DEP/ARR'&&x.s.t==='KSFO ARRIVALS');
  const legsI=steps.findIndex(x=>x.pg==='LEGS');
  const perfI=steps.findIndex(x=>x.pg==='PERF INIT');
  assert.ok(depI>=0&&arrI>depI&&legsI>arrI&&perfI>legsI,'step order');
  const arr=steps[arrI];
  assert.equal(arr.key,'DEP ARR');
  assert.deepEqual(arr.s.hl,['1L','2L','1R','2R']);
  assert.equal(arr.s.t,'KSFO ARRIVALS');
  const us=[];
  const walk=x=>{if(x==null)return;if(Array.isArray(x))x.forEach(walk);else if(typeof x==='object'&&x.u!=null)us.push(String(x.u))};
  walk(arr.s.r);
  for(const val of ['KIDDZ5','ELLVR','28R','ILS'])assert.ok(us.includes(val),val);
  const legs=steps[legsI];
  assert.match(legs.a,/STAR/);
  assert.match(legs.a,/approach/);
  assert.match(legs.c,/STAR/);
  assert.match(legs.c,/approach/);
  const legUs=[];
  const walkLegs=x=>{if(x==null)return;if(Array.isArray(x))x.forEach(walkLegs);else if(typeof x==='object'&&x.u!=null)legUs.push(String(x.u))};
  walkLegs(legs.s.r);
  assert.ok(legUs.includes('KIDDZ5'),'STAR row');
  assert.ok(legUs.includes('ILS'),'approach row');
  const longLegs=run(()=>Array.from({length:8},(_,i)=>['AIRWAY','WP'+i])).find(x=>x.pg==='LEGS');
  assert.match(longLegs.s.p,/^1\/2$/,'long route page count');
});
