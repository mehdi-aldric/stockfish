/**
 * Sons synthétisés (Web Audio) : aucun fichier, donc aucune question de licence.
 * Un « toc » de bois pour le coup, plus sec et fort pour la prise, deux tocs
 * pour le roque, une note pour l'échec, un petit accord pour la fin de partie.
 */
export type SoundKind = 'move' | 'capture' | 'check' | 'castle' | 'end';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** iOS n'autorise le son qu'après un geste : on « déverrouille » au premier toucher. */
export function unlockAudioOnGesture(): void {
  const unlock = () => {
    const a = audio();
    if (a) {
      const b = a.createBuffer(1, 1, 22050);
      const s = a.createBufferSource();
      s.buffer = b;
      s.connect(a.destination);
      s.start(0);
    }
    window.removeEventListener('pointerdown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
}

function knock(a: AudioContext, at: number, freq: number, gain: number, len = 0.07): void {
  // Bruit filtré (attaque) + sinus amorti (corps du bois).
  const n = Math.floor(a.sampleRate * len);
  const buf = a.createBuffer(1, n, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4);
  const noise = a.createBufferSource();
  noise.buffer = buf;
  const bp = a.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = freq * 2.2;
  bp.Q.value = 1.4;
  const g1 = a.createGain();
  g1.gain.value = gain;
  noise.connect(bp).connect(g1).connect(a.destination);
  noise.start(at);

  const osc = a.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.7, at + len);
  const g2 = a.createGain();
  g2.gain.setValueAtTime(gain * 0.6, at);
  g2.gain.exponentialRampToValueAtTime(0.0001, at + len * 1.6);
  osc.connect(g2).connect(a.destination);
  osc.start(at);
  osc.stop(at + len * 1.7);
}

function tone(a: AudioContext, at: number, freq: number, gain: number, len: number): void {
  const osc = a.createOscillator();
  osc.type = 'triangle';
  osc.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  osc.connect(g).connect(a.destination);
  osc.start(at);
  osc.stop(at + len + 0.02);
}

export function playSound(kind: SoundKind): void {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + 0.005;
  switch (kind) {
    case 'move':
      knock(a, t, 260, 0.5);
      break;
    case 'capture':
      knock(a, t, 200, 0.9, 0.09);
      knock(a, t + 0.035, 320, 0.35, 0.05);
      break;
    case 'castle':
      knock(a, t, 260, 0.5);
      knock(a, t + 0.11, 240, 0.45);
      break;
    case 'check':
      knock(a, t, 260, 0.5);
      tone(a, t + 0.02, 880, 0.12, 0.18);
      break;
    case 'end':
      knock(a, t, 240, 0.5);
      tone(a, t + 0.05, 523.25, 0.1, 0.5);
      tone(a, t + 0.12, 659.25, 0.09, 0.5);
      tone(a, t + 0.19, 783.99, 0.09, 0.6);
      break;
  }
}

/** Son à jouer pour un coup SAN donné. */
export function soundForSan(san: string, gameOver: boolean): SoundKind {
  if (gameOver) return 'end';
  if (san.includes('+') || san.includes('#')) return 'check';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return 'move';
}
