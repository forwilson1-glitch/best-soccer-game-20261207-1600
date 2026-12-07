// Lantern League — everything the eye sees.
// One job: draw one frame from the match state onto the canvas: night
// street, lantern light, marked pitch, crowd, players, ball, scoreboard
// and overlays. No layout or logic lives here, only drawing.

import {
  CANVAS_H,
  CANVAS_W,
  GOAL_BOTTOM,
  GOAL_DEPTH,
  GOAL_TOP,
  MATCH_SECONDS,
  PALETTE,
  PITCH,
  PITCH_CX,
  PITCH_CY,
  PLAYER_RADIUS,
  TEAMS,
} from './config.js';
import { formatClock, resultLine } from './match.js';

const TAU = Math.PI * 2;

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The crowd is seeded once per match so it never reshuffles between frames. */
export function buildCrowd(rng) {
  const crowd = [];
  const palette = ['#FF6B2B', '#14B8A6', '#F8FAFC', '#FACC15', '#F472B6', '#93C5FD', '#FDA4AF'];
  for (let i = 0; i < 120; i++) {
    const topSide = i % 2 === 0;
    crowd.push({
      x: 60 + rng.next() * (CANVAS_W - 120),
      y: topSide ? 18 + rng.next() * 52 : CANVAS_H - 70 + rng.next() * 52,
      color: palette[Math.floor(rng.next() * palette.length)],
      phase: rng.next() * TAU,
      speed: 1.6 + rng.next() * 1.6,
      size: 5 + rng.next() * 3,
      lantern: rng.next() < 0.16,
    });
  }
  return crowd;
}

function drawNightAndStands(ctx, state, crowd, time) {
  ctx.fillStyle = PALETTE.night;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  // Stands: two dark bands above and below the pitch.
  ctx.fillStyle = PALETTE.stand;
  ctx.fillRect(0, 0, CANVAS_W, PITCH.top - 14);
  ctx.fillRect(0, PITCH.bottom + 14, CANVAS_W, CANVAS_H - PITCH.bottom - 14);
  // Crowd: bobbing dots, jumping when the excitement is high.
  const excitement = state.crowdExcitement;
  for (const fan of crowd) {
    const bob = Math.sin(time * fan.speed + fan.phase) * (1.5 + excitement * 5);
    const jump = excitement > 0.7 ? Math.abs(Math.sin(time * 7 + fan.phase)) * -9 : 0;
    ctx.fillStyle = fan.color;
    circle(ctx, fan.x, fan.y + bob + jump, fan.size);
    if (fan.lantern) {
      ctx.fillStyle = PALETTE.lanternGlow;
      circle(ctx, fan.x, fan.y + bob + jump - fan.size - 6, 3.5);
    }
  }
  // Warm string lanterns along the top and bottom edges.
  drawLanternStrings(ctx, time, state);
}

function drawLanternStrings(ctx, time, state) {
  const sway = Math.sin(time * 1.4) * 3 + (state.crowdExcitement > 0.7 ? Math.sin(time * 9) * 4 : 0);
  for (const y of [10, CANVAS_H - 10]) {
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= CANVAS_W; x += 80) {
      ctx.lineTo(x, y + Math.sin(x * 0.01 + time) * 2);
    }
    ctx.stroke();
    for (let x = 40; x < CANVAS_W; x += 80) {
      const lx = x + sway * 0.4;
      const ly = y + 8 + Math.sin(x * 0.01 + time) * 2;
      const glow = ctx.createRadialGradient(lx, ly, 2, lx, ly, 26);
      glow.addColorStop(0, PALETTE.lanternGlow);
      glow.addColorStop(1, 'rgba(255,190,90,0)');
      ctx.fillStyle = glow;
      circle(ctx, lx, ly, 26);
      ctx.fillStyle = '#FFB347';
      circle(ctx, lx, ly, 6);
      ctx.fillStyle = '#FFE1A8';
      circle(ctx, lx - 1.5, ly - 1.5, 2.5);
    }
  }
}

