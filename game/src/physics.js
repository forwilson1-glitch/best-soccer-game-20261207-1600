// Lantern League — movement, stamina, ball physics and possession.
// One job: given a match state and the human input, advance every body one
// fixed tick (dt seconds): players run and tire, the ball rolls, bounces off
// the street boards, and changes feet on traps, tackles and passes.

import {
  BALL_FRICTION,
  BALL_RADIUS,
  BALL_STOP_SPEED,
  GOAL_BOTTOM,
  GOAL_DEPTH,
  GOAL_TOP,
  PITCH,
  PITCH_CY,
  PLAYER_BASE_SPEED,
  PLAYER_RADIUS,
  PLAYER_SPRINT_BONUS,
  PRESS_RADIUS,
  PRESS_STEAL_SECONDS,
  TRAP_RADIUS,
} from './config.js';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Speed a player can reach right now: sprint bonus fades as stamina drains. */
export function currentTopSpeed(player, sprinting) {
  const stamina = player.stamina;
  let speed = PLAYER_BASE_SPEED;
  if (stamina < 0.2) speed *= 0.88; // winded players jog slower
  if (sprinting && !player.exhausted) {
    const bonus = PLAYER_SPRINT_BONUS * smoothstep(0.08, 0.45, stamina);
    speed += bonus;
  }
  return speed;
}

function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Drain or recover stamina for one tick; returns nothing, mutates player. */
export function stepStamina(player, sprinting, moving, dt) {
  if (sprinting && moving && !player.exhausted) {
    player.stamina -= 0.3 * dt;
  } else if (moving) {
    player.stamina += 0.11 * dt;
  } else {
    player.stamina += 0.24 * dt;
  }
  player.stamina = clamp(player.stamina, 0, 1);
  if (player.stamina <= 0) player.exhausted = true;
  if (player.exhausted && player.stamina >= 0.22) player.exhausted = false;
}

/**
 * Steer one player toward a target point (or a raw move vector) for one tick.
 * `target` is {x, y} to seek, or null to use `move` {x, y} directly.
 */
