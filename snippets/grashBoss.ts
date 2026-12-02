// 중간 보스 철권 그라쉬 (orc_brawler) — 의태 시험판(grash.ts)과 같은 그림 · 이펙트로 평타 4타 · 스킬 셋을 섞어 친다.
// 패턴: 평타 4연타(거리가 벌어지면 대시로 따라붙어 이어 침) · 권풍 · 대지 분쇄 · 난타 승천권 · 앞 대시로 붙어 4연타.
// 판정마다 맞는 범위를 미리 보여 준다 (카즈락처럼 차오르는 상자). 4연타 뒤엔 가끔 뒤로 빠진다. 보는 쪽은 서 있을 때 · 4연타의 타 사이에만 바꾼다.
// 연계가 끝나면 남은 모션을 다 보여 주고 잠깐 쉰다. 수치는 모두 시험값 (보스 설계가 나오면 바꾼다).
import Phaser from 'phaser';
import type { BattleScene } from './BattleScene';
import { ENEMY_HIT_HERO, type Enemy, type EnemyHitHero } from './enemyAI';
import {
  BARRAGE,
  SLAM,
  WIND,
  chargeFx,
  fire,
  impactFx,
  slamImpact,
  uppercutFx,
  uppercutImpact,
  type GrashStrike,
  type GrashUser,
} from './grash';
import { FEEL } from './feel';
import { playSfx } from '../../sfx';
import { dashAfterimage } from './player';

type MoveId = 'attack' | 'attack2' | 'attack3' | 'attack4' | 'wind' | 'slam' | 'barrage' | 'dashIn' | 'dashOut';

/** 몸 앞 판정 (주인공 hits.ts frontBox 와 같은 모양): 몸 앞 가장자리에서 reach, 위로 up, 뒤로 behind */
interface Box {
  reach: number;
  up?: number;
  behind?: number;
}

/** 미리 보여 주는 맞는 범위 (카즈락과 같은 예고): 앞 판정 순간부터 이 판정 순간까지 안이 차오른다. both = 가운데에서 양쪽으로 */
interface Zone {
  rect: (e: Enemy) => Phaser.Geom.Rectangle;
  both?: boolean;
}

interface Beat {
  at: number;
  box?: Box;
  /** 보스 기본 피해에 곱하는 배율 (BOSS.damage) */
  damage?: number;
  /** 예고 범위 — 없으면 box 그대로 (권풍 · 바위 가시처럼 box 밖에서 맞는 것만 따로) */
  zones?: Zone[];
  fx?: (s: BattleScene, e: Enemy, b: Brain) => void;
}

interface Move {
  motion: string;
  /** 판정 · 연출 (시작 뒤 at 초) */
  beats: Beat[];
  /** 이때부터 다음 동작으로 끊을 수 있다 (초) */
  cancelAt: number;
  /** 준비 동안 앞으로 나아가는 빠르기 (주인공이 판정 밖일 때만) */
  step?: number;
  /** 대시: 이 시간 동안 이 거리를 (앞 +, 뒤 -) */
  dash?: { sec: number; dist: number };
}

const BOSS = {
  /** 연계 첫 동작 앞 경고 */
  warnSec: 0.6,
  /** 권풍의 발사 준비 전에 범위를 더 오래 보여 준다. */
  windWarnExtraSec: 0.55,
  /** 연계가 끝난 뒤 쉬는 시간 */
  restSec: 1.4,
  /** 대시 거리 — 의태 그라쉬(FEEL.grashDashDistance)는 더 멀리 간다 */
  dashDist: 90,
  speed: 173, // 주인공 달리기 210 보다 조금 느리게 (근거리 보스 +8%)
  /** 기술 쿨 */
  cool: { wind: 9, slam: 10, barrage: 12, dash: 3.5 },
  /** 4연타의 타 사이 텀 — 판정 뒤 이만큼 지나야 다음 타로 (1챕터 중간 보스라 숨 돌릴 틈) */
  linkSec: 0.28,
  /** 연타 중 이 거리 이상 벌어지면 대시로 따라붙는다 (몸 가장자리 기준, 1배 크기) */
  chaseGap: 70,
  /** 4연타 중 돌아섰으면 다음 타 앞에 더 쉬는 시간 — 돌아선 쪽 경고를 보고 피할 틈 */
  turnSec: 0.35,
  /** 피해 배율 — 보스 기본 피해(enemyAI ENEMY.boss.damage = 10, 방 배율 곱함)에 곱한다. 약 1 · 강 1.5 · 큰 기술 2 ~ 2.2 */
  damage: { light: 1, heavy: 1.5, wind: 2, jab: 0.5, upper: 2.2, slam: 1.8, wave: 1 },
};