function drawPitch(ctx) {
  // Mowing stripes.
  const stripes = 9;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? PALETTE.pitchLight : PALETTE.pitchDark;
    ctx.fillRect(PITCH.left + (i * (PITCH.right - PITCH.left)) / stripes, PITCH.top, (PITCH.right - PITCH.left) / stripes + 1, PITCH.bottom - PITCH.top);
  }
  // Rebound boards: a warm wooden frame around the pitch.
  ctx.strokeStyle = PALETTE.board;
  ctx.lineWidth = 8;
  ctx.strokeRect(PITCH.left - 4, PITCH.top - 4, PITCH.right - PITCH.left + 8, PITCH.bottom - PITCH.top + 8);
  // White markings.
  ctx.strokeStyle = PALETTE.line;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
  ctx.beginPath();
  ctx.moveTo(PITCH_CX, PITCH.top);
  ctx.lineTo(PITCH_CX, PITCH.bottom);
  ctx.stroke();
  circle(ctx, PITCH_CX, PITCH_CY, 70);
  ctx.stroke();
  circle(ctx, PITCH_CX, PITCH_CY, 3);
  ctx.fillStyle = PALETTE.line;
  ctx.fill();
  // Penalty boxes.
  ctx.strokeRect(PITCH.left, PITCH_CY - 110, 130, 220);
  ctx.strokeRect(PITCH.right - 130, PITCH_CY - 110, 130, 220);
  ctx.strokeRect(PITCH.left, PITCH_CY - 60, 52, 120);
  ctx.strokeRect(PITCH.right - 52, PITCH_CY - 60, 52, 120);
  // Corner arcs.
  for (const [cx, cy, a0] of [
    [PITCH.left, PITCH.top, 0],
    [PITCH.right, PITCH.top, Math.PI / 2],
    [PITCH.right, PITCH.bottom, Math.PI],
    [PITCH.left, PITCH.bottom, -Math.PI / 2],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 18, a0, a0 + Math.PI / 2);
    ctx.stroke();
  }
  drawGoal(ctx, PITCH.left, -1);
  drawGoal(ctx, PITCH.right, 1);
}

function drawGoal(ctx, x, dir) {
  // Net: a small box behind the line, with a mesh.
  const gx = dir === -1 ? x - GOAL_DEPTH : x;
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(gx, GOAL_TOP, GOAL_DEPTH, GOAL_BOTTOM - GOAL_TOP);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = GOAL_TOP + ((GOAL_BOTTOM - GOAL_TOP) * i) / 4;
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx + GOAL_DEPTH, y);
    ctx.stroke();
  }
  for (let i = 0; i <= 3; i++) {
    const nx = gx + (GOAL_DEPTH * i) / 3;
    ctx.beginPath();
    ctx.moveTo(nx, GOAL_TOP);
    ctx.lineTo(nx, GOAL_BOTTOM);
    ctx.stroke();
  }
  // Posts.
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(x - 3, GOAL_TOP - 3, 6, 6);
  ctx.fillRect(x - 3, GOAL_BOTTOM - 3, 6, 6);
}

