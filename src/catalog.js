// 도감 데이터 다루기: 해역 정보, 거르기. 브라우저와 Node(test) 양쪽에서 씁니다.

export const HABITATS = {
  east:  { ko: '동해', en: 'East Sea',  water: ['#0b3a66', '#021326'], light: 0.85, maxDepth: 500, floor: 0.84 },
  west:  { ko: '서해', en: 'West Sea',  water: ['#2f6b5a', '#0d2620'], light: 0.55, maxDepth: 120, floor: 0.58 },
  south: { ko: '남해', en: 'South Sea', water: ['#11667a', '#032230'], light: 0.8,  maxDepth: 300, floor: 0.78 },
  jeju:  { ko: '제주', en: 'Jeju',      water: ['#0d6fa3', '#03203a'], light: 1.0,  maxDepth: 400, floor: 0.6 },
  // 독도: 해조류·무척추동물처럼 작은 생물이 많아 화면 폭(view, m)을 좁게 시작. 배경 그림은 아직 동해 것을 같이 씀(bg)
  dokdo: { ko: '독도', en: 'Dokdo',     water: ['#0c4f7a', '#02182c'], light: 0.9,  maxDepth: 60,  floor: 0.8, view: 4, bg: 'east' },
};

// floor = 배경 그림에서 모래 바닥이 시작되는 높이(0 = 맨 위, 1 = 맨 아래)
export const ALL_SEA = { ko: '한국 연근해 전체', en: 'All Korean seas', water: ['#0f5c80', '#020f1f'], light: 0.85, maxDepth: 500, floor: 0.78 };

// 수심 구간(도감 분류의 D1~D4 그대로): 고르기·카메라 하강의 층
export const DEPTH_ZONES = [
  { id: 'D1', ko: '표층·얕은 연안', range: [0, 30] },
  { id: 'D2', ko: '연안 중층', range: [30, 100] },
  { id: 'D3', ko: '대륙붕 저층', range: [100, 200] },
  { id: 'D4', ko: '심해', range: [200, 2000] },
];

export function habitatMeta(code) {
  return code && HABITATS[code] ? HABITATS[code] : ALL_SEA;
}

/**
 * 해역·수심 구간·대표 어종 조건으로 거르기.
 * habitats 가 비면 모든 해역. zones = 수심 구간 id들(비면 전부, 하나라도 겹치면 통과). depth = [최소,최대] 와 겹치면 통과.
 * repOnly = 대표 어종만(해역을 골랐으면 그 해역의 대표, 아니면 어느 해역이든 대표인 종).
 */
export function filterSpecies(species, { habitats = [], depth = null, ids = null, zones = [], repOnly = false } = {}) {
  const overlap = (s, r) => s.depth[0] <= r[1] && s.depth[1] >= r[0];
  const zoneRanges = DEPTH_ZONES.filter((z) => zones.includes(z.id)).map((z) => z.range);
  return species.filter((s) => {
    if (ids && ids.length && !ids.includes(s.id)) return false;
    if (habitats.length && !s.habitats.some((h) => habitats.includes(h))) return false;
    if (depth && !overlap(s, depth)) return false;
    if (zoneRanges.length && !zoneRanges.some((r) => overlap(s, r))) return false;
    if (repOnly) {
      const rep = s.rep || [];
      if (!(habitats.length ? rep.some((h) => habitats.includes(h)) : rep.length)) return false;
    }
    return true;
  });
}

/** 해역마다 그곳에 사는 종 목록 */
export function groupByHabitat(species) {
  const out = {};
  for (const code of Object.keys(HABITATS)) out[code] = species.filter((s) => s.habitats.includes(code));
  return out;
}

/** 수심대마다 그곳에 사는 종 (한 해역 안에서) */
export function groupByDepth(species, habitat = null) {
  const pool = habitat ? species.filter((s) => s.habitats.includes(habitat)) : species;
  return DEPTH_ZONES.map((z) => ({ zone: z, species: filterSpecies(pool, { depth: z.range }) }))
    .filter((g) => g.species.length);
}

/** 종 하나가 수족관에 몇 마리 나올지 (무리 짓는 종은 여러 마리) */
export function defaultCount(s) {
  if (s.kind === 'rooted') return 4;
  if (s.kind === 'still') return 3;
  if (!s.school) return s.lengthCm >= 80 ? 1 : 2;
  return s.lengthCm <= 15 ? 14 : s.lengthCm <= 35 ? 9 : 6;
}
