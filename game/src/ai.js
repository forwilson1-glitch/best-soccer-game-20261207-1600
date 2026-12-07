// Lantern League — the brains: smart passing, off-ball movement, pressing
// and goalkeeping. One job: decide where every non-human player runs and
// what the AI does with the ball, so the game rewards shaping a move
// instead of chasing the ball.

import {
  FORMATION,
  GOAL_HALF,
  PASS_SPEED,
  PITCH,
  PITCH_CY,
  SHOT_BASE_SPEED,
  TEAMS,
} from './config.js';
import { attackedGoalCenter, defendedGoalCenter } from './physics.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function distancePointToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/**
 * Pick the best teammate to pass to. Scores each candidate on facing cone,
 * pass-lane clearance, receiver openness and an ideal distance, then leads
 * the receiver so the ball arrives in stride.
 * Returns { mate, leadX, leadY, speed } or null when nobody is worth it.
 */
export function selectPassTarget(carrier, teammates, opponents) {
  let best = null;
  let bestScore = -Infinity;
  const dir = TEAMS[carrier.team].attackDir;
  for (const mate of teammates) {
    if (mate === carrier || mate.isGoalkeeper) continue;
    const dx = mate.x - carrier.x;
    const dy = mate.y - carrier.y;
    const d = Math.hypot(dx, dy);
    if (d < 45 || d > 620) continue;
    const ux = dx / d;
    const uy = dy / d;
    const facingDot = Math.cos(carrier.facing) * ux + Math.sin(carrier.facing) * uy;
    if (facingDot < -0.2) continue;
    const coneScore = Math.pow(clamp((facingDot + 0.2) / 1.2, 0, 1), 1.6);
    // Lead the receiver: where will they be when the ball arrives?
    const travelTime = d / PASS_SPEED;
    const leadX = clamp(mate.x + mate.vx * travelTime * 0.65, PITCH.left + 36, PITCH.right - 36);
    const leadY = clamp(mate.y + mate.vy * travelTime * 0.65, PITCH.top + 36, PITCH.bottom - 36);
    let minOppToLead = Infinity;
    let minLaneDist = Infinity;
    for (const opp of opponents) {
      minOppToLead = Math.min(minOppToLead, dist(opp.x, opp.y, leadX, leadY));
      minLaneDist = Math.min(
        minLaneDist,
        distancePointToSegment(opp.x, opp.y, carrier.x, carrier.y, leadX, leadY),
      );
    }
    const receiverOpen = clamp(minOppToLead / 110, 0, 1);
    const laneClear = clamp((minLaneDist - 22) / 55, 0, 1);
    const distScore = 1 - Math.abs(d - 240) / 400;
    const forwardBias = clamp(((leadX - carrier.x) * dir) / 300, -0.2, 0.35);
    const score = coneScore * 0.4 + laneClear * 0.28 + receiverOpen * 0.2 + distScore * 0.12 + forwardBias;
    if (score > bestScore) {
      bestScore = score;
      best = { mate, leadX, leadY, speed: clamp(d * 1.45, 360, 660) };
    }
  }
  return best;
}

/** Is the lane from `from` to the attacked goal clear enough to shoot? */
export function laneToGoalClear(from, opponents, goal) {
  let minLane = Infinity;
  for (const opp of opponents) {
    minLane = Math.min(minLane, distancePointToSegment(opp.x, opp.y, from.x, from.y, goal.x, goal.y));
  }
  return minLane > 26;
}