export function stepPlayerMotion(player, target, move, sprinting, dt) {
  const top = currentTopSpeed(player, sprinting);
  let dx = 0;
  let dy = 0;
  if (target) {
    dx = target.x - player.x;
    dy = target.y - player.y;
    const d = Math.hypot(dx, dy);
    if (d > 4) {
      dx /= d;
      dy /= d;
    } else {
      dx = 0;
      dy = 0;
    }
  } else if (move) {
    dx = move.x;
    dy = move.y;
  }
  const moving = dx !== 0 || dy !== 0;
  // Accelerate toward the desired velocity, then cap it.
  player.vx += dx * top * 6 * dt;
  player.vy += dy * top * 6 * dt;
  const speed = Math.hypot(player.vx, player.vy);
  if (speed > top) {
    player.vx = (player.vx / speed) * top;
    player.vy = (player.vy / speed) * top;
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  // Friction when no input: players stop instead of sliding forever.
  if (!moving) {
    player.vx *= 0.82;
    player.vy *= 0.82;
  }
  player.x = clamp(player.x, PITCH.left + PLAYER_RADIUS, PITCH.right - PLAYER_RADIUS);
  player.y = clamp(player.y, PITCH.top + PLAYER_RADIUS, PITCH.bottom - PLAYER_RADIUS);
  if (moving) player.facing = Math.atan2(dy, dx);
  stepStamina(player, sprinting, moving, dt);
  return moving;
}

/** Keep players from standing inside each other: a soft push-apart. */
export function separatePlayers(players) {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_RADIUS * 2 - 2;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

/**
 * Advance the ball one tick. Returns 'goal-foxes' | 'goal-herons' | null.
 * The ball rebounds off the street boards everywhere except the two goal
 * mouths, where crossing the line is a goal.
 */
export function stepBall(state, dt) {
  const ball = state.ball;
  if (state.phase === 'goal' || state.phase === 'fulltime' || state.phase === 'title') {
    return null;
  }
  if (ball.owner) {
    // Dribbled ball rides a step ahead of its owner's feet.
    const o = ball.owner;
    ball.x = o.x + Math.cos(o.facing) * (PLAYER_RADIUS + BALL_RADIUS + 2);
    ball.y = o.y + Math.sin(o.facing) * (PLAYER_RADIUS + BALL_RADIUS + 2);
    ball.vx = o.vx;
    ball.vy = o.vy;
    return null;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.vx *= BALL_FRICTION;
  ball.vy *= BALL_FRICTION;
  if (Math.hypot(ball.vx, ball.vy) < BALL_STOP_SPEED) {
    ball.vx = 0;
    ball.vy = 0;
  }
  const inMouth = ball.y > GOAL_TOP && ball.y < GOAL_BOTTOM;
  // Left end line: Foxes defend it, Herons attack it.
  if (ball.x - BALL_RADIUS <= PITCH.left) {
    if (inMouth) return 'goal-herons';
    ball.x = PITCH.left + BALL_RADIUS;
    ball.vx = Math.abs(ball.vx) * 0.72;
    state.lastBoardHit = state.clock;
  }
  if (ball.x + BALL_RADIUS >= PITCH.right) {
    if (inMouth) return 'goal-foxes';
    ball.x = PITCH.right - BALL_RADIUS;
    ball.vx = -Math.abs(ball.vx) * 0.72;
    state.lastBoardHit = state.clock;
  }
  if (ball.y - BALL_RADIUS <= PITCH.top) {
    ball.y = PITCH.top + BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * 0.72;
    state.lastBoardHit = state.clock;
  }
  if (ball.y + BALL_RADIUS >= PITCH.bottom) {
    ball.y = PITCH.bottom - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * 0.72;
    state.lastBoardHit = state.clock;
  }
  // Shots that fly past the line but outside the mouth are dead: the keeper
  // collects them (handled by possession below), so clamp inside the goal box.
  ball.x = clamp(ball.x, PITCH.left - GOAL_DEPTH, PITCH.right + GOAL_DEPTH);
  ball.y = clamp(ball.y, PITCH.top, PITCH.bottom);
  return null;
}

/**
 * Resolve who has the ball after movement: traps of loose balls, the
 * goalkeeper smothering a slow ball, and a presser poking it loose.
 * Returns an event string the match layer reacts to, or null.
 */
export function resolvePossession(state, dt) {
  const ball = state.ball;
  const players = state.players;
  if (state.phase !== 'play') return null;

  if (ball.owner) {
    const carrier = ball.owner;
    // A nearby opponent pressing the carrier pokes the ball loose. The
    // check is against the carrier, not the ball: the ball rides a step
    // ahead of the carrier's feet, and the separation rule keeps opponents
    // a body's width away, so measuring to the ball could never trigger.
    let pressed = false;
    for (const p of players) {
      if (p.team === carrier.team || p.isGoalkeeper) continue;
      if (dist(p.x, p.y, carrier.x, carrier.y) < PRESS_RADIUS) {
        pressed = true;
        carrier.pressTime = (carrier.pressTime || 0) + dt;
        if (carrier.pressTime >= PRESS_STEAL_SECONDS) {
          carrier.pressTime = 0;
          const angle = Math.atan2(ball.y - p.y, ball.x - p.x) + (state.rng.next() - 0.5) * 0.8;
          ball.owner = null;
          ball.vx = Math.cos(angle) * 260;
          ball.vy = Math.sin(angle) * 260;
          ball.lastTouch = p;
          return 'tackle';
        }
      }
    }
    // Only reset the press timer when nobody is actually pressing.
    if (!pressed) carrier.pressTime = 0;
    return null;
  }

  // Loose ball: the nearest player inside the trap radius takes it.
  let best = null;
  let bestD = Infinity;
  for (const p of players) {
    const d = dist(p.x, p.y, ball.x, ball.y);
    const reach = p.isGoalkeeper ? TRAP_RADIUS + 10 : TRAP_RADIUS;
    if (d < reach && d < bestD) {
      best = p;
      bestD = d;
    }
  }
  if (best) {
    ball.owner = best;
    ball.vx = 0;
    ball.vy = 0;
    ball.lastTouch = best;
    return 'trap';
  }
  return null;
}

/** Where a team's goal is: the goal it defends (left for Foxes). */
export function defendedGoalCenter(teamId) {
  if (teamId === 'foxes') return { x: PITCH.left, y: PITCH_CY };
  return { x: PITCH.right, y: PITCH_CY };
}

/** Where a team attacks: the goal it shoots at. */
export function attackedGoalCenter(teamId) {
  if (teamId === 'foxes') return { x: PITCH.right, y: PITCH_CY };
  return { x: PITCH.left, y: PITCH_CY };
}