function drawPlayers(ctx, state, time) {
  for (const p of state.players) {
    const team = TEAMS[p.team];
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    circle(ctx, p.x + 2, p.y + 4, PLAYER_RADIUS);
    // Body: team kit with a light trim ring.
    ctx.fillStyle = team.kit;
    circle(ctx, p.x, p.y, PLAYER_RADIUS);
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, TAU);
    ctx.stroke();
    // Facing tick.
    ctx.strokeStyle = team.trim;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x + Math.cos(p.facing) * (PLAYER_RADIUS - 2), p.y + Math.sin(p.facing) * (PLAYER_RADIUS - 2));
    ctx.lineTo(p.x + Math.cos(p.facing) * (PLAYER_RADIUS + 5), p.y + Math.sin(p.facing) * (PLAYER_RADIUS + 5));
    ctx.stroke();
    // Goalkeeper wears a distinct sash.
    if (p.isGoalkeeper) {
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_RADIUS - 4, -0.6, 0.6);
      ctx.stroke();
    }
    // Number.
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), p.x, p.y + 0.5);
    // Controlled player: ring + stamina arc + name tag.
    if (p.controlled) {
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_RADIUS + 6 + Math.sin(time * 5) * 1.5, 0, TAU);
      ctx.stroke();
      // Stamina arc under the feet: green to red.
      const frac = p.stamina;
      ctx.strokeStyle = frac > 0.45 ? '#4ADE80' : frac > 0.2 ? '#FACC15' : '#F87171';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_RADIUS + 11, -Math.PI / 2, -Math.PI / 2 + TAU * frac);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText('YOU', p.x, p.y - PLAYER_RADIUS - 16);
    }
    // Celebration: scorer bounces.
    if (p.celebrateTimer > 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.fillText('GOAL!', p.x, p.y - PLAYER_RADIUS - 26);
    }
  }
}

