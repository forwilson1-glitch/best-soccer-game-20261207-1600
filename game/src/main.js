// Lantern League — entry point and game loop.
// One job: wire the modules together, run the fixed-timestep simulation,
// and draw each frame. Also owns the ?scene= presets the screenshots use
// and a tiny debug handle headless playtests drive.

import { MATCH_SECONDS, PITCH, PITCH_CX, PITCH_CY } from './config.js';
import { createSoundEngine } from './audio.js';
import { createInput } from './input.js';
import { createMatch, startMatch, stepMatch } from './match.js';
import { separatePlayers, stepPlayerMotion } from './physics.js';
import { updateOpponents, updateTeammates } from './ai.js';
import { buildCrowd, renderFrame } from './render.js';

const STEP = 1 / 60;

function parseParams() {
  const q = new URLSearchParams(window.location.search);
  return {
    scene: q.get('scene') || '',
    seed: Number(q.get('seed') || '20261207'),
    pause: q.get('pause') === '1',
  };
}

/**
 * Build a deterministic mid-match snapshot for the `play` scene: Foxes
 * winger dribbling toward the Herons box, a defender pressing, 1–1 at 01:34.
 */
function applyPlayScene(state) {
  state.phase = 'play';
  state.clock = 94;
  state.score = { foxes: 1, herons: 1 };
  state.stats.foxes.goals = 1;
  state.stats.herons.goals = 1;
  state.stats.foxes.shots = 5;
  state.stats.herons.shots = 4;
  state.stats.foxes.passes = 18;
  state.stats.herons.passes = 15;
  const byId = Object.fromEntries(state.players.map((p) => [p.id, p]));
  const set = (id, x, y, facing) => {
    const p = byId[id];
    p.x = x;
    p.y = y;
    p.facing = facing;
    p.vx = 0;
    p.vy = 0;
  };
  set('foxes-GK', PITCH.left + 40, PITCH_CY, 0);
  set('foxes-LB', 420, 210, 0.3);
  set('foxes-RB', 430, 510, -0.3);
  set('foxes-LW', 760, 250, 0.15);
  set('foxes-RW', 880, 430, -0.2);
  set('herons-GK', PITCH.right - 40, PITCH_CY, Math.PI);
  set('herons-LB', 950, 240, Math.PI);
  set('herons-RB', 900, 500, Math.PI);
  set('herons-LW', 700, 330, Math.PI);
  set('herons-RW', 620, 470, Math.PI);
  // The Foxes right winger has the ball, driving at the box.
  const carrier = byId['foxes-RW'];
  carrier.controlled = true;
  for (const p of state.players) if (p !== carrier && p.team === 'foxes' && !p.isGoalkeeper) p.controlled = false;
  state.ball.owner = carrier;
  state.ball.lastTouch = carrier;
  state.ball.x = carrier.x + 20;
  state.ball.y = carrier.y;
  state.passTarget = { x: 980, y: 300, team: 'foxes', timer: 0.9 };
  state.crowdExcitement = 0.55;
}

/** `goal` scene: the ball is in the right net, Foxes 2–1 up at 02:19. */
function applyGoalScene(state) {
  state.phase = 'goal';
  state.phaseTimer = 2.2;
  state.clock = 139;
  state.score = { foxes: 2, herons: 1 };
  state.stats.foxes.goals = 2;
  state.stats.herons.goals = 1;
  state.goalBanner = 'EMBER FOXES!';
  state.crowdExcitement = 1;
  const byId = Object.fromEntries(state.players.map((p) => [p.id, p]));
  const set = (id, x, y) => {
    const p = byId[id];
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
  };
  set('foxes-GK', PITCH.left + 40, PITCH_CY);
  set('foxes-LB', 500, 220);
  set('foxes-RB', 520, 500);
  set('foxes-LW', 980, 300);
  set('foxes-RW', 1090, 360);
  set('herons-GK', PITCH.right - 30, PITCH_CY + 40);
  set('herons-LB', 980, 260);
  set('herons-RB', 940, 480);
  set('herons-LW', 700, 330);
  set('herons-RW', 640, 460);
  const scorer = byId['foxes-RW'];
  scorer.celebrateTimer = 2.2;
  state.lastScorer = scorer;
  state.ball.owner = null;
  state.ball.x = PITCH.right + 8;
  state.ball.y = PITCH_CY - 10;
  state.ball.vx = 0;
  state.ball.vy = 0;
  // A burst of confetti already in the air.
  for (let i = 0; i < 60; i++) {
    state.confetti.push({
      x: PITCH.right - state.rng.next() * 260,
      y: PITCH_CY - 120 + state.rng.next() * 200,
      vx: (state.rng.next() - 0.5) * 160,
      vy: -state.rng.next() * 120,
      color: ['#FF6B2B', '#FFD166', '#FFF3E6'][i % 3],
      size: 3 + state.rng.next() * 4,
      life: 1.2 + state.rng.next() * 0.8,
      spin: (state.rng.next() - 0.5) * 10,
    });
  }
}

