import test from 'node:test';
import assert from 'node:assert/strict';
import {reportRange} from '../src/services/operations-report.js';
test('quick ranges include today in Beijing across midnight and year boundaries',()=>{
 assert.deepEqual(reportRange(7,new Date('2026-10-26T16:00:00Z')),['2026-10-21','2026-10-27']);
 assert.deepEqual(reportRange(7,new Date('2026-10-26T15:59:59Z')),['2026-10-20','2026-10-26']);
 assert.deepEqual(reportRange(1,new Date('2026-01-01T00:00:00Z')),['2026-01-01','2026-01-01']);
});
