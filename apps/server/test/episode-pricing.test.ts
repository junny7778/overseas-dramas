import test from 'node:test';
import assert from 'node:assert/strict';
import {episodeIsFree,freeEpisodeNumbers} from '../src/platform/episode-pricing.js';
import {parseDraftFields} from '../src/modules/catalog/drafts.js';
import {StudioCreate} from '../src/platform/studio-contract.js';
test('explicit per-episode pricing supports nonconsecutive free episodes and preserves legacy initialization',()=>{
 const row={free_episode_numbers:'[1,3]',free_episodes:2};
 assert.equal(episodeIsFree(row,1),true);assert.equal(episodeIsFree(row,2),false);assert.equal(episodeIsFree(row,3),true);
 assert.deepEqual(freeEpisodeNumbers({free_episode_numbers:null,free_episodes:2}),[1,2]);
 assert.equal(episodeIsFree({free_episode_numbers:[],free_episodes:8},1),false);
});
test('pricing counts are derived and invalid or duplicate episode numbers are rejected',()=>{
 const fields=StudioCreate.parse({idempotencyKey:'episode-pricing-test',title:'Pricing',coverUrl:'https://fixture.invalid/cover.png',totalEpisodes:4,freeEpisodes:4,freeEpisodeNumbers:[1,3]});
 assert.equal(parseDraftFields(fields).freeEpisodes,2);
 assert.throws(()=>parseDraftFields({...fields,freeEpisodeNumbers:[5]}),/免费集号不能超过总集数/);
 assert.throws(()=>parseDraftFields({...fields,freeEpisodeNumbers:[1,1]}));
});