function drawBall(ctx, state, time) {
  const ball = state.ball;
  // Motion trail when the ball is flying.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 200) {
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ball.x - (ball.vx / speed) * 34, ball.y - (ball.vy / speed) * 34);
    ctx.lineTo(ball.x, ball.y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  circle(ctx, ball.x + 2, ball.y + 4, 7);
  ctx.fillStyle = PALETTE.ball;
  circle(ctx, ball.x, ball.y, 7);
  ctx.fillStyle = '#111827';
  circle(ctx, ball.x - 2, ball.y - 1, 2);
  circle(ctx, ball.x + 3, ball.y + 2, 1.6);
  // Pass target reticle: where the smart pass is aimed.
  if (state.passTarget) {
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(state.passTarget.x, state.passTarget.y, 12 + Math.sin(time * 8) * 2, 0, TAU);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawConfetti(ctx, state) {
  for (const c of state.confetti) {
    ctx.fillStyle = c.color;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.life * c.spin);
    ctx.fillRect(-c.size / 2, -c.size / 2, c.size, c.size * 0.6);
    ctx.restore();
  }
}

function drawScoreboard(ctx, state) {
  const w = 420;
  const h = 64;
  const x = (CANVAS_W - w) / 2;
  const y = 12;
  ctx.fillStyle = PALETTE.hudPanel;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  roundRect(ctx, x, y, w, h, 12);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Team names.
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillStyle = TEAMS.foxes.light;
  ctx.textAlign = 'right';
  ctx.fillText('EMBER FOXES', x + 132, y + 20);
  ctx.fillStyle = TEAMS.herons.light;
  ctx.textAlign = 'left';
  ctx.fillText('HARBOR HERONS', x + w - 132, y + 20);
  // Score, big and tabular so it never wobbles.
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudText;
  ctx.textAlign = 'center';
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillText(`${state.score.foxes} — ${state.score.herons}`, x + w / 2, y + 24);
  // Clock, tabular numerals, with the phase beside it.
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = PALETTE.hudMuted;
  const phaseLabel = state.phase === 'play' ? '' : state.phase === 'kickoff' ? ' · KICK-OFF' : state.phase === 'goal' ? ' · GOAL' : state.phase === 'fulltime' ? ' · FULL TIME' : ' · LANTERN LEAGUE';
  ctx.fillText(`${formatClock(state.clock)} / ${formatClock(MATCH_SECONDS)}${phaseLabel}`, x + w / 2, y + 50);
  // Small possession dots under each name.
  ctx.fillStyle = TEAMS.foxes.primary;
  circle(ctx, x + 132, y + 42, 4);
  ctx.fillStyle = TEAMS.herons.primary;
  circle(ctx, x + w - 132, y + 42, 4);
}

function drawBanner(ctx, text, sub, color) {
  const w = 560;
  const h = 92;
  const x = (CANVAS_W - w) / 2;
  const y = 150;
  ctx.fillStyle = 'rgba(8,15,30,0.88)';
  roundRect(ctx, x, y, w, h, 16);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  roundRect(ctx, x, y, w, h, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.fillText(text, CANVAS_W / 2, y + 34);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText(sub, CANVAS_W / 2, y + 68);
}

function drawTitleOverlay(ctx, state) {
  ctx.fillStyle = 'rgba(5,10,20,0.55)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFD166';
  ctx.font = '800 64px system-ui, sans-serif';
  ctx.fillText('LANTERN LEAGUE', CANVAS_W / 2, 210);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText('5-a-side night football · Ember Foxes vs Harbor Herons', CANVAS_W / 2, 258);
  ctx.fillStyle = PALETTE.hudMuted;
  ctx.font = '500 18px system-ui, sans-serif';
  ctx.fillText('Move  WASD / Arrows      Sprint  Shift      Pass  Space      Shoot  X', CANVAS_W / 2, 320);
  ctx.fillText('Click anywhere to pass toward it · First to lead when the whistle blows at 03:00', CANVAS_W / 2, 350);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 24px system-ui, sans-serif';
  ctx.fillText('Press ENTER to kick off', CANVAS_W / 2, 420);
  ctx.fillStyle = PALETTE.hudMuted;
  ctx.font = '500 15px system-ui, sans-serif';
  ctx.fillText('Boards keep the ball in play — street football rules. Watch your stamina: sprinting drains it,', CANVAS_W / 2, 470);
  ctx.fillText('and a tired shot flies slower and wider.', CANVAS_W / 2, 492);
  void state;
}

function drawFulltimeOverlay(ctx, state) {
  ctx.fillStyle = 'rgba(5,10,20,0.6)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const winner = state.score.foxes > state.score.herons ? 'foxes' : state.score.herons > state.score.foxes ? 'herons' : null;
  const color = winner ? TEAMS[winner].primary : '#F8FAFC';
  drawBanner(ctx, 'FULL TIME', resultLine(state), color);
  const s = state.stats;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '600 19px system-ui, sans-serif';
  ctx.fillText(`Final score  ${state.score.foxes} — ${state.score.herons}`, CANVAS_W / 2, 280);
  ctx.fillStyle = PALETTE.hudMuted;
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.fillText(`Foxes — shots ${s.foxes.shots} · passes ${s.foxes.passes}      Herons — shots ${s.herons.shots} · passes ${s.herons.passes}`, CANVAS_W / 2, 312);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 22px system-ui, sans-serif';
  ctx.fillText('Press R to play again', CANVAS_W / 2, 360);
}

function drawKickoffBadge(ctx, state) {
  if (state.phase !== 'kickoff') return;
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(8,15,30,0.8)';
  roundRect(ctx, CANVAS_W / 2 - 130, 300, 260, 54, 12);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 26px system-ui, sans-serif';
  ctx.fillText('KICK OFF', CANVAS_W / 2, 328);
}

/** Draw one frame. `time` is seconds since page load, for idle animation. */
export function renderFrame(ctx, state, crowd, time) {
  drawNightAndStands(ctx, state, crowd, time);
  drawPitch(ctx);
  drawConfetti(ctx, state);
  drawPlayers(ctx, state, time);
  drawBall(ctx, state, time);
  drawScoreboard(ctx, state);
  drawKickoffBadge(ctx, state);
  if (state.phase === 'goal' && state.goalBanner) {
    const scorerTeam = state.lastScorer ? state.lastScorer.team : 'foxes';
    drawBanner(ctx, 'GOAL!', `${TEAMS[scorerTeam].name} — ${state.score.foxes} : ${state.score.herons}`, TEAMS[scorerTeam].primary);
  }
  if (state.phase === 'title') drawTitleOverlay(ctx, state);
  if (state.phase === 'fulltime') drawFulltimeOverlay(ctx, state);
}
