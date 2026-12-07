// Lantern League — match state and its rules.
// One job: own the match (players, ball, score, clock, phase) and the
// actions that change it: kickoff, pass, shoot, goal, full time. Physics
// moves bodies, AI decides, this file decides what counts.

import {
  FORMATION,
  GOAL_CELEBRATION_SECONDS,
  KICKOFF_PAUSE_SECONDS,
  MATCH_SECONDS,
  PASS_SPEED,
  PITCH,
  PITCH_CX,
  PITCH_CY,
  TEAMS,
} from './config.js';
import { makeRng } from './rng.js';
import { autoSwitchHuman, decideAiCarrierAction, selectPassTarget, shotVelocity } from './ai.js';
import { attackedGoalCenter, resolvePossession, stepBall } from './physics.js';

export function createPlayer(teamId, slot, index) {
  const slotDef = FORMATION[slot];
  return {
    id: `${teamId}-${slotDef.role}`,
    team: teamId,
    role: slotDef.role,
    slot,
    number: index + 1,
    isGoalkeeper: slotDef.role === 'GK',
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: TEAMS[teamId].attackDir === 1 ? 0 : Math.PI,
    stamina: 1,
    exhausted: false,
    controlled: false,
    moveTarget: null,
    sprinting: false,
    runTimer: 0,
    diveTimer: 0,
    diveDir: 0,
    pressTime: 0,
    celebrateTimer: 0,
  };
}

export function createMatch(seed = 20261207) {
  const rng = makeRng(seed);
  const players = [];
  for (const teamId of ['foxes', 'herons']) {
    for (let slot = 0; slot < 5; slot++) {
      players.push(createPlayer(teamId, slot, slot));
    }
  }
  const state = {
    seed,
    rng,
    players,
    ball: { x: PITCH_CX, y: PITCH_CY, vx: 0, vy: 0, radius: 7, owner: null, lastTouch: null },
    phase: 'title', // title | kickoff | play | goal | fulltime
    phaseTimer: 0,
    clock: 0,
    score: { foxes: 0, herons: 0 },
    stats: {
      foxes: { shots: 0, passes: 0, goals: 0 },
      herons: { shots: 0, passes: 0, goals: 0 },
    },
    lastScorer: null,
    lastGoalTeam: null,
    lastBoardHit: -10,
    crowdExcitement: 0.15,
    goalBanner: null,
    confetti: [],
    aiThinkTimer: 0,
    gkHoldTimer: 0,
    lastShotClock: { foxes: -10, herons: -10 },
    kickoffTeam: 'foxes',
    message: null,
  };
  placeKickoffFormation(state, 'foxes');
  autoSwitchHuman(state);
  return state;
}

/** Put both teams in formation for a kickoff; `team` kicks off. */
export function placeKickoffFormation(state, team) {
  for (const p of state.players) {
    const slotDef = FORMATION[p.slot];
    const t = TEAMS[p.team];
    let nx = slotDef.x;
    if (t.attackDir === -1) nx = 1 - slotDef.x;
    // The kickoff team's two forwards start beside the centre spot.
    if (p.team === team && (p.role === 'LW' || p.role === 'RW')) {
      p.x = PITCH_CX + (p.role === 'LW' ? -26 : 26) * t.attackDir * -1;
      p.y = PITCH_CY + (p.role === 'LW' ? -30 : 30);
    } else {
      p.x = PITCH.left + nx * (PITCH.right - PITCH.left);
      p.y = PITCH.top + slotDef.y * (PITCH.bottom - PITCH.top);
    }
    p.vx = 0;
    p.vy = 0;
    p.facing = t.attackDir === 1 ? 0 : Math.PI;
    p.stamina = 1;
    p.exhausted = false;
    p.moveTarget = null;
    p.sprinting = false;
    p.runTimer = 0;
    p.diveTimer = 0;
    p.pressTime = 0;
    p.celebrateTimer = 0;
  }
  state.ball.x = PITCH_CX;
  state.ball.y = PITCH_CY;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.owner = null;
  state.ball.lastTouch = null;
}

export function startMatch(state) {
  state.phase = 'kickoff';
  state.phaseTimer = KICKOFF_PAUSE_SECONDS;
  state.clock = 0;
  state.score = { foxes: 0, herons: 0 };
  state.stats = {
    foxes: { shots: 0, passes: 0, goals: 0 },
    herons: { shots: 0, passes: 0, goals: 0 },
  };
  state.kickoffTeam = 'foxes';
  state.goalBanner = null;
  state.confetti = [];
  placeKickoffFormation(state, 'foxes');
  autoSwitchHuman(state);
}

/** A kickoff after a goal: the conceding team restarts. */
export function restartAfterGoal(state, concedingTeam) {
  state.kickoffTeam = concedingTeam;
  placeKickoffFormation(state, concedingTeam);
  autoSwitchHuman(state);
  state.phase = 'kickoff';
  state.phaseTimer = KICKOFF_PAUSE_SECONDS;
}

