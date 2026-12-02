# Grize

<img src="images/grize.webp" width="760" alt="Grize 게임 화면"/>

> 보스의 기술을 얻어 다음 전투를 이어갑니다. 원정과 협동 생존 모드를 즐길 수 있는 브라우저 액션 로그라이트입니다.

> [!NOTE]
> SSAFY 15기 자율 프로젝트(**3위**)의 **쇼케이스 저장소**입니다. 팀 프로젝트라 전체 소스 코드는 공개하지 않고, 제가 작성한 코드 일부와 작업 내용만 정리했습니다.

🎮 [itch.io에서 플레이](https://jkhm.itch.io/grize)

## 프로젝트 한눈에 보기

| 항목 | 내용 |
| --- | --- |
| 프로젝트 | Grize — 쓰러뜨린 보스의 모습과 기술로 싸우는 횡스크롤 로그라이트 액션 |
| 기간 | 2026.10 ~ 2026.11 |
| 팀 | 7인 |
| 플레이 | PC 브라우저 (키보드) · 휴대폰 가로 화면 (터치) |
| 기술 | Phaser 3 · TypeScript · Web Worker |

### 제가 맡은 일

- **보스 전투** — 보스 그라쉬의 추격 패턴과 이동 속도·대시 효과를 구현하고 조정했습니다.
- **심연의 탑 랭킹** — 층 기록을 서버에 보내고 랭킹에 표시했습니다. 서버 검증과 테스트에도 참여했습니다.
- **협동 전투 유지** — 방장 화면이 멈출 때 동료 화면도 멈추는 문제를 개선했습니다.

## 화면

| 타이틀 | 광장 |
| :-: | :-: |
| <img src="images/01_타이틀.jpg" width="370"/> | <img src="images/04_광장.jpg" width="370"/> |
| **보스 그라쉬 전투** | **의태 — 쓰러뜨린 보스로 변신** |
| <img src="images/14_그라쉬_전투.jpg" width="370"/> | <img src="images/18_의태_스킬.jpg" width="370"/> |

## 원정 모드 · 보스 패턴 — 공격을 이어가는 그라쉬의 추격

| 2타 후 거리 확인 | 대시로 추격 | 저장한 3타 재개 |
| :-: | :-: | :-: |
| <img src="images/grash-battle-1.gif" width="250"/> | <img src="images/grash-battle-2.gif" width="250"/> | <img src="images/grash-battle-3.gif" width="250"/> |
| 연타 도중 플레이어와 거리가 벌어졌는지 확인합니다. | 다음 공격을 저장하고 대시로 거리를 좁힙니다. | 대시가 끝나면 저장한 공격부터 이어갑니다. |

연타 도중 거리가 벌어지면 다음 공격을 저장하고 대시 후 이어갑니다. 현재 동작의 타격 판정을 모두 처리한 뒤 다음 동작으로 전환합니다. 보스방에서 직접 확인하며 이동 속도와 대시 효과를 조정했습니다. (캐릭터 아트는 팀 작업)

→ [`snippets/grashBoss.ts`](snippets/grashBoss.ts)

## 심연의 탑 · 랭킹 — 서버가 인정한 기록을 화면에 반영

<img src="images/ranking.webp" width="760" alt="심연의 탑 랭킹 · 시연 데이터"/>

게임 시작 시 판 ID를 받고, 층을 넘을 때마다 ID와 도달 층을 전송합니다. 서버는 경과 시간에 따라 인정할 수 있는 도달 층을 제한합니다. 클라이언트는 서버에서 확인한 순위와 도달 층을 보여줍니다.

→ [`snippets/abyss.ts`](snippets/abyss.ts) · [`snippets/abyssRecord.ts`](snippets/abyssRecord.ts)

## 문제 해결 — 방장이 탭을 바꾸면 동료 화면의 적도 멈췄습니다

| Worker 신호 차단 | Worker 신호 복구 |
| :-: | :-: |
| <img src="images/coop-paused.gif" width="370"/> | <img src="images/coop-running.gif" width="370"/> |
| 전투 시각 2.15초 → 2.15초 (정지) | 전투 시각 2.93초 → 5.98초 (진행) |

### 원인 — 방장의 게임 루프가 멈추면 적의 위치도 갱신되지 않았습니다

협동 생존 모드에서는 방장 브라우저가 적의 위치를 계산합니다. 브라우저는 가려진 탭의 `requestAnimationFrame`을 멈추기 때문에, 방장이 탭을 바꾸면 동료가 상태 메시지를 받아도 적은 움직이지 않았습니다.

```text
방장 프레임 중단 → 적 위치 계산 중단 → 동료 화면 정지
```

### 해결 — 멈춘 동안 게임 루프를 직접 갱신했습니다

가려진 탭에서도 Worker의 타이머는 그대로 돕니다. Worker 신호를 받은 메인 스레드가 **정상 프레임이 끊겼을 때만** `tick()`을 호출합니다.

```ts
worker.onmessage = () => {
  const loop = game.loop;
  if (loop.now !== mine && performance.now() - loop.now < COOP.stallMs) return;
  loop.tick();
  mine = loop.now;
};
```

### 결과

콜백 테스트에서 정상 프레임일 때는 직접 갱신하지 않았고(0회), 중단된 동안에는 신호 두 번에 맞춰 2회 갱신했으며, 정상 복귀 후에는 추가 갱신이 없었습니다(0회). 로컬 2인 세션에서도 동료 화면이 계속 진행되는 것을 확인했습니다.

→ [`snippets/coop-keepTicking.ts`](snippets/coop-keepTicking.ts)

## 코드 발췌

| 파일 | 내용 |
| --- | --- |
| [`grashBoss.ts`](snippets/grashBoss.ts) | 보스 그라쉬 전투 패턴 — 연타 · 거리 확인 · 대시 추격 · 공격 재개 |
| [`coop-keepTicking.ts`](snippets/coop-keepTicking.ts) | 협동 모드에서 가려진 탭의 게임 루프를 Worker 신호로 이어 돌리기 (`coop.ts`에서 제가 작성한 부분만 발췌) |
| [`abyss.ts`](snippets/abyss.ts) | 심연의 탑 기록 전송 · 랭킹 조회 API |
| [`abyssRecord.ts`](snippets/abyssRecord.ts) | 심연의 탑 도달 기록 상태 관리 |

발췌 코드는 원본 저장소의 파일을 그대로 옮긴 것이라 다른 모듈을 import 합니다. 단독으로 빌드되지는 않습니다.
