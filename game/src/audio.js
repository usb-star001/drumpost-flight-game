// Audio: procedural WebAudio — engine hum pitched with RPM, wind rush with
// airspeed, ring chimes, decision alerts and the touchdown thump. No audio
// files ship with the game; everything is synthesised so the static bundle
// stays small and offline.

export function createAudio() {
  if (typeof window === 'undefined' || !window.AudioContext) {
    return { update() {}, chime() {}, alert() {}, thump() {}, setMuted() {} };
  }
  const ctx = new window.AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);

  const engineOsc = ctx.createOscillator();
  engineOsc.type = 'sawtooth';
  const engineFilter = ctx.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.frequency.value = 420;
  const engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  engineOsc.connect(engineFilter).connect(engineGain).connect(master);
  engineOsc.start();

  const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const wind = ctx.createBufferSource();
  wind.buffer = noiseBuffer;
  wind.loop = true;
  const windFilter = ctx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 800;
  const windGain = ctx.createGain();
  windGain.gain.value = 0;
  wind.connect(windFilter).connect(windGain).connect(master);
  wind.start();

  let muted = false;
  function tone(freq, dur, gain, type) {
    if (muted) return;
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(g).connect(master);
    osc.start();
    osc.stop(ctx.currentTime + dur);
  }

  return {
    update(state) {
      if (ctx.state === 'suspended') ctx.resume();
      const rpm = 8 + state.throttle * 16;
      engineOsc.frequency.value = 42 + rpm * 5.5;
      engineFilter.frequency.value = 260 + state.throttle * 700;
      engineGain.gain.value = muted ? 0 : 0.02 + state.throttle * 0.075;
      windGain.gain.value = muted ? 0 : Math.min(0.12, state.speedKnots / 1600);
      windFilter.frequency.value = 500 + state.speedKnots * 6;
    },
    chime(clean) {
      tone(clean ? 880 : 540, 0.22, 0.16, 'sine');
      if (clean) setTimeout(() => tone(1320, 0.18, 0.1, 'sine'), 70);
    },
    alert() { tone(220, 0.3, 0.14, 'square'); },
    thump() { tone(58, 0.35, 0.3, 'sine'); },
    setMuted(m) { muted = m; if (m) { engineGain.gain.value = 0; windGain.gain.value = 0; } },
  };
}