const f = (frame: number, fps: number) => frame / fps;

/** 권풍이 다 뻗었을 때: 주먹 끝에서 앞으로 (grash.ts WIND — 가장 긴 장 · 두꺼운 장) */
const WIND_ZONE: Zone = {
  rect: (e) => {
    const x = e.body.x + e.facing * WIND.fistX * e.body.scaleX;
    const reach = Math.max(...WIND.reach) * e.body.scaleX;
    const h = WIND.halfH[1] * e.body.scaleX;
    return new Phaser.Geom.Rectangle(
      e.facing > 0 ? x : x - reach,
      e.body.y + WIND.fistY * e.body.scaleX - h,
      reach,
      h * 2,
    );
  },
};
/** 대지 분쇄 뒤 좌우로 솟는 바위 가시 줄 (grash.ts SLAM.wave) */
const WAVE_ZONE: Zone = {
  rect: (e) => {
    const w = SLAM.wave,
      k = e.body.scaleX;
    const half = (w.firstX + (w.count - 1) * w.gapX + w.box.w / 2) * k;
    return new Phaser.Geom.Rectangle(e.body.x - half, e.body.y - w.box.h * k, half * 2, w.box.h * k);
  },
  both: true,
};
const upper = f(BARRAGE.upperFrame, BARRAGE.fps);
/** 주먹 · 발이 뻗는 판정 순간의 휙 */
const jab = () => void playSfx('skill/grash_jab');

const MOVES: Record<MoveId, Move> = {
  // 평타 4타 (그림 30fps, hitFrame = sprite.json) — 판정 길이는 주인공 grashCombo 와 같게
  attack: {
    motion: 'attack',
    beats: [{ at: f(4, 30), box: { reach: 56 }, damage: BOSS.damage.light, fx: jab }],
    cancelAt: f(4, 30) + BOSS.linkSec,
    step: 60,
  },
  attack2: {
    motion: 'attack2',
    beats: [{ at: f(5, 30), box: { reach: 58 }, damage: BOSS.damage.light, fx: jab }],
    cancelAt: f(5, 30) + BOSS.linkSec,
    step: 60,
  },
  attack3: {
    motion: 'attack3',
    beats: [{ at: f(5, 30), box: { reach: 52 }, damage: BOSS.damage.light, fx: jab }],
    cancelAt: f(5, 30) + BOSS.linkSec,
    step: 60,
  },
  attack4: {
    motion: 'attack4',
    beats: [
      {
        at: f(6, 30),
        box: { reach: 80 },
        damage: BOSS.damage.heavy,
        fx: (s) => (jab(), s.cameras.main.shake(120, 0.004)),
      },
    ],
    cancelAt: f(6, 30) + BOSS.linkSec + 0.15,
    step: 90,
  },
  wind: {
    motion: 'skill1',
    beats: [
      {
        at: WIND.windupSec,
        zones: [WIND_ZONE],
        fx: (s, e) => fire(s, () => userOf(e), strikeHero(s, e, BOSS.damage.wind)),
      },
    ],
    cancelAt: Infinity,
  },
  slam: {
    motion: 'skill2',
    beats: [
      {
        at: f(SLAM.hitFrame, SLAM.fps),
        box: SLAM.hit,
        damage: BOSS.damage.slam,
        zones: [{ rect: (e) => frontBox(e, SLAM.hit), both: true }, WAVE_ZONE],
        fx: (s, e) => slamImpact(s, userOf(e), strikeHero(s, e, BOSS.damage.wave)),
      },
    ],
    cancelAt: f(SLAM.hitFrame, SLAM.fps) + 0.3,
  },
  barrage: {
    motion: 'skill3',
    beats: [
      ...BARRAGE.jabFrames.map((fr) => ({
        at: f(fr, BARRAGE.fps),
        box: BARRAGE.jab,
        damage: BOSS.damage.jab,
        fx: jab,
      })),
      { at: f(BARRAGE.chargeFrame, BARRAGE.fps), fx: (s, e) => chargeFx(s, userOf(e)) },
      { at: upper - BARRAGE.fxLeadSec, fx: (s, e, b) => (b.upper = uppercutFx(s, userOf(e))) },
      { at: upper, box: BARRAGE.upper, damage: BOSS.damage.upper, fx: (s, _e, b) => uppercutImpact(s, b.upper) },
    ],
    cancelAt: Infinity,
  },
  dashIn: {
    motion: 'dash_forward',
    beats: [],
    cancelAt: FEEL.grashDashSec * 0.8,
    dash: { sec: FEEL.grashDashSec, dist: BOSS.dashDist },
  },
  dashOut: {
    motion: 'dash',
    beats: [],
    cancelAt: Infinity,
    dash: { sec: FEEL.grashDashSec, dist: -BOSS.dashDist },
  },
};

