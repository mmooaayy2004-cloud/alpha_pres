/* =====================================================================
   audio.js — optional, quiet cinematic ambience generated live with the
   Web Audio API (no audio files, so no licensing questions).
   Off by default; toggled with the music button or the M key.
   ===================================================================== */
(function () {
  "use strict";
  let ctx = null, master = null, on = false, nodes = [];
  const VOLUME = 0.055;                     // deliberately low for a defense room

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -24; comp.ratio.value = 3;
    const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900; lp.Q.value = 0.4;
    // slow filter breathing
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 380;
    lfo.connect(lfoGain); lfoGain.connect(lp.frequency); lfo.start();
    // simple feedback delay for space
    const delay = ctx.createDelay(2.0); delay.delayTime.value = 0.68;
    const fb = ctx.createGain(); fb.gain.value = 0.38;
    const wet = ctx.createGain(); wet.gain.value = 0.35;
    delay.connect(fb); fb.connect(delay); delay.connect(wet);
    lp.connect(comp); lp.connect(delay); wet.connect(comp); comp.connect(master); master.connect(ctx.destination);

    // A-minor add9 drone: A2, E3, C4, B4 — each voice two slightly detuned oscillators
    const notes = [110.0, 164.81, 261.63, 493.88];
    notes.forEach(function (f, i) {
      [-4, 4].forEach(function (det) {
        const o = ctx.createOscillator(); o.type = i === 0 ? "sine" : "triangle";
        o.frequency.value = f; o.detune.value = det;
        const g = ctx.createGain(); g.gain.value = [0.34, 0.20, 0.12, 0.05][i];
        // each voice swells independently
        const sw = ctx.createOscillator(); sw.frequency.value = 0.03 + i * 0.017;
        const swg = ctx.createGain(); swg.gain.value = g.gain.value * 0.5;
        sw.connect(swg); swg.connect(g.gain); sw.start();
        o.connect(g); g.connect(lp); o.start();
        nodes.push(o, sw);
      });
    });
  }

  const AUDIO = {
    get on() { return on; },
    toggle: function () {
      if (!ctx) build();
      if (ctx.state === "suspended") ctx.resume();
      on = !on;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(on ? VOLUME : 0, now + (on ? 3.0 : 1.2));
      return on;
    },
    // soft "whoosh" on scene change, only while music is on
    whoosh: function () {
      if (!ctx || !on) return;
      const len = ctx.sampleRate * 1.2, b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      const s = ctx.createBufferSource(); s.buffer = b;
      const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(300, ctx.currentTime); bp.frequency.exponentialRampToValueAtTime(2200, ctx.currentTime + 0.9);
      const g = ctx.createGain(); g.gain.value = 0.05;
      s.connect(bp); bp.connect(g); g.connect(master); s.start();
    }
  };
  window.AUDIO = AUDIO;
})();
