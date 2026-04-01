export function createAudioManager() {
  let audioContext = null;
  let masterGain = null;

  function ensureReady() {
    if (!audioContext) {
      const SupportedAudioContext = window.AudioContext || window.webkitAudioContext;
      if (!SupportedAudioContext) {
        return;
      }
      audioContext = new SupportedAudioContext();
      masterGain = audioContext.createGain();
      masterGain.gain.value = 0.8;
      masterGain.connect(audioContext.destination);
    }
    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => {});
    }
  }

  function createVoice({
    frequency,
    startTime,
    duration,
    type = "sine",
    volume = 0.1,
    attack = 0.01,
    release = 0.08,
    frequencyEnd = null,
  }) {
    if (!audioContext || !masterGain) {
      return;
    }

    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startTime);
    if (typeof frequencyEnd === "number") {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(1, frequencyEnd),
        startTime + duration
      );
    }

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + release);

    oscillator.connect(gain);
    gain.connect(masterGain);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration + release + 0.02);
  }

  function playNoiseBurst({ startTime, duration = 0.12, volume = 0.045 }) {
    if (!audioContext || !masterGain) {
      return;
    }

    const bufferSize = Math.max(1, Math.floor(audioContext.sampleRate * duration));
    const buffer = audioContext.createBuffer(1, bufferSize, audioContext.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < bufferSize; index += 1) {
      const progress = index / bufferSize;
      channel[index] = (Math.random() * 2 - 1) * (1 - progress);
    }

    const source = audioContext.createBufferSource();
    const filter = audioContext.createBiquadFilter();
    const gain = audioContext.createGain();

    source.buffer = buffer;
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1300, startTime);
    filter.Q.value = 0.9;
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(volume, startTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    source.start(startTime);
    source.stop(startTime + duration + 0.02);
  }

  function playTone(frequency, seconds) {
    ensureReady();
    if (!audioContext) {
      return;
    }
    createVoice({
      frequency,
      startTime: audioContext.currentTime,
      duration: seconds,
      type: "sine",
      volume: 0.08,
    });
  }

  function playEffect(name, payload = {}) {
    ensureReady();
    if (!audioContext) {
      return;
    }

    const now = audioContext.currentTime;

    if (name === "start") {
      createVoice({ frequency: 330, startTime: now, duration: 0.08, type: "triangle", volume: 0.05 });
      createVoice({ frequency: 440, startTime: now + 0.06, duration: 0.1, type: "triangle", volume: 0.06 });
      createVoice({ frequency: 554, startTime: now + 0.12, duration: 0.14, type: "sine", volume: 0.07 });
      return;
    }

    if (name === "move") {
      createVoice({ frequency: 280, startTime: now, duration: 0.045, type: "square", volume: 0.028 });
      return;
    }

    if (name === "rotate") {
      createVoice({ frequency: 440, startTime: now, duration: 0.05, type: "triangle", volume: 0.045 });
      createVoice({ frequency: 660, startTime: now + 0.035, duration: 0.08, type: "sine", volume: 0.05 });
      return;
    }

    if (name === "fast-drop") {
      createVoice({
        frequency: 240,
        frequencyEnd: 120,
        startTime: now,
        duration: 0.12,
        type: "sawtooth",
        volume: 0.045,
      });
      return;
    }

    if (name === "level-up") {
      createVoice({ frequency: 392, startTime: now, duration: 0.08, type: "triangle", volume: 0.05 });
      createVoice({ frequency: 494, startTime: now + 0.07, duration: 0.08, type: "triangle", volume: 0.055 });
      createVoice({ frequency: 587, startTime: now + 0.14, duration: 0.12, type: "triangle", volume: 0.06 });
      return;
    }

    if (name === "line-clear") {
      const cleared = payload.cleared ?? 1;
      const volumeBoost = Math.min(0.12, 0.075 + cleared * 0.012);
      createVoice({ frequency: 392, startTime: now, duration: 0.1, type: "triangle", volume: volumeBoost });
      createVoice({ frequency: 523, startTime: now + 0.04, duration: 0.14, type: "triangle", volume: volumeBoost * 0.95 });
      createVoice({ frequency: 784, startTime: now + 0.08, duration: 0.2, type: "sine", volume: volumeBoost * 0.9 });
      createVoice({
        frequency: 156,
        frequencyEnd: 78,
        startTime: now,
        duration: 0.16,
        type: "sine",
        volume: 0.05,
      });
      playNoiseBurst({ startTime: now + 0.015, duration: 0.16, volume: 0.03 + cleared * 0.004 });
      return;
    }

    if (name === "session-end") {
      createVoice({
        frequency: 220,
        frequencyEnd: 140,
        startTime: now,
        duration: 0.22,
        type: "sine",
        volume: 0.05,
      });
    }
  }

  return {
    ensureReady,
    playTone,
    playEffect,
  };
}