/** 그라쉬 한 마리의 머릿속 */
interface Brain {
  move: MoveId | null;
  /** 동작 시작 뒤 지난 시간. 음수 = 시작 전 쉬는 중 (돌아선 뒤 텀) — 0 이 되면 모션을 튼다 */
  t: number;
  /** 이번 동작이 시작된 때 (음수면 그만큼 앞에서부터 경고가 차오른다) */
  t0: number;
  /** 다음 동작 앞에 둘 텀 (follow 가 정한다) */
  delay: number;
  /** 지난 판정 줄 수 */
  beat: number;
  /** 이번 동작에 주인공을 맞혔는지 (한 동작에 한 번) */
  hits: Set<object>;
  /** 연계 첫 동작 전 경고 남은 시간 · 그 뒤 칠 동작 */
  warn: number;
  warnMove: MoveId | null;
  /** 그려 둔 예고 (열쇠 = '판정 줄:범위' · 연계 첫 경고는 'open') */
  warns: Map<string, { frame: Phaser.GameObjects.Rectangle; fill: Phaser.GameObjects.Rectangle }>;
  /** 연계가 끝난 뒤 쉬는 시간 */
  rest: number;
  cools: Record<'wind' | 'slam' | 'barrage' | 'dash', number>;
  /** 연타 중 추격 대시 뒤 이어 칠 타 */
  comboAfterDash: MoveId | null;
  upper?: Phaser.GameObjects.Sprite;
}

const brains = new WeakMap<Enemy, Brain>();

const userOf = (e: Enemy): GrashUser => ({ x: e.body.x, y: e.body.y, dir: e.facing, k: e.body.scaleX });

/** 보스가 쓴 판정: 주인공에 닿으면 한 번 (주인공 쪽이 피격 · 무적을 처리) */
function strikeHero(s: BattleScene, e: Enemy, rate: number): GrashStrike {
  const damage = Math.round(e.damage * rate);
  return (box, _damage, _heavy, hits) => {
    if (hits.has(s.hero) || !Phaser.Geom.Intersects.RectangleToRectangle(box, s.hero.getBounds())) return;
    hits.add(s.hero);
    const hit: EnemyHitHero = { monster: e.def.id, damage, dir: s.hero.x >= e.body.x ? 1 : -1 };
    s.events.emit(ENEMY_HIT_HERO, hit);
  };
}

function frontBox(e: Enemy, box: Box): Phaser.Geom.Rectangle {
  // 표의 길이는 1배 기준 → 보스 크기 배율(bossSize.ts)을 곱한다
  const b = e.body.body,
    k = e.body.scaleX;
  const up = (box.up ?? 0) * k;
  const behind = (box.behind ?? 0) * k;
  const reach = box.reach * k;
  const x = e.facing > 0 ? b.right - behind : b.left - reach;
  return new Phaser.Geom.Rectangle(x, b.top - up, reach + behind, b.height + up);
}