/** Formation anchor for a player, stretched toward the ball when attacking. */
export function formationAnchor(player, ball) {
  const team = TEAMS[player.team];
  const slot = FORMATION[player.slot];
  // Mirror the anchor for the team that attacks left.
  let nx = slot.x;
  if (team.attackDir === -1) nx = 1 - slot.x;
  // The whole shape slides toward the ball, defenders less so.
  const slide = player.role === 'GK' ? 0.05 : player.slot <= 2 ? 0.22 : 0.38;
  const ballNx = (ball.x - PITCH.left) / (PITCH.right - PITCH.left);
  const ballNy = (ball.y - PITCH.top) / (PITCH.bottom - PITCH.top);
  const ax = clamp(nx + (ballNx - 0.5) * slide * 2, 0.04, 0.96);
  const ay = clamp(slot.y + (ballNy - 0.5) * 0.3, 0.06, 0.94);
  return {
    x: PITCH.left + ax * (PITCH.right - PITCH.left),
    y: PITCH.top + ay * (PITCH.bottom - PITCH.top),
  };
}

/** Teammates hold shape, keep passing triangles, and make forward runs. */
export function updateTeammates(state, dt) {
  const ball = state.ball;
  const carrier = ball.owner;
  // When the Herons have the ball, the Foxes press: nearest outfielder
  // hunts the carrier, the next shadows the pass lane, the rest hold shape.
  if (carrier && carrier.team === 'herons') {
    const foxes = state.players.filter((p) => p.team === 'foxes' && !p.isGoalkeeper && !p.controlled);
    const ranked = [...foxes].sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
    const presser = ranked[0];
    if (presser) {
      presser.moveTarget = { x: ball.x + carrier.vx * 0.1, y: ball.y + carrier.vy * 0.1 };
      presser.sprinting = true;
    }
    const shadow = ranked[1];
    if (shadow) {
      const herons = state.players.filter((p) => p.team === 'herons' && !p.isGoalkeeper && p !== carrier);
      let threat = null;
      let threatScore = -Infinity;
      for (const h of herons) {
        const s = -dist(h.x, h.y, attackedGoalCenter('herons').x, attackedGoalCenter('herons').y);
        if (s > threatScore) {
          threatScore = s;
          threat = h;
        }
      }
      if (threat) {
        shadow.moveTarget = { x: (ball.x + threat.x) / 2, y: (ball.y + threat.y) / 2 };
      } else {
        shadow.moveTarget = formationAnchor(shadow, ball);
      }
      shadow.sprinting = false;
    }
    for (let i = 2; i < ranked.length; i++) {
      const p = ranked[i];
      p.moveTarget = formationAnchor(p, ball);
      p.sprinting = false;
    }
    const gk = state.players.find((p) => p.team === 'foxes' && p.isGoalkeeper);
    updateGoalkeeper(state, gk, dt);
    return;
  }
  for (const p of state.players) {
    if (p.controlled) continue;
    if (p.team !== 'foxes') continue;
    if (p.isGoalkeeper) {
      updateGoalkeeper(state, p, dt);
      continue;
    }
    const anchor = formationAnchor(p, ball);
    // Space out: don't bunch up on a teammate.
    let tx = anchor.x;
    let ty = anchor.y;
    for (const mate of state.players) {
      if (mate === p || mate.team !== p.team) continue;
      const d = dist(p.x, p.y, mate.x, mate.y);
      if (d > 0.01 && d < 110) {
        tx += ((p.x - mate.x) / d) * (110 - d) * 0.5;
        ty += ((p.y - mate.y) / d) * (110 - d) * 0.5;
      }
    }
    // Forward run: when a teammate has the ball, the far winger sprints
    // behind the last defender to offer a through ball.
    if (carrier && carrier.team === 'foxes' && (p.role === 'LW' || p.role === 'RW')) {
      const goal = attackedGoalCenter('foxes');
      const ahead = dist(p.x, p.y, goal.x, goal.y) < 420;
      if (ahead && p.runTimer <= 0) {
        p.runTimer = 1.4;
      }
    }
    if (p.runTimer > 0) {
      p.runTimer -= dt;
      tx = clamp(p.x + TEAMS.foxes.attackDir * 160, PITCH.left + 30, PITCH.right - 30);
      ty = PITCH_CY + (p.role === 'LW' ? -140 : 140);
    }
    p.moveTarget = { x: clamp(tx, PITCH.left + 20, PITCH.right - 20), y: clamp(ty, PITCH.top + 20, PITCH.bottom - 20) };
    p.sprinting = p.runTimer > 0;
  }
}

