// Lantern League — shared constants: canvas, pitch, teams, tuning.
// One job: every number the rest of the game agrees on lives here.

export const CANVAS_W = 1280;
export const CANVAS_H = 720;

// The pitch sits inside the canvas with room for stands and lanterns.
export const PITCH = {
  left: 100,
  top: 92,
  right: 1180,
  bottom: 628,
};
export const PITCH_W = PITCH.right - PITCH.left;
export const PITCH_H = PITCH.bottom - PITCH.top;
export const PITCH_CX = (PITCH.left + PITCH.right) / 2;
export const PITCH_CY = (PITCH.top + PITCH.bottom) / 2;

// Goal mouth: centred vertically on each end line.
export const GOAL_HALF = 70;
export const GOAL_TOP = PITCH_CY - GOAL_HALF;
export const GOAL_BOTTOM = PITCH_CY + GOAL_HALF;
export const GOAL_DEPTH = 26;

export const MATCH_SECONDS = 180; // 3:00, clock counts up
export const GOAL_CELEBRATION_SECONDS = 2.6;
export const KICKOFF_PAUSE_SECONDS = 1.1;

export const PLAYER_RADIUS = 13;
export const BALL_RADIUS = 7;
export const PLAYER_BASE_SPEED = 205;
export const PLAYER_SPRINT_BONUS = 85;
export const PASS_SPEED = 560;
export const SHOT_BASE_SPEED = 720;
export const BALL_FRICTION = 0.985; // per tick at 60 Hz
export const BALL_STOP_SPEED = 12;

// Possession: how close a player must be to trap a loose ball.
export const TRAP_RADIUS = 24;
// Pressing: an opponent glued to the carrier this long pokes the ball loose.
export const PRESS_STEAL_SECONDS = 0.45;
export const PRESS_RADIUS = 26;

export const TEAMS = {
  foxes: {
    id: 'foxes',
    name: 'Ember Foxes',
    short: 'FOX',
    attackDir: 1, // attacks the right-hand goal
    primary: '#FF6B2B',
    dark: '#C2410C',
    light: '#FFB37A',
    kit: '#FF6B2B',
    trim: '#FFF3E6',
  },
  herons: {
    id: 'herons',
    name: 'Harbor Herons',
    short: 'HER',
    attackDir: -1, // attacks the left-hand goal
    primary: '#14B8A6',
    dark: '#0F766E',
    light: '#7FE3D6',
    kit: '#14B8A6',
    trim: '#E6FFFB',
  },
};

// Formation anchors, as fractions of the pitch (0..1), from each team's
// own left-to-right view: [goalkeeper, left back, right back, left wing, right wing].
export const FORMATION = [
  { role: 'GK', x: 0.03, y: 0.5 },
  { role: 'LB', x: 0.28, y: 0.22 },
  { role: 'RB', x: 0.28, y: 0.78 },
  { role: 'LW', x: 0.62, y: 0.2 },
  { role: 'RW', x: 0.62, y: 0.8 },
];

// Palette tokens for the night scene (one hue per job, per better-colors).
export const PALETTE = {
  night: '#0B1220',
  stand: '#111C33',
  pitchLight: '#2E9E5B',
  pitchDark: '#278A4E',
  line: 'rgba(255,255,255,0.85)',
  board: '#E8B34B',
  lanternGlow: 'rgba(255,190,90,0.55)',
  hudPanel: 'rgba(8,15,30,0.82)',
  hudText: '#F8FAFC',
  hudMuted: '#B6C2D2',
  ball: '#F8FAFC',
};
