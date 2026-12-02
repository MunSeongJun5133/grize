// 심연의 탑 기록 — 판이 끝날 때(사망 · 포기) 도달 층을 하나씩 적는다 (dev/towerEntry.ts). 랭킹 판(ui/RankingBoard.tsx)의 「심연의 탑」이 읽는다:
// 일반 랭킹 = 사람마다 최고 층 · GM 기록 = GM 계정 기록 따로 + 도달 비율 통계(200층 도달 목표 약 5% 를 맞추는 데 씀 — 기획 초안).
// ponytail: 탑이 아직 로컬 시제품이라 이 브라우저 로컬 저장소 shadow.abyssRecords.v1 만 — 서버 원정이 되면 서버 랭킹으로 옮긴다
import { create } from 'zustand';
import { useAccount } from './account';

export interface AbyssRecord {
  floor: number;
  nickname: string;
  gm: boolean;
  /** 끝난 시각 (ms) */
  at: number;
}

const KEY = 'shadow.abyssRecords.v1';
const load = (): AbyssRecord[] => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v)
      ? v.filter((r): r is AbyssRecord => typeof r?.floor === 'number' && typeof r?.nickname === 'string')
      : [];
  } catch {
    return [];
  }
};

export const useAbyssRecords = create<{ records: AbyssRecord[] }>(() => ({ records: load() }));

/** 판 하나 끝 — 도달 층 적기 */
export function recordAbyssRun(floor: number): void {
  const { nickname, gm } = useAccount.getState();
  const records = [...useAbyssRecords.getState().records, { floor, nickname: nickname || '나', gm, at: Date.now() }];
  useAbyssRecords.setState({ records });
  try {
    localStorage.setItem(KEY, JSON.stringify(records));
  } catch {
    // 저장이 막혀도 이번 실행 동안은 그대로
  }
}

/** 랭킹 — 사람(닉네임)마다 최고 층, 높은 순 */
export function abyssRanking(records: readonly AbyssRecord[], gm: boolean): { nickname: string; floor: number }[] {
  const best = new Map<string, number>();
  for (const r of records) if (r.gm === gm) best.set(r.nickname, Math.max(best.get(r.nickname) ?? 0, r.floor));
  return [...best].map(([nickname, floor]) => ({ nickname, floor })).sort((a, b) => b.floor - a.floor);
}

/** 도달 비율 — 판 수 · 그 층 이상 도달한 판의 비율 (GM 기록 제외) */
export function abyssReach(records: readonly AbyssRecord[], floors: readonly number[]): { runs: number; reach: number[] } {
  const runs = records.filter((r) => !r.gm);
  return { runs: runs.length, reach: floors.map((f) => (runs.length ? runs.filter((r) => r.floor >= f).length / runs.length : 0)) };
}