/** `fulltime` scene: 3–2 to the Foxes, final whistle just blown. */
function applyFulltimeScene(state) {
  state.phase = 'fulltime';
  state.clock = MATCH_SECONDS;
  state.score = { foxes: 3, herons: 2 };
  state.stats.foxes = { shots: 11, passes: 34, goals: 3 };
  state.stats.herons = { shots: 9, passes: 29, goals: 2 };
  const byId = Object.fromEntries(state.players.map((p) => [p.id, p]));
  const set = (id, x, y) => {
    const p = byId[id];
    p.x = x;
    p.y = y;
    p.vx = 0;
    p.vy = 0;
  };
  set('foxes-GK', PITCH_CX - 120, PITCH_CY - 60);
  set('foxes-LB', PITCH_CX - 60, PITCH_CY + 40);
  set('foxes-RB', PITCH_CX + 40, PITCH_CY - 30);
  set('foxes-LW', PITCH_CX + 90, PITCH_CY + 50);
  set('foxes-RW', PITCH_CX + 10, PITCH_CY);
  set('herons-GK', PITCH.right - 60, PITCH_CY);
  set('herons-LB', 900, 240);
  set('herons-RB', 920, 480);
  set('herons-LW', 760, 320);
  set('herons-RW', 700, 460);
  state.ball.owner = null;
  state.ball.x = PITCH_CX;
  state.ball.y = PITCH_CY + 90;
  state.ball.vx = 0;
  state.ball.vy = 0;
}

function applyScene(state, scene) {
  if (scene === 'play') applyPlayScene(state);
  else if (scene === 'goal') applyGoalScene(state);
  else if (scene === 'fulltime') applyFulltimeScene(state);
  else if (scene === 'kickoff') {
    startMatch(state);
    state.clock = 0;
  }
  // Any other value (or none) leaves the title screen up.
}

function init() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const params = parseParams();
  const state = createMatch(params.seed);
  const crowd = buildCrowd(state.rng);
  const sound = createSoundEngine();
  const input = createInput(canvas);

  // First gesture unlocks audio (browsers require it).
  const unlockOnce = () => sound.unlock();
  window.addEventListener('keydown', unlockOnce, { once: false });
  canvas.addEventListener('pointerdown', unlockOnce, { once: false });

  applyScene(state, params.scene);

  let last = performance.now();
  let accumulator = 0;
  let paused = params.pause;
  let timeSec = 0;

  /** Advance the simulation one fixed tick. */
  function tick(dt) {
    stepMatch(state, input.state, sound, dt);
    // Control follows a completed pass to its receiver.
    if (state.pendingReceiver) {
      for (const p of state.players) p.controlled = p === state.pendingReceiver;
      state.pendingReceiver = null;
    }
    if (state.phase !== 'play') {
      input.consumeEdges();
      return;
    }
    // Decide where every non-human player runs.
    updateTeammates(state, dt);
    updateOpponents(state, dt);
    const carrier = state.ball.owner;
    if (carrier && carrier.team === 'herons' && state.aiCarrierTarget) {
      // The AI carrier dribbles toward the target its last think tick chose.
      carrier.moveTarget = state.aiCarrierTarget;
      carrier.sprinting = true;
    }
    // Move everyone.
    for (const p of state.players) {
      if (p.controlled) {
        stepPlayerMotion(p, null, { x: input.state.moveX, y: input.state.moveY }, input.state.sprint, dt);
      } else if (p.moveTarget) {
        stepPlayerMotion(p, p.moveTarget, null, p.sprinting, dt);
      } else {
        stepPlayerMotion(p, null, { x: 0, y: 0 }, false, dt);
      }
    }
    separatePlayers(state.players);
    input.consumeEdges();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const elapsed = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!paused) {
      timeSec += elapsed;
      accumulator += elapsed;
      let guard = 0;
      while (accumulator >= STEP && guard < 5) {
        tick(STEP);
        accumulator -= STEP;
        guard++;
      }
    }
    renderFrame(ctx, state, crowd, timeSec);
  }

  // Headless playtests drive the game through this handle: state is read,
  // actions are injected, and the sim can be stepped without rendering.
  window.__lantern = {
    state,
    input: input.state,
    pause() {
      paused = true;
    },
    resume() {
      paused = false;
    },
    step(n = 1) {
      for (let i = 0; i < n; i++) tick(STEP);
    },
    pressKey(code) {
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    },
    releaseKey(code) {
      window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    },
    clickAt(x, y) {
      const rect = canvas.getBoundingClientRect();
      canvas.dispatchEvent(
        new PointerEvent('pointerdown', {
          clientX: rect.left + (x / canvas.width) * rect.width,
          clientY: rect.top + (y / canvas.height) * rect.height,
          bubbles: true,
        }),
      );
    },
    teleportBall(x, y, vx, vy) {
      state.ball.owner = null;
      state.ball.x = x;
      state.ball.y = y;
      state.ball.vx = vx;
      state.ball.vy = vy;
    },
    setClock(seconds) {
      state.clock = seconds;
    },
    start() {
      startMatch(state);
    },
  };

  requestAnimationFrame(frame);
}

// Boot the game.
init();