/** 주인공이 몸 앞 몇 px 에 있는지 (몸 가장자리 기준, 겹치면 0 아래) — 1배 기준으로 (판정 · 대시가 보스 크기 배율대로 늘고 줄어서) */
function gap(s: BattleScene, e: Enemy): number {
  const b = e.body.body;
  const h = s.hero.getBounds();
  return (e.facing > 0 ? h.left - b.right : b.left - h.right) / e.body.scaleX;
}

const ready = (b: Brain, k: keyof Brain['cools']) => b.cools[k] <= 0;

/** 서 있을 때 (연계 밖): 무엇으로 연계를 시작할지. null = 다가가기 */
function opener(s: BattleScene, e: Enemy, b: Brain): MoveId | null {
  const g = gap(s, e);
  if (g <= 40) {
    if (ready(b, 'barrage') && Math.random() < 0.3) return 'barrage';
    if (ready(b, 'slam') && Math.random() < 0.3) return 'slam';
    return 'attack';
  }
  if (ready(b, 'slam') && g <= 150 && Math.random() < 0.5) return 'slam'; // 바위 가시가 닿는 거리
  if (ready(b, 'wind') && g >= 60 && g <= 230) return 'wind';
  if (ready(b, 'dash') && g >= 70 && g <= 260) return 'dashIn';
  return null;
}

/** 캔슬 때: 지금 동작 다음에 무엇을 이어 칠지. null = 연계 끝 (남은 모션을 마저 보여 준다) */
function follow(s: BattleScene, e: Enemy, b: Brain, now: MoveId): MoveId | null {
  // 평타 4연타는 한 패턴 — 타 사이에 돌아서고 멀어지면 대시한 뒤 남은 타를 이어 친다
  // (휘두르는 도중엔 안 돌아서 경고를 보고 피할 수 있다)
  const combo: Partial<Record<MoveId, MoveId>> = { attack: 'attack2', attack2: 'attack3', attack3: 'attack4' };
  const nextHit = combo[now];
  if (nextHit) {
    const face = s.hero.x > e.body.x ? 1 : -1;
    if (Math.abs(s.hero.x - e.body.x) > 8 && face !== e.facing) {
      e.facing = face;
      b.delay = BOSS.turnSec;
    }
    if (gap(s, e) >= BOSS.chaseGap && ready(b, 'dash')) {
      b.comboAfterDash = nextHit;
      return 'dashIn';
    }
    return nextHit;
  }
  if (now === 'dashIn' && b.comboAfterDash) {
    const next = b.comboAfterDash;
    b.comboAfterDash = null;
    return next;
  }
  // 그 밖의 이음은 주인공이 앞에 있을 때만 — 등 뒤로 빠졌으면 연계를 끝낸다 (피한 보람이 있게)
  if ((s.hero.x - e.body.x) * e.facing < -8) return null;
  const g = gap(s, e);
  const r = Math.random();
  switch (now) {
    case 'dashIn':
      return g <= 50 ? 'attack' : null;
    case 'attack4':
    case 'barrage':
      return g <= 50 && ready(b, 'dash') && r < 0.5 ? 'dashOut' : null;
    case 'slam':
      if (ready(b, 'wind') && g >= 40 && g <= 230 && r < 0.5) return 'wind';
      return g <= 60 && ready(b, 'dash') && r < 0.8 ? 'dashOut' : null;
    default:
      return null;
  }
}

function start(s: BattleScene, e: Enemy, b: Brain, id: MoveId): void {
  b.move = id;
  b.t = b.t0 = -(b.delay + (id === 'wind' ? BOSS.windWarnExtraSec : 0));
  b.delay = 0;
  b.beat = 0;
  b.hits = new Set();
  clearWarn(b);
  if (id === 'wind' || id === 'slam' || id === 'barrage') b.cools[id] = BOSS.cool[id];
  if (id === 'dashIn' || id === 'dashOut') b.cools.dash = BOSS.cool.dash;
  // 보는 쪽은 바꾸지 않는다 — 경고를 본 쪽 그대로 친다 (서 있을 때만 주인공 쪽으로 돈다)
  if (b.t >= 0) play(e, MOVES[id].motion, true);
  if (MOVES[id].dash && b.t >= 0) dashFx(s, e);
}