/** Launch the ball toward a lead point; the receiver (or an interceptor) traps it. */
export function doPass(state, carrier, leadX, leadY, speed, receiver = null) {
  const dx = leadX - state.ball.x;
  const dy = leadY - state.ball.y;
  const d = Math.hypot(dx, dy);
  if (d < 1) return;
  state.ball.owner = null;
  state.ball.vx = (dx / d) * (speed || PASS_SPEED);
  state.ball.vy = (dy / d) * (speed || PASS_SPEED);
  state.ball.lastTouch = carrier;
  state.stats[carrier.team].passes += 1;
  state.passTarget = { x: leadX, y: leadY, team: carrier.team, timer: 0.9 };
  // Control follows the pass: the receiver becomes the human's player.
  if (receiver && carrier.controlled) state.pendingReceiver = receiver;
}

/** Human smart pass: pick the best teammate, or boot it forward. */
export function humanPass(state) {
  const carrier = state.ball.owner;
  if (!carrier || carrier.team !== 'foxes') return;
  const mates = state.players.filter((p) => p.team === 'foxes' && p !== carrier);
  const opps = state.players.filter((p) => p.team !== 'foxes');
  const target = selectPassTarget(carrier, mates, opps);
  if (target) {
    doPass(state, carrier, target.leadX, target.leadY, target.speed, target.mate);
  } else {
    // Nobody open: play it long toward the corner.
    const goal = attackedGoalCenter('foxes');
    doPass(state, carrier, goal.x - 260, carrier.y < PITCH_CY ? PITCH.top + 60 : PITCH.bottom - 60, 620);
  }
  autoSwitchHuman(state);
}

/** Human directed pass: the ball goes where the mouse clicked. */
export function humanClickPass(state, point) {
  const carrier = state.ball.owner;
  if (!carrier || carrier.team !== 'foxes') return;
  const d = Math.hypot(point.x - carrier.x, point.y - carrier.y);
  const speed = Math.min(360 + d * 0.9, 680);
  // Control goes to the teammate nearest the click point.
  let receiver = null;
  let receiverD = Infinity;
  for (const mate of state.players) {
    if (mate.team !== 'foxes' || mate === carrier || mate.isGoalkeeper) continue;
    const md = Math.hypot(mate.x - point.x, mate.y - point.y);
    if (md < receiverD) {
      receiverD = md;
      receiver = mate;
    }
  }
  doPass(state, carrier, point.x, point.y, speed, receiver);
  autoSwitchHuman(state);
}

/** Shoot at the attacked goal; stamina bends speed and accuracy. */
export function doShoot(state, shooter) {
  const goal = attackedGoalCenter(shooter.team);
  const v = shotVelocity(shooter, goal, state.rng);
  state.ball.owner = null;
  state.ball.vx = v.vx;
  state.ball.vy = v.vy;
  state.ball.lastTouch = shooter;
  state.stats[shooter.team].shots += 1;
  state.lastShotClock[shooter.team] = state.clock;
  state.crowdExcitement = Math.min(1, state.crowdExcitement + 0.35);
}

function recordGoal(state, scoringTeam) {
  state.score[scoringTeam] += 1;
  state.stats[scoringTeam].goals += 1;
  state.lastScorer = state.ball.lastTouch;
  state.lastGoalTeam = scoringTeam;
  state.phase = 'goal';
  state.phaseTimer = GOAL_CELEBRATION_SECONDS;
  state.goalBanner = `${TEAMS[scoringTeam].name.toUpperCase()}!`;
  state.crowdExcitement = 1;
  spawnConfetti(state, scoringTeam);
  if (state.lastScorer) state.lastScorer.celebrateTimer = GOAL_CELEBRATION_SECONDS;
}

function spawnConfetti(state, team) {
  const goalX = team === 'foxes' ? PITCH.right : PITCH.left;
  const colors = team === 'foxes' ? ['#FF6B2B', '#FFD166', '#FFF3E6'] : ['#14B8A6', '#7FE3D6', '#E6FFFB'];
  for (let i = 0; i < 90; i++) {
    state.confetti.push({
      x: goalX + (state.rng.next() - 0.5) * 120,
      y: PITCH_CY + (state.rng.next() - 0.5) * 160,
      vx: (state.rng.next() - 0.5) * 260,
      vy: -state.rng.next() * 260 - 40,
      color: colors[i % colors.length],
      size: 3 + state.rng.next() * 4,
      life: 1.6 + state.rng.next() * 0.8,
      spin: (state.rng.next() - 0.5) * 10,
    });
  }
}

/**
 * One fixed tick of match logic (dt seconds). The caller steps players and
 * the ball around this; this file owns clock, phase and ball actions.
 */
