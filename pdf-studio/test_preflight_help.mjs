import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lights,remedy} from './web/preflight_help.mjs';
const report={pages:[{boxes:{TrimBox:{source:'defined'}}}],preflight:{settings:{bleed_mm:3,tac_limit:280}}};
const path=code=>remedy({code,page:1},report)[2];
test('traffic light priority follows profile severity independently of the correction',()=>{
 assert.deepEqual(Object.keys(lights).sort((a,b)=>lights[a].rank-lights[b].rank),['error','warning','info']);
 for(const severity of Object.keys(lights))assert.equal(remedy({severity,code:'RGB_COLOR',page:1},report)[2],'rgb');
 assert.equal(path('NOMINAL_TAC_HIGH'),'limit');
 assert.equal(path('ICC_OUTPUT_INTENT_MISSING'),'intent');
});
test('no automated substitution or invented resolution, no mirroring without TrimBox',()=>{
 for(const code of ['FONT_NOT_EMBEDDED','LOW_IMAGE_RESOLUTION','PDFX_NOT_VERIFIED'])assert.equal(path(code),undefined);
 assert.equal(path('BLEEDBOX_MISSING'),'mirror');
 assert.equal(remedy({code:'BLEEDBOX_MISSING',page:1},{...report,pages:[{}]})[2],'boxes');
 assert.equal(path('FORMAT_OUTSIDE_TOLERANCE'),'target');
});
