import test from 'node:test';
import assert from 'node:assert/strict';
import {ordersCSV,orderExportDisposition} from '../src/modules/admin/order-export.js';
test('operator CSV uses Chinese columns, authorized names, yuan and Beijing time',()=>{
 const csv=ordersCSV([{order_no:'ORD123',site_id:'1',agent_id:'2',product_snapshot:{title:'月会员'},amount_fen:1999,status:'CREDITED',created_at:new Date('2026-10-15T17:02:03Z')}],{siteNames:new Map([['1','墨柒短剧']]),agentNames:new Map([['2','华东运营']])});
 assert.ok(csv.startsWith('\ufeff"订单号"'));assert.ok(csv.includes('"墨柒短剧","华东运营","月会员","19.99","已到账","2026-10-16 01:02:03"'));assert.ok(!csv.includes('amount_fen'));assert.ok(!csv.includes('CREDITED'));assert.ok(orderExportDisposition.includes(encodeURIComponent('订单明细.csv')));
});
test('CSV keeps cells quoted, neutralizes formulas without dropping text and avoids guessing unknown labels',()=>{
 const csv=ordersCSV([{order_no:'=DANGEROUS',site_id:'9',agent_id:'8',product_snapshot:{title:'名称,"换行\n测试'},amount_fen:0,status:'FUTURE_STATUS',created_at:null}],{siteNames:new Map(),agentNames:new Map()});assert.ok(csv.includes('"\'=DANGEROUS"'));assert.ok(csv.includes('"历史站点","历史代理商"'));assert.ok(csv.includes('名称,""换行\n测试'));assert.ok(csv.includes('"0.00","状态待核实"'));assert.ok(!csv.includes('FUTURE_STATUS'));
});
