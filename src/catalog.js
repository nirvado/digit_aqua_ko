// 도감 데이터 다루기: 해역 정보, 거르기. 브라우저와 Node(test) 양쪽에서 씁니다.

export const HABITATS = {
  east:  { ko: '동해', en: 'East Sea',  water: ['#0b3a66', '#021326'], light: 0.85, maxDepth: 500 },
  west:  { ko: '서해', en: 'West Sea',  water: ['#2f6b5a', '#0d2620'], light: 0.55, maxDepth: 120 },
  south: { ko: '남해', en: 'South Sea', water: ['#11667a', '#032230'], light: 0.8,  maxDepth: 300 },
  jeju:  { ko: '제주', en: 'Jeju',      water: ['#0d6fa3', '#03203a'], light: 1.0,  maxDepth: 400 },
};

export const ALL_SEA = { ko: '한국 연근해 전체', en: 'All Korean seas', water: ['#0f5c80', '#020f1f'], light: 0.85, maxDepth: 500 };

// 수심대: 카메라가 내려가며 따라갈 층
export const DEPTH_ZONES = [
  { id: 'surface', ko: '표층', range: [0, 30] },
  { id: 'shallow', ko: '연안 중층', range: [30, 100] },
  { id: 'mid',     ko: '중층', range: [100, 250] },
  { id: 'deep',    ko: '심층', range: [250, 600] },
];

export function habitatMeta(code) {
  return code && HABITATS[code] ? HABITATS[code] : ALL_SEA;
}

/** 해역·수심 조건으로 거르기. habitats 가 비면 모든 해역. depth 는 [최소,최대] 와 겹치면 통과. */
export function filterSpecies(species, { habitats = [], depth = null, ids = null } = {}) {
  return species.filter((s) => {
    if (ids && ids.length && !ids.includes(s.id)) return false;
    if (habitats.length && !s.habitats.some((h) => habitats.includes(h))) return false;
    if (depth && !(s.depth[0] <= depth[1] && s.depth[1] >= depth[0])) return false;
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
  if (!s.school) return s.lengthCm >= 80 ? 1 : 2;
  return s.lengthCm <= 15 ? 14 : s.lengthCm <= 35 ? 9 : 6;
}