/** Opponents: one presses the carrier, the rest mark zones and shadow lanes. */
export function updateOpponents(state, dt) {
  const ball = state.ball;
  const carrier = ball.owner;
  const herons = state.players.filter((p) => p.team === 'herons' && !p.isGoalkeeper);
  if (!carrier) {
    // Loose ball: everyone converges, nearest first.
    for (const p of herons) {
      p.moveTarget = { x: ball.x, y: ball.y };
      p.sprinting = dist(p.x, p.y, ball.x, ball.y) < 260;
    }
    const gk = state.players.find((p) => p.team === 'herons' && p.isGoalkeeper);
    updateGoalkeeper(state, gk, dt);
    return;
  }
  // Rank outfielders by distance to the ball.
  const ranked = [...herons].sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
  const presser = ranked[0];
  const shadow = ranked[1];
  // Primary presser aims at the ball, just ahead of the carrier, to cut the dribble.
  presser.moveTarget = {
    x: ball.x + carrier.vx * 0.1,
    y: ball.y + carrier.vy * 0.1,
  };
  presser.sprinting = true;
  // Second defender shadows the pass lane to the most dangerous Fox.
  if (shadow) {
    const foxes = state.players.filter((p) => p.team === 'foxes' && !p.isGoalkeeper && p !== carrier);
    let threat = null;
    let threatScore = -Infinity;
    for (const f of foxes) {
      const s = -dist(f.x, f.y, attackedGoalCenter('foxes').x, attackedGoalCenter('foxes').y);
      if (s > threatScore) {
        threatScore = s;
        threat = f;
      }
    }
    if (threat) {
      shadow.moveTarget = {
        x: (ball.x + threat.x) / 2,
        y: (ball.y + threat.y) / 2,
      };
    } else {
      shadow.moveTarget = formationAnchor(shadow, ball);
    }
    shadow.sprinting = false;
  }
  for (let i = 2; i < ranked.length; i++) {
    const p = ranked[i];
    p.moveTarget = formationAnchor(p, ball);
    p.sprinting = false;
  }
  const gk = state.players.find((p) => p.team === 'herons' && p.isGoalkeeper);
  updateGoalkeeper(state, gk, dt);
}

/**
 * Goalkeeper: shuffles along an arc bisecting the posts and the ball, and
 * dives when a shot is on its way. A diving keeper covers a wider radius.
 */
export function updateGoalkeeper(state, gk, dt) {
  if (!gk) return;
  const ball = state.ball;
  const goal = defendedGoalCenter(gk.team);
  const homeDir = gk.team === 'foxes' ? 1 : -1; // step out from the line
  if (gk.diveTimer > 0) {
    gk.diveTimer -= dt;
    // Dive: hurl toward a point well past the predicted crossing.
    gk.moveTarget = { x: gk.x, y: gk.y + gk.diveDir * 70 };
    gk.sprinting = true;
    return;
  }
  const toBallY = ball.y - goal.y;
  const arcX = goal.x + homeDir * clamp(Math.abs(ball.x - goal.x) * 0.14, 18, 52);
  const arcY = clamp(goal.y + toBallY * 0.16, goal.y - 58, goal.y + 58);
  gk.moveTarget = { x: arcX, y: arcY };
  gk.sprinting = false;
  // Shot prediction: is the ball flying at our goal, and where will it cross?
  if (!ball.owner && ball.vx * homeDir < -180) {
    const timeToLine = (goal.x - ball.x) / ball.vx;
    if (timeToLine > 0.04 && timeToLine < 0.42) {
      const predictedY = ball.y + ball.vy * timeToLine;
      if (Math.abs(predictedY - goal.y) <= GOAL_HALF + 18) {
        const offset = predictedY - gk.y;
        if (Math.abs(offset) > 22) {
          gk.diveDir = offset > 0 ? 1 : -1;
          gk.diveTimer = 0.32;
        }
      }
    }
  }
}

