// Lantern League — keyboard and mouse input.
// One job: turn raw DOM events into a small, frame-stable input state the
// simulation reads: a move vector, sprint, and edge-triggered actions
// (pass, shoot, click-pass, start/restart).

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    passPressed: false, // consumed by the sim each tick
    shootPressed: false,
    clickPass: null, // {x, y} in canvas pixels, consumed by the sim
    startPressed: false,
    restartPressed: false,
  };

  const MOVE_KEYS = {
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    KeyW: [0, -1],
    KeyS: [0, 1],
    KeyA: [-1, 0],
    KeyD: [1, 0],
  };

  function recomputeMove() {
    let x = 0;
    let y = 0;
    for (const code of keys) {
      const v = MOVE_KEYS[code];
      if (v) {
        x += v[0];
        y += v[1];
      }
    }
    const len = Math.hypot(x, y);
    state.moveX = len > 0 ? x / len : 0;
    state.moveY = len > 0 ? y / len : 0;
    state.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  }

  function onKeyDown(e) {
    if (e.code in MOVE_KEYS || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(e.code);
    if (e.code === 'Space') {
      state.passPressed = true;
      e.preventDefault();
    }
    if (e.code === 'KeyX' || e.code === 'KeyK') state.shootPressed = true;
    if (e.code === 'Enter') state.startPressed = true;
    if (e.code === 'KeyR') state.restartPressed = true;
    recomputeMove();
  }

  function onKeyUp(e) {
    keys.delete(e.code);
    recomputeMove();
  }

  function onPointerDown(e) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    state.clickPass = {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  function onBlur() {
    keys.clear();
    recomputeMove();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('pointerdown', onPointerDown);

  return {
    state,
    /** The sim calls this after reading the edge-triggered actions each tick. */
    consumeEdges() {
      state.passPressed = false;
      state.shootPressed = false;
      state.clickPass = null;
      state.startPressed = false;
      state.restartPressed = false;
    },
  };
}