function dashFx(s: BattleScene, e: Enemy): void {
  dashAfterimage(s, e.body);
  playSfx('skill/grash_dash');
}

function play(e: Enemy, motion: string, restart = false): void {
  const key = `${e.body.texture.key}.${motion}`;
  if (!e.body.scene.anims.exists(key)) return;
  if (restart || e.body.anims.currentAnim?.key !== key) e.body.play({ key, timeScale: 1 });
}

const zonesOf = (beat: Beat): Zone[] =>
  beat.zones ?? (beat.box ? [{ rect: (e) => frontBox(e, beat.box!), both: !!beat.box.behind }] : []);

/** 예고 상자 하나: 테두리 = 맞는 범위, 안쪽 칸이 몸 쪽(양쪽이면 가운데)에서 p 만큼 차오른다. 마지막 순간(now)은 하얗게 */
function drawWarn(
  s: BattleScene,
  e: Enemy,
  b: Brain,
  key: string,
  r: Phaser.Geom.Rectangle,
  p: number,
  both: boolean,
  now: boolean,
): void {
  let w = b.warns.get(key);
  if (!w) {
    w = {
      frame: s.add.rectangle(0, 0, 1, 1).setStrokeStyle(2, 0xff4040, 0.8).setDepth(8),
      fill: s.add.rectangle(0, 0, 1, 1, 0xff4040).setDepth(8),
    };
    b.warns.set(key, w);
  }
  w.frame.setPosition(r.centerX, r.centerY).setSize(r.width, r.height);
  const len = r.width * p;
  const x = both ? r.centerX : e.facing > 0 ? r.left + len / 2 : r.right - len / 2;
  w.fill.setPosition(x, r.centerY).setSize(len, r.height);
  if (now) w.fill.setFillStyle(0xffffff, 0.7);
  else w.fill.setFillStyle(0xff4040, 0.15 + 0.35 * p);
}

/** 동작 중 예고: 아직 안 친 판정마다 (같은 동작 앞 판정 순간부터) */
function drawMoveWarns(s: BattleScene, e: Enemy, b: Brain, m: Move): void {
  let from = b.t0;
  m.beats.forEach((beat, i) => {
    const zones = zonesOf(beat);
    if (!zones.length) return;
    const start = from;
    from = beat.at;
    if (i < b.beat || b.t < start || beat.at <= start) return;
    const p = Phaser.Math.Clamp((b.t - start) / (beat.at - start), 0, 1);
    zones.forEach((z, j) => drawWarn(s, e, b, `${i}:${j}`, z.rect(e), p, !!z.both, beat.at - b.t < 0.08));
  });
}

function clearWarn(b: Brain, prefix = ''): void {
  for (const [k, w] of b.warns) {
    if (!k.startsWith(prefix)) continue;
    w.frame.destroy();
    w.fill.destroy();
    b.warns.delete(k);
  }
}

