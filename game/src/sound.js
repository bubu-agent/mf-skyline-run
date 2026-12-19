// Sound only: every sound is synthesized with WebAudio, so the game loads no audio
// file and makes no network request. The engine is a low sawtooth whose pitch and
// loudness follow throttle and speed, wind is filtered noise that grows with speed,
// and events (ring chime, touchdown thud, crash, stall warning) are short blips.
export function createSound() {
  let context = null;
  let engineOsc = null;
  let engineGain = null;
  let windSource = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (context) return true;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return false;
      context = new AudioContext();
      engineOsc = context.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 55;
      engineGain = context.createGain();
      engineGain.gain.value = 0;
      const engineFilter = context.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(context.destination);
      engineOsc.start();
      // Wind: a looped noise buffer through a bandpass filter.
      const length = context.sampleRate * 2;
      const buffer = context.createBuffer(1, length, context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      windSource = context.createBufferSource();
      windSource.buffer = buffer;
      windSource.loop = true;
      windFilter = context.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 700;
      windFilter.Q.value = 0.6;
      windGain = context.createGain();
      windGain.gain.value = 0;
      windSource.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(context.destination);
      windSource.start();
      started = true;
      return true;
    } catch {
      return false;
    }
  }

  function blip(frequency, duration, type, volume, when) {
    if (!context || muted) return;
    const t = context.currentTime + (when ?? 0);
    const osc = context.createOscillator();
    osc.type = type ?? 'sine';
    osc.frequency.value = frequency;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(volume ?? 0.12, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(context.destination);
    osc.start(t);
    osc.stop(t + duration + 0.05);
  }

  function noiseBurst(duration, volume, frequency) {
    if (!context || muted) return;
    const length = Math.floor(context.sampleRate * duration);
    const buffer = context.createBuffer(1, length, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency ?? 800;
    const gain = context.createGain();
    gain.gain.value = volume ?? 0.2;
    source.connect(filter);
    filter.connect(gain);
    gain.connect(context.destination);
    source.start();
  }

  return {
    /** Call from a user gesture: browsers only let audio start after one. */
    unlock() {
      if (ensure() && context.state === 'suspended') context.resume().catch(() => {});
    },
    /** Continuous engine + wind, called every frame with the plane's state. */
    update(speed, throttle, onGround, running) {
      if (!started || muted) {
        if (engineGain) engineGain.gain.value = 0;
        if (windGain) windGain.gain.value = 0;
        return;
      }
      const target = running ? 0.02 + throttle * 0.05 : 0;
      engineGain.gain.setTargetAtTime(target, context.currentTime, 0.1);
      engineOsc.frequency.setTargetAtTime(48 + throttle * 55 + speed * 0.35, context.currentTime, 0.1);
      const windTarget = onGround ? 0 : Math.min(0.14, Math.max(0, (speed - 30) * 0.004));
      windGain.gain.setTargetAtTime(windTarget, context.currentTime, 0.15);
      windFilter.frequency.setTargetAtTime(500 + speed * 9, context.currentTime, 0.15);
    },
    ring() {
      blip(880, 0.16, 'sine', 0.14, 0);
      blip(1318, 0.28, 'sine', 0.12, 0.09);
    },
    touchdown() {
      noiseBurst(0.18, 0.25, 300);
      blip(90, 0.22, 'sine', 0.2, 0);
    },
    crash() {
      noiseBurst(0.7, 0.35, 500);
      blip(55, 0.5, 'sine', 0.25, 0);
    },
    stall() {
      blip(1150, 0.09, 'square', 0.05, 0);
      blip(1150, 0.09, 'square', 0.05, 0.14);
    },
    click() {
      blip(660, 0.06, 'sine', 0.08, 0);
    },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (windGain) windGain.gain.value = 0;
      return muted;
    },
    get isMuted() {
      return muted;
    },
  };
}
