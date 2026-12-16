// 장면 명세(scene spec): 수족관 앱과 3단계 영상 파이프라인 사이의 약속.
// 앱은 이 명세대로 화면에 그리고(미리보기·녹화), video/ 파이프라인은 같은 명세로 AI 영상 컷을 만들어 이어 붙여요.
import { HABITATS, DEPTH_ZONES, habitatMeta, filterSpecies, groupByHabitat, groupByDepth, defaultCount } from './catalog.js';

export const SCHEMA = 'digit-aqua/scene@1';
export const MODES = {
  all:      '모든 물고기를 하나의 바다에',
  habitat:  '서식지(해역)별',
  depth:    '서식지 안에서 수심을 따라 내려가기',
  longform: '롱폼 물멍 (예: 2시간)',
};

const pick = (list) => list.map((s) => ({ id: s.id, count: defaultCount(s) }));

function prompt({ habitat, zone, species, camera, mix }) {
  const sea = habitatMeta(habitat).en;
  const names = species.slice(0, 8).map((s) => s.en).join(', ');
  const where = zone ? `${zone.range[0]}-${zone.range[1]} m depth` : mix ? 'species from every depth mixed together in open water' : 'each species at its natural depth';
  const cam = { drift: 'slow lateral drift', descend: 'slow continuous descent', follow: 'gentle follow shot' }[camera.type];
  return `Underwater digital aquarium, ${sea} of Korea, ${where}. ${names} swimming calmly. ${cam}, photorealistic, meditative, no text.`;
}

function segment(id, { habitat = null, zone = null, species, camera, durationSec, mix = false }) {
  return {
    id,
    habitat,
    habitatKo: habitatMeta(habitat).ko,
    depthRange: zone ? zone.range : null,
    zoneKo: zone ? zone.ko : null,
    camera,
    durationSec,
    species: pick(species),
    prompt: prompt({ habitat, zone, species, camera, mix }),
  };
}

/**
 * 모드에 맞는 장면 명세를 만들어요.
 * opts: { mode, species(전체 도감), selected(고른 id들, 비면 전부), habitat(depth 모드에서), segmentSec, totalSec, title,
 *         mixDepth(true = 수심과 상관없이 섞어서 — 수심 하강 구간에는 적용하지 않음) }
 */
export function buildScene(opts) {
  const { mode = 'all', species, selected = [], habitat = 'jeju', segmentSec = 20, totalSec = 7200, title, mixDepth = false } = opts;
  const pool = filterSpecies(species, { ids: selected });
  let segments = [];

  if (mode === 'all') {
    segments = [segment('all-1', { species: pool, camera: { type: 'drift' }, durationSec: segmentSec, mix: mixDepth })];
  } else if (mode === 'habitat') {
    segments = Object.entries(groupByHabitat(pool))
      .filter(([, list]) => list.length)
      .map(([code, list]) => segment(`hab-${code}`, { habitat: code, species: list, camera: { type: 'drift' }, durationSec: segmentSec, mix: mixDepth }));
  } else if (mode === 'depth') {
    const floor = HABITATS[habitat].maxDepth;
    segments = groupByDepth(pool, habitat).filter(({ zone }) => zone.range[0] < floor).map(({ zone, species: list }) => {
      const z = { ...zone, range: [zone.range[0], Math.min(zone.range[1], floor)] };
      return segment(`depth-${habitat}-${zone.id}`, {
        habitat, zone: z, species: list, durationSec: segmentSec,
        camera: { type: 'descend', fromDepth: z.range[0], toDepth: z.range[1] },
      });
    });
  } else if (mode === 'longform') {
    // 롱폼: 전체 → 해역별 → 해역마다 수심 하강을 한 바퀴로 두고, totalSec 를 채울 때까지 되풀이(이음새는 교차 페이드).
    const lap = [
      ...buildScene({ ...opts, mode: 'all' }).segments,
      ...buildScene({ ...opts, mode: 'habitat' }).segments,
      ...Object.keys(HABITATS).flatMap((h) => buildScene({ ...opts, mode: 'depth', habitat: h }).segments),
    ];
    const lapSec = lap.reduce((a, s) => a + s.durationSec, 0) || 1;
    const laps = Math.max(1, Math.ceil(totalSec / lapSec));
    return {
      schema: SCHEMA, mode, mixDepth, title: title || `한국 연근해 물멍 ${Math.round(totalSec / 60)}분`,
      aspect: '16:9', fps: 30, durationSec: totalSec,
      segments: lap,
      loop: { laps, crossfadeSec: 3, trimToSec: totalSec },
      music: { mode: 'user_select', track: null, gain: 0.15 },
    };
  } else {
    throw new Error(`모르는 모드: ${mode}`);
  }

  return {
    schema: SCHEMA, mode, mixDepth: mode === 'depth' ? false : mixDepth, title: title || MODES[mode],
    aspect: '16:9', fps: 30,
    durationSec: segments.reduce((a, s) => a + s.durationSec, 0),
    segments,
    loop: null,
    music: { mode: 'user_select', track: null, gain: 0.15 },
  };
}

export { DEPTH_ZONES };
