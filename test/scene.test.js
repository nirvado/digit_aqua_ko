import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { filterSpecies, groupByHabitat, groupByDepth, HABITATS } from '../src/catalog.js';
import { buildScene, SCHEMA } from '../src/scene.js';

const { species } = JSON.parse(readFileSync(new URL('../src/data/fish.json', import.meta.url)));

test('도감 데이터 형식', () => {
  const ids = new Set();
  for (const s of species) {
    assert.ok(!ids.has(s.id), `중복 id ${s.id}`); ids.add(s.id);
    assert.ok(s.habitats.length && s.habitats.every((h) => HABITATS[h]), s.id);
    assert.ok(s.depth[0] <= s.depth[1], s.id);
  }
});

test('해역·수심 거르기', () => {
  assert.ok(filterSpecies(species, { habitats: ['jeju'] }).every((s) => s.habitats.includes('jeju')));
  const deep = filterSpecies(species, { depth: [300, 600] });
  assert.ok(deep.every((s) => s.depth[1] >= 300));
  assert.equal(Object.keys(groupByHabitat(species)).length, 5);
  assert.ok(groupByDepth(species, 'east').length >= 2);
  const rep = filterSpecies(species, { habitats: ['jeju'], repOnly: true });
  assert.ok(rep.length > 0 && rep.length < filterSpecies(species, { habitats: ['jeju'] }).length);
  assert.ok(rep.every((s) => s.rep.includes('jeju')));
  assert.ok(filterSpecies(species, { zones: ['D4'] }).every((s) => s.depth[1] >= 200));
});

test('모드별 장면 명세', () => {
  const all = buildScene({ mode: 'all', species, segmentSec: 20 });
  assert.equal(all.schema, SCHEMA);
  assert.equal(all.segments.length, 1);
  assert.equal(all.segments[0].species.length, species.length);

  const hab = buildScene({ mode: 'habitat', species });
  assert.deepEqual(hab.segments.map((s) => s.habitat).sort(), ['dokdo', 'east', 'jeju', 'south', 'west']);

  const dep = buildScene({ mode: 'depth', species, habitat: 'east' });
  assert.ok(dep.segments.every((s) => s.camera.type === 'descend'));
  const starts = dep.segments.map((s) => s.camera.fromDepth);
  assert.deepEqual(starts, [...starts].sort((a, b) => a - b), '얕은 곳부터 내려감');

  const lf = buildScene({ mode: 'longform', species, segmentSec: 20, totalSec: 7200 });
  assert.equal(lf.durationSec, 7200);
  const lapSec = lf.segments.reduce((a, s) => a + s.durationSec, 0);
  assert.ok(lapSec * lf.loop.laps >= 7200);
  assert.equal(lf.music.mode, 'user_select');
});

test('고른 물고기만', () => {
  const two = [species[3].id, species[40].id];
  const sc = buildScene({ mode: 'all', species, selected: two, mixDepth: true });
  assert.deepEqual(sc.segments[0].species.map((s) => s.id), two);
  assert.equal(sc.mixDepth, true);
  assert.equal(buildScene({ mode: 'depth', species, habitat: 'jeju', mixDepth: true }).mixDepth, false, '수심 하강은 섞지 않음');
});