/** 매 프레임 (enemyAI updateEnemy 가 보스 그라쉬일 때 부른다 — 맞아서 멈춘 동안 · 쓰러진 뒤는 안 불림) */
export function updateGrashBoss(s: BattleScene, e: Enemy, dt: number, sees: boolean): void {
  if (e.boss?.id === 'orc_brawler_ruin' && !e.freeze) e.body.setTint(0xb89169);
  let b = brains.get(e);
  if (!b) {
    b = {
      move: null,
      t: 0,
      t0: 0,
      delay: 0,
      beat: 0,
      hits: new Set(),
      warn: 0,
      warnMove: null,
      warns: new Map(),
      rest: 0,
      cools: { wind: 2, slam: 3, barrage: 4, dash: 0 },
      comboAfterDash: null,
    };
    brains.set(e, b);
    e.body.once(Phaser.GameObjects.Events.DESTROY, () => clearWarn(b!));
  }
  for (const k of Object.keys(b.cools) as (keyof Brain['cools'])[]) b.cools[k] = Math.max(0, b.cools[k] - dt);
  const body = e.body.body;
  if (e.hp <= 0) return clearWarn(b);

  // 동작 중: 판정 · 연출 → 캔슬 때에 다음 동작 → 모션이 끝나면 쉬기
  if (b.move) {
    const m = MOVES[b.move];
    const before = b.t;
    b.t += dt;
    // 텀이 끝나는 순간 모션 시작 (그동안은 앞 타의 끝 자세)
    if (before < 0 && b.t >= 0) {
      play(e, m.motion, true);
      if (m.dash) dashFx(s, e);
    }
    while (b.beat < m.beats.length && b.t >= m.beats[b.beat]!.at) {
      clearWarn(b, `${b.beat}:`);
      const beat = m.beats[b.beat++]!;
      if (beat.box) {
        const had = b.hits.has(s.hero);
        strikeHero(s, e, beat.damage ?? 0)(frontBox(e, beat.box), 0, false, b.hits);
        if (!had && b.hits.has(s.hero)) impactFx(s, s.hero.getBounds(), e.body.y, e.facing, m.motion, e.body.scaleX);
      }
      beat.fx?.(s, e, b);
    }
    drawMoveWarns(s, e, b, m);
    let vx = 0;
    // 대시 잔상은 시작할 때 하나, 발을 옮긴 뒤 하나 더 (주인공 대시와 같게)
    if (m.dash && b.t - dt < m.dash.sec * 0.62 && b.t >= m.dash.sec * 0.62) dashAfterimage(s, e.body);
    if (m.dash) vx = b.t >= 0 && b.t < m.dash.sec ? (e.facing * m.dash.dist * e.body.scaleX) / m.dash.sec : 0;
    else if (m.step && b.t >= 0 && b.beat === 0 && gap(s, e) > 0) vx = e.facing * m.step * e.body.scaleX;
    body.setVelocityX(vx);
    if (b.t >= m.cancelAt && b.beat >= m.beats.length) {
      const next = sees ? follow(s, e, b, b.move) : null;
      if (next) return start(s, e, b, next);
    }
    // 모션을 다 보여 줬고 다음 타로 넘어갈 때(cancelAt)도 지났으면 쉬기 — 모션이 텀보다 짧으면 끝 자세로 기다렸다 다음 타
    const linked = m.cancelAt === Infinity || b.t >= m.cancelAt;
    if (b.beat >= m.beats.length && !e.body.anims.isPlaying && b.t >= (m.dash?.sec ?? 0) && linked) {
      b.move = null;
      b.comboAfterDash = null;
      b.rest = BOSS.restSec;
    }
    return;
  }

  // 경고: 첫 동작의 판정 상자가 몸 쪽에서 끝까지 차오르고, 다 차면 친다
  if (b.warnMove) {
    body.setVelocityX(0);
    b.warn -= dt;
    const first = MOVES[b.warnMove].beats.find((x) => zonesOf(x).length);
    const p = Phaser.Math.Clamp(1 - b.warn / BOSS.warnSec, 0, 1);
    if (first) zonesOf(first).forEach((z, j) => drawWarn(s, e, b, `open:${j}`, z.rect(e), p, !!z.both, b.warn < 0.08));
    play(e, 'idle');
    if (b.warn <= 0) {
      clearWarn(b);
      const id = b.warnMove;
      b.warnMove = null;
      start(s, e, b, id);
    }
    return;
  }

  // 서 있기: 쉬는 중이면 기다리고, 아니면 연계를 시작하거나 다가간다
  b.rest -= dt;
  if (Math.abs(s.hero.x - e.body.x) > 8) e.facing = s.hero.x > e.body.x ? 1 : -1;
  if (!sees || b.rest > 0) {
    body.setVelocityX(0);
    play(e, 'idle');
    return;
  }
  const open = opener(s, e, b);
  if (open) {
    body.setVelocityX(0);
    // 대시로 붙기 · 권풍은 바로, 붙어서 치는 것은 경고 뒤에
    if (open === 'dashIn' || open === 'wind') return start(s, e, b, open);
    b.warnMove = open;
    b.warn = BOSS.warnSec;
    return;
  }
  const grounded = body.blocked.down || body.touching.down;
  const wall = e.facing > 0 ? body.blocked.right : body.blocked.left;
  body.setVelocityX(grounded && !wall ? e.facing * BOSS.speed : 0);
  play(e, 'walk');
}
