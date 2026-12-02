// 심연의 탑 서버 기록 (server-api abyss/AbyssTowerController) — 로그인 탑만. 판 표를 받고 층을 넘길 때마다 들어선 층을 알린다.
// 서버는 앞 층 뒤 흐른 시간만큼만 올려 준다 — 랭킹 · 광장 칭호 「N층의 지배자」 는 서버가 받아 준 층.
import { authorizedGet, authorizedPost } from '../auth/authClient';
import { useServerProfile } from './serverProfile';
import type { RankingGroup } from './rankings';

export interface AbyssAttempt {
  attemptId: string;
  floor: number;
}
export interface AbyssEntry {
  rank: number;
  nickname: string;
  floor: number;
  me: boolean;
}
export interface AbyssBoard {
  entries: AbyssEntry[];
  me: AbyssEntry | null;
  /** GM 이 볼 때만 — 일반 판 수 · 층마다 그 층 이상 닿은 판 비율 */
  reach: { runs: number; floors: number[]; reach: number[] } | null;
}

const loggedIn = () => useServerProfile.getState().accountId !== null;

/** 새 판 (resume = 이어 할 판 표). 로그인 안 했거나 실패하면 null — 그 판은 랭킹에만 안 남는다 */
export async function startAbyss(resume: string | null = null): Promise<AbyssAttempt | null> {
  if (!loggedIn()) return null;
  try {
    return await authorizedPost<AbyssAttempt>('/abyss/start', { resume });
  } catch {
    return null;
  }
}

/** 층을 넘김 — 실패는 조용히 (다음 층 보고가 따라잡는다) */
export function reportAbyssFloor(attemptId: string, floor: number): void {
  if (!loggedIn()) return;
  void authorizedPost('/abyss/floor', { attemptId, floor }).catch(() => undefined);
}

export const fetchAbyssRanking = (group: RankingGroup): Promise<AbyssBoard> =>
  authorizedGet(`/abyss/ranking?group=${group}`);
