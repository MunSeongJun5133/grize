// coop.ts 발췌 — 협동 생존 모드에서 방장 탭이 가려져도 게임 루프를 이어 돌리는 부분

const COOP = {
  // …
  /** 탭을 가린 동안 게임을 돌리는 빠르기 (번/초) · 화면 프레임이 이만큼(ms) 없으면 멈춘 것으로 */
  hiddenHz: 60,
  stallMs: 100,
} as const;

/**
 * 탭을 가린 동안에도 게임을 돌린다. 브라우저는 가린 탭 · 내린 창의 requestAnimationFrame 을 멈추고 main 스레드 타이머도 1초에 한 번으로 늦추지만,
 * Worker 의 타이머는 그대로 돌아서 그 신호로 한 프레임씩 넘긴다. 화면 프레임이 돌고 있으면(보이는 동안) 손대지 않는다 —
 * 마지막 프레임이 내가 넘긴 것이거나 COOP.stallMs 넘게 프레임이 없을 때만
 */
function keepTicking(game: Phaser.Game): () => void {
  const src = `setInterval(() => postMessage(0), ${Math.round(1000 / COOP.hiddenHz)});`;
  const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  const worker = new Worker(url);
  URL.revokeObjectURL(url);
  let mine = -1;
  worker.onmessage = () => {
    const loop = game.loop;
    if (loop.now !== mine && performance.now() - loop.now < COOP.stallMs) return;
    loop.tick();
    mine = loop.now;
  };
  return () => worker.terminate();
}