/** When the ball changes feet, control jumps to the Fox nearest the ball. */
export function autoSwitchHuman(state) {
  const foxes = state.players.filter((p) => p.team === 'foxes' && !p.isGoalkeeper);
  for (const p of foxes) p.controlled = false;
  const ball = state.ball;
  let best = null;
  let bestD = Infinity;
  for (const p of foxes) {
    const d = dist(p.x, p.y, ball.x, ball.y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  if (best) best.controlled = true;
  return best;
}

/** AI with the ball: shoot when close and clear, else pass, else dribble. */
export function decideAiCarrierAction(state, carrier) {
  const goal = attackedGoalCenter(carrier.team);
  const dGoal = dist(carrier.x, carrier.y, goal.x, goal.y);
  const opponents = state.players.filter((p) => p.team !== carrier.team);
  const mates = state.players.filter((p) => p.team === carrier.team && p !== carrier);
  // Shoot: a clear lane inside 340px, or any look inside 200px — a keeper
  // can still save it, but the AI must actually pull the trigger sometimes.
  // A short cooldown after any shot stops rebound spam.
  const cooled = state.clock - (state.lastShotClock?.[carrier.team] ?? -10) >= 2.5;
  if (cooled && dGoal < 340 && laneToGoalClear(carrier, opponents, goal)) {
    return { kind: 'shoot' };
  }
  if (cooled && dGoal < 200) {
    return { kind: 'shoot' };
  }
  // Close to goal, the carrier holds the ball and drives instead of passing.
  // A carrier being pressed plays it off at once instead of losing it.
  const pressed = (carrier.pressTime || 0) > 0.25;
  const passChance = pressed ? 1.0 : dGoal < 420 ? 0.3 : 0.55;
  if (state.rng.chance(passChance)) {
    const target = selectPassTarget(carrier, mates, opponents);
    if (target) return { kind: 'pass', target };
  }
  // Dribble toward the edge of the box, not the goal line: running straight
  // at the posts ends pinned in the corner. From close in, go at the goal.
  let tx;
  let ty;
  if (dGoal < 220) {
    tx = goal.x;
    ty = goal.y;
  } else {
    const dir = TEAMS[carrier.team].attackDir;
    tx = goal.x - dir * 220;
    ty = carrier.y + (goal.y - carrier.y) * 0.5;
  }
  let nearest = null;
  let nearestD = Infinity;
  for (const opp of opponents) {
    const d = dist(carrier.x, carrier.y, opp.x, opp.y);
    if (d < nearestD) {
      nearestD = d;
      nearest = opp;
    }
  }
  if (nearest && nearestD < 90) {
    ty = carrier.y + (carrier.y < nearest.y ? -120 : 120);
    ty = clamp(ty, PITCH.top + 30, PITCH.bottom - 30);
  }
  return { kind: 'dribble', target: { x: tx, y: ty } };
}

/** Shot speed and spread for a shooter at their current stamina. */
export function shotVelocity(shooter, goal, rng) {
  const stamina = shooter.stamina;
  const speed = SHOT_BASE_SPEED * (0.74 + 0.26 * stamina);
  const spread = (1 - stamina) * 0.11;
  const aimY = clamp(
    goal.y + (rng.next() - 0.5) * 2 * GOAL_HALF * 0.7,
    goal.y - GOAL_HALF + 10,
    goal.y + GOAL_HALF - 10,
  );
  const angle = Math.atan2(aimY - shooter.y, goal.x - shooter.x) + (rng.next() - 0.5) * 2 * spread;
  return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}
