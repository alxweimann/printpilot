import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizedPoint} from './web/overlay.mjs';
const media=[10,20,226,323];
const near=(actual,expected)=>actual.forEach((v,i)=>assert.ok(Math.abs(v-expected[i])<1e-10));
for(const [rotation,expected] of [[0,[2/216,1-4/303]],[90,[4/303,2/216]],[180,[1-2/216,4/303]],[270,[1-4/303,1-2/216]]]){
  test(`box coordinate transform ${rotation}°`,()=>near(normalizedPoint(12,24,media,rotation),expected));
}
