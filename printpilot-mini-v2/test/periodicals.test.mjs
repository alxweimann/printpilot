import test from 'node:test';
import assert from 'node:assert/strict';
import {generatePeriodicals} from '../src/periodicals.js';
const s={id:'series1',anchorMonday:'2026-12-21',intervalWeeks:1,delivery:{weekday:1,weekOffset:0,time:'10:00'},proof:{weekday:2,weekOffset:0,time:'12:00'},completion:{weekday:5,weekOffset:0,time:'15:00'}};
test('fixed weekdays and holiday warning without moving dates',()=>{
 const rows=generatePeriodicals(s,'2026-12-21','2027-01-03',['2026-12-25']);
 assert.equal(rows.length,2);
 assert.deepEqual(rows[0].milestones.map(m=>m.date),['2026-12-21','2026-12-22','2026-12-25']);
 assert.equal(rows[0].milestones[2].holiday,true);
 assert.ok(rows.every(r=>r.milestones.every(m=>!m.blocksCapacity)));
 assert.equal(rows[1].anchor,'2026-12-28');
});
test('fortnightly and deterministic IDs',()=>{
 const series={...s,intervalWeeks:2};
 const rows=generatePeriodicals(series,'2026-12-21','2027-01-10');
 assert.deepEqual(rows.map(r=>r.anchor),['2026-12-21','2027-01-04']);
 assert.deepEqual(rows,generatePeriodicals(series,'2026-12-21','2027-01-10'));
});
test('cross-week milestones appear in overlapping windows',()=>{
 const series={...s,completion:{weekday:2,weekOffset:1,time:'15:00'}};
 assert.ok(generatePeriodicals(series,'2026-12-28','2026-12-29').some(r=>r.anchor==='2026-12-21'));
});
test('reject invalid dates, reversed milestones and invalid intervals',()=>{
 assert.throws(()=>generatePeriodicals(s,'2026-02-30','2026-03-02'));
 assert.throws(()=>generatePeriodicals({...s,intervalWeeks:0},'2026-12-21','2026-12-25'));
 assert.throws(()=>generatePeriodicals({...s,completion:{weekday:1,weekOffset:0,time:'08:00'}},'2026-12-21','2026-12-25'));
});