export function stepMatch(state, input, sound, dt) {
  if (state.phase === 'title') {
    if (input.startPressed) {
      startMatch(state);
      sound.playWhistle('kickoff');
    }
    return;
  }
  if (state.phase === 'fulltime') {
    if (input.restartPressed) {
      startMatch(state);
      sound.playWhistle('kickoff');
    }
    return;
  }
  if (state.phase === 'kickoff') {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.phase = 'play';
      // The kickoff team's forward nearest the ball takes it.
      const kickers = state.players.filter((p) => p.team === state.kickoffTeam && !p.isGoalkeeper);
      let best = kickers[0];
      let bestD = Infinity;
      for (const p of kickers) {
        const d = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      state.ball.owner = best;
      state.ball.lastTouch = best;
      autoSwitchHuman(state);
    }
    return;
  }
  if (state.phase === 'goal') {
    state.phaseTimer -= dt;
    // Confetti keeps falling through the celebration.
    for (const c of state.confetti) {
      c.life -= dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 320 * dt;
    }
    state.confetti = state.confetti.filter((c) => c.life > 0);
    if (state.phaseTimer <= 0) {
      // The team that conceded restarts from kickoff.
      const conceding = state.lastGoalTeam === 'foxes' ? 'herons' : 'foxes';
      restartAfterGoal(state, conceding);
    }
    return;
  }

  // phase === 'play'
  state.clock += dt;
  state.crowdExcitement = Math.max(0.12, state.crowdExcitement - dt * 0.08);
  if (state.passTarget) {
    state.passTarget.timer -= dt;
    if (state.passTarget.timer <= 0) state.passTarget = null;
  }

  // Human actions, only while a Fox has the ball.
  const carrier = state.ball.owner;
  if (carrier && carrier.team === 'foxes' && carrier.controlled) {
    if (input.passPressed) humanPass(state);
    else if (input.shootPressed) {
      doShoot(state, carrier);
      sound.playKick(0.95);
    } else if (input.clickPass) {
      humanClickPass(state, input.clickPass);
      sound.playKick(0.5);
    }
  }

  // AI carrier: think a few times a second, not every tick.
  state.aiThinkTimer -= dt;
  if (carrier && carrier.team === 'herons' && state.aiThinkTimer <= 0) {
    state.aiThinkTimer = 0.4;
    const action = decideAiCarrierAction(state, carrier);
    if (action.kind === 'shoot') {
      doShoot(state, carrier);
      sound.playKick(0.9);
      state.aiCarrierTarget = null;
    } else if (action.kind === 'pass') {
      doPass(state, carrier, action.target.leadX, action.target.leadY, action.target.speed);
      sound.playKick(0.5);
      state.aiCarrierTarget = null;
    } else {
      // Dribble: keep this target until the next think tick.
      state.aiCarrierTarget = action.target;
    }
  }

  // Goalkeeper distribution: a keeper who smothers the ball does not stand
  // on it forever — after a beat they play it out to a teammate, so the
  // game never stalls on a keeper and never lets a presser farm rebounds.
  if (carrier && carrier.isGoalkeeper) {
    state.gkHoldTimer += dt;
    if (state.gkHoldTimer >= 0.7) {
      state.gkHoldTimer = 0;
      const mates = state.players.filter((p) => p.team === carrier.team && p !== carrier);
      const opps = state.players.filter((p) => p.team !== carrier.team);
      const target = selectPassTarget(carrier, mates, opps);
      if (target) {
        doPass(state, carrier, target.leadX, target.leadY, target.speed);
      } else {
        doPass(state, carrier, PITCH_CX, carrier.y < PITCH_CY ? PITCH.top + 120 : PITCH.bottom - 120, 600);
      }
      sound.playKick(0.5);
    }
  } else {
    state.gkHoldTimer = 0;
  }

  // Ball movement and goal detection.
  const goal = stepBall(state, dt);
  if (goal === 'goal-foxes' || goal === 'goal-herons') {
    const scoring = goal === 'goal-foxes' ? 'foxes' : 'herons';
    recordGoal(state, scoring);
    sound.playWhistle('goal');
    sound.playCrowdCheer(1);
    return;
  }
  const event = resolvePossession(state, dt);
  if (event === 'trap') {
    const newOwner = state.ball.owner;
    if (newOwner && newOwner.team === 'foxes') autoSwitchHuman(state);
    if (state.passTarget && newOwner && newOwner.team === state.passTarget.team) {
      state.passTarget = null;
    }
  }

  if (state.clock >= MATCH_SECONDS) {
    state.clock = MATCH_SECONDS;
    state.phase = 'fulltime';
    state.phaseTimer = 0;
    state.goalBanner = null;
    sound.playWhistle('fulltime');
    sound.playCrowdCheer(0.9);
  }
}

/** Format the clock as MM:SS. */
export function formatClock(seconds) {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Final result line for the full-time screen. */
export function resultLine(state) {
  const { foxes, herons } = state.score;
  if (foxes > herons) return 'Ember Foxes win the Lantern League!';
  if (herons > foxes) return 'Harbor Herons win the Lantern League!';
  return 'A draw under the lanterns — honours even.';
}
