import test from 'node:test';
import assert from 'node:assert/strict';
import {createAdminClient} from '../packages/contracts/dist/generated/admin-client.js';

test('wallet ledger detail dispatch preserves the full ledger ID', async () => {
  const id='4692785026991068354';
  const row={id,delta:-5,balance_after:10,ref_type:'expiration'};
  const requests=[];
  const client=createAdminClient(async request=>{requests.push(request);return row;});
  assert.deepEqual(await client.dispatch('GET',`/admin/v1/ledger/${id}`),row);
  assert.equal(requests.length,1);
  assert.equal(requests[0].path,`/admin/v1/ledger/${id}`);
  assert.equal(requests[0].method,'GET');
});
