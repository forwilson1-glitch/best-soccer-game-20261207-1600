// Lantern League — procedural sound, no audio files.
// One job: whistle, kick thump and crowd cheer, all synthesized with
// WebAudio on first user gesture. Silent (but harmless) when audio is
// unavailable, e.g. a headless screenshot run.

export function createSoundEngine() {
  let ctx = null;
  let master = null;
  let murmurStarted = false;

  function ensureContext() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createDynamicsCompressor();
      master.threshold.value = -18;
      master.ratio.value = 6;
      master.connect(ctx.destination);
    } catch {
      ctx = null;
    }
    return ctx;
  }

  /** Call from any key/click handler: unlocks audio and starts the crowd bed. */
  function unlock() {
    const c = ensureContext();
    if (!c) return;
    if (c.state === 'suspended') c.resume().catch(() => {});
    if (!murmurStarted) {
      murmurStarted = true;
      startCrowdMurmur();
    }
  }

  function noiseBuffer(seconds) {
    const c = ctx;
    const buf = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Low continuous crowd murmur under everything, so the ground never feels dead.
  function startCrowdMurmur() {
    try {
      const src = ctx.createBufferSource();
      src.buffer = noiseBuffer(2);
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 620;
      filter.Q.value = 0.8;
      const gain = ctx.createGain();
      gain.gain.value = 0.015;
      src.connect(filter).connect(gain).connect(master);
      src.start();
    } catch {
      /* audio is decoration, never fatal */
    }
  }

  function whistleBlast(when, duration) {
    // Two detuned triangles + a breath of band-passed noise = pea whistle.
    for (const freq of [2760, 2825]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(0.16, when + 0.02);
      gain.gain.setValueAtTime(0.16, when + duration - 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 34;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.05;
      lfo.connect(lfoGain).connect(gain.gain);
      osc.connect(gain).connect(master);
      osc.start(when);
      osc.stop(when + duration + 0.05);
      lfo.start(when);
      lfo.stop(when + duration + 0.05);
    }
  }

  /** pattern: 'kickoff' | 'goal' | 'fulltime' */
  function playWhistle(pattern = 'kickoff') {
    if (!ensureContext()) return;
    try {
      const t0 = ctx.currentTime + 0.02;
      if (pattern === 'kickoff') whistleBlast(t0, 0.28);
      else if (pattern === 'goal') {
        whistleBlast(t0, 0.18);
        whistleBlast(t0 + 0.24, 0.18);
      } else {
        whistleBlast(t0, 0.22);
        whistleBlast(t0 + 0.3, 0.14);
        whistleBlast(t0 + 0.52, 0.55);
      }
    } catch {
      /* ignore */
    }
  }

  /** power 0..1: soft pass tap vs booming shot. */
  function playKick(power = 0.6) {
    if (!ensureContext()) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(44, t + 0.075);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.25 + 0.45 * power, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain).connect(master);
      osc.start(t);
      osc.stop(t + 0.1);
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer(0.03);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 900 + 700 * power;
      bp.Q.value = 1.8;
      const ng = ctx.createGain();
      ng.gain.value = 0.12 + 0.2 * power;
      noise.connect(bp).connect(ng).connect(master);
      noise.start(t);
    } catch {
      /* ignore */
    }
  }

  /** intensity 0..1: a swell of filtered noise that feels like a crowd. */
  function playCrowdCheer(intensity = 0.8) {
    if (!ensureContext()) return;
    try {
      const t = ctx.currentTime;
      for (const freq of [480, 980, 1850]) {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuffer(3.2);
        src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freq;
        bp.Q.value = 3;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.06 * intensity, t + 0.25);
        gain.gain.setValueAtTime(0.06 * intensity, t + 1.4);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 3.0);
        src.connect(bp).connect(gain).connect(master);
        src.start(t);
        src.stop(t + 3.1);
      }
    } catch {
      /* ignore */
    }
  }

  return { unlock, playWhistle, playKick, playCrowdCheer };
}
