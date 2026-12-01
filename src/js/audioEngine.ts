export type NoteEvent = {
  id: string;
  midis: number[];
  duration: 'whole' | 'half' | 'quarter' | 'eighth' | 'sixteenth';
  dotted?: boolean;
  isRest?: boolean;
  confidence: number;
  timestamp: number;
  beatPosition?: number;
};

export type QuantizationLevel = 'none' | 'light' | 'medium' | 'strict';
export type TimeSignature = '2/4' | '3/4' | '4/4' | '5/4' | '6/8';

export interface ScoreDocument {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  bpm: number;
  timeSignature: TimeSignature;
  events: NoteEvent[];
}

export interface DetectedPitchResult {
  midis: number[];
  primaryMidi: number | null;
  frequency: number;
  confidence: number;
  rms: number;
}

const NOTE_NAMES_INTL = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_NAMES_FR = ['Do', 'Do#', 'Ré', 'Ré#', 'Mi', 'Fa', 'Fa#', 'Sol', 'Sol#', 'La', 'La#', 'Si'];

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidi(freq: number): number {
  return Math.round(69 + 12 * Math.log2(freq / 440));
}

export function formatMidiNote(midi: number): { intl: string; fr: string; octave: number; isSharp: boolean } {
  const clamped = Math.max(21, Math.min(108, Math.round(midi)));
  const pc = clamped % 12;
  const octave = Math.floor(clamped / 12) - 1;
  return {
    intl: `${NOTE_NAMES_INTL[pc]}${octave}`,
    fr: `${NOTE_NAMES_FR[pc]}${octave}`,
    octave,
    isSharp: NOTE_NAMES_INTL[pc].includes('#'),
  };
}

/**
 * Détecteur de hauteur fondamental YIN optimisé pour les 88 touches du piano (A0 = 27.5 Hz à C8 = 4186 Hz)
 */
export function detectYinPitch(
  buffer: Float32Array,
  sampleRate: number,
  sensitivityThreshold = 0.015
): { frequency: number; confidence: number; rms: number } {
  let rms = 0;
  for (let i = 0; i < buffer.length; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / buffer.length);

  if (rms < sensitivityThreshold) {
    return { frequency: 0, confidence: 0, rms };
  }

  const minFreq = 26.5; // Légèrement sous A0 (27.5 Hz)
  const maxFreq = 4250; // Légèrement au-dessus de C8 (4186 Hz)
  const minTau = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxTau = Math.min(Math.floor(buffer.length / 2), Math.floor(sampleRate / minFreq));

  if (maxTau <= minTau) {
    return { frequency: 0, confidence: 0, rms };
  }

  const diff = new Float32Array(maxTau + 1);
  for (let tau = minTau; tau <= maxTau; tau++) {
    let sum = 0;
    const len = buffer.length - maxTau;
    for (let i = 0; i < len; i++) {
      const delta = buffer[i] - buffer[i + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }

  const cmndf = new Float32Array(maxTau + 1);
  cmndf[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxTau; tau++) {
    runningSum += diff[tau];
    cmndf[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  const yinThreshold = 0.16;
  let bestTau = -1;
  for (let tau = minTau; tau <= maxTau; tau++) {
    if (cmndf[tau] < yinThreshold) {
      while (tau + 1 <= maxTau && cmndf[tau + 1] < cmndf[tau]) {
        tau++;
      }
      bestTau = tau;
      break;
    }
  }

  if (bestTau === -1) {
    let minVal = 1;
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (cmndf[tau] < minVal) {
        minVal = cmndf[tau];
        bestTau = tau;
      }
    }
    if (minVal > 0.35 || bestTau === -1) {
      return { frequency: 0, confidence: 0, rms };
    }
  }

  // Interpolation parabolique
  let refinedTau = bestTau;
  if (bestTau > minTau && bestTau < maxTau) {
    const s0 = cmndf[bestTau - 1];
    const s1 = cmndf[bestTau];
    const s2 = cmndf[bestTau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-6) {
      refinedTau = bestTau + (s2 - s0) / denom;
    }
  }

  // Vérification sous-harmonique pour les graves du piano (éviter l'erreur d'octave supérieure)
  const doubleTau = Math.round(refinedTau * 2);
  if (doubleTau <= maxTau && cmndf[doubleTau] < cmndf[bestTau] * 1.15 && cmndf[doubleTau] < 0.25) {
    refinedTau = doubleTau;
  }

  const frequency = sampleRate / refinedTau;
  const confidence = Math.max(0, Math.min(1, 1 - cmndf[bestTau]));
  return { frequency, confidence, rms };
}

/**
 * Détecteur polyphonique multi-pitch 88 touches (Goertzel banc de filtres + tamis harmonique)
 */
export class PianoPolyphonicDetector {
  private noteFrames = new Map<number, number>();
  private releaseFrames = new Map<number, number>();
  private activeSet = new Set<number>();

  reset(): void {
    this.noteFrames.clear();
    this.releaseFrames.clear();
    this.activeSet.clear();
  }

  analyze(
    buffer: Float32Array,
    sampleRate: number,
    rms: number,
    sensitivityThreshold: number,
    primaryMidi: number | null
  ): number[] {
    if (rms < sensitivityThreshold) {
      for (const midi of Array.from(this.activeSet)) {
        const rel = (this.releaseFrames.get(midi) || 0) + 1;
        if (rel >= 3) {
          this.activeSet.delete(midi);
          this.noteFrames.delete(midi);
          this.releaseFrames.delete(midi);
        } else {
          this.releaseFrames.set(midi, rel);
        }
      }
      return Array.from(this.activeSet).sort((a, b) => a - b);
    }

    const energies = new Float32Array(109);
    const N = buffer.length;
    let maxEnergy = 0;

    for (let midi = 21; midi <= 108; midi++) {
      const freq = midiToFrequency(midi);
      if (freq > sampleRate * 0.45) continue;
      const omega = (2 * Math.PI * freq) / sampleRate;
      const coeff = 2 * Math.cos(omega);
      let q0 = 0;
      let q1 = 0;
      let q2 = 0;
      for (let i = 0; i < N; i++) {
        q0 = coeff * q1 - q2 + buffer[i];
        q2 = q1;
        q1 = q0;
      }
      const magSq = (q1 * q1 + q2 * q2 - q1 * q2 * coeff) / (N * N);
      energies[midi] = magSq;
      if (magSq > maxEnergy) maxEnergy = magSq;
    }

    const candidates: { midi: number; score: number }[] = [];
    const relativeFloor = Math.max(maxEnergy * 0.14, sensitivityThreshold * sensitivityThreshold * 0.08);

    for (let midi = 21; midi <= 108; midi++) {
      const e = energies[midi];
      if (e < relativeFloor) continue;

      // Élimination des harmoniques d'une fondamentale plus grave active
      let isHarmonic = false;
      const harmonicOffsets = [12, 19, 24, 28, 31];
      for (const offset of harmonicOffsets) {
        const fund = midi - offset;
        if (fund >= 21 && energies[fund] > e * 0.55) {
          isHarmonic = true;
          break;
        }
      }
      if (!isHarmonic) {
        candidates.push({ midi, score: e });
      }
    }

    if (primaryMidi && primaryMidi >= 21 && primaryMidi <= 108) {
      if (!candidates.some((c) => Math.abs(c.midi - primaryMidi) <= 1)) {
        candidates.push({ midi: primaryMidi, score: maxEnergy });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    const frameDetected = new Set(candidates.slice(0, 6).map((c) => c.midi));

    for (let midi = 21; midi <= 108; midi++) {
      if (frameDetected.has(midi)) {
        const count = (this.noteFrames.get(midi) || 0) + 1;
        this.noteFrames.set(midi, count);
        this.releaseFrames.set(midi, 0);
        if (count >= 2) {
          this.activeSet.add(midi);
        }
      } else if (this.activeSet.has(midi)) {
        const rel = (this.releaseFrames.get(midi) || 0) + 1;
        this.releaseFrames.set(midi, rel);
        if (rel >= 4) {
          this.activeSet.delete(midi);
          this.noteFrames.delete(midi);
          this.releaseFrames.delete(midi);
        }
      } else {
        this.noteFrames.set(midi, 0);
      }
    }

    return Array.from(this.activeSet).sort((a, b) => a - b);
  }
}

/**
 * Analyseur rythmique synchronisé au métronome (actif uniquement quand métronome + bouton rythme sont actifs)
 */
export class RhythmAIAnalyzer {
  classifyDuration(
    durationMs: number,
    bpm: number,
    quantization: QuantizationLevel
  ): { duration: NoteEvent['duration']; dotted: boolean; beats: number } {
    const quarterMs = 60000 / Math.max(30, Math.min(300, bpm));
    let ratio = durationMs / quarterMs;

    if (quantization !== 'none') {
      const grid = quantization === 'strict' ? 0.25 : quantization === 'medium' ? 0.5 : 0.25;
      const strength = quantization === 'strict' ? 1.0 : quantization === 'medium' ? 0.7 : 0.35;
      const snapped = Math.max(0.25, Math.round(ratio / grid) * grid);
      ratio = ratio + (snapped - ratio) * strength;
    }

    if (ratio >= 3.3) return { duration: 'whole', dotted: false, beats: 4 };
    if (ratio >= 2.6) return { duration: 'half', dotted: true, beats: 3 };
    if (ratio >= 1.65) return { duration: 'half', dotted: false, beats: 2 };
    if (ratio >= 1.3) return { duration: 'quarter', dotted: true, beats: 1.5 };
    if (ratio >= 0.72) return { duration: 'quarter', dotted: false, beats: 1 };
    if (ratio >= 0.38) return { duration: 'eighth', dotted: false, beats: 0.5 };
    return { duration: 'sixteenth', dotted: false, beats: 0.25 };
  }

  detectRest(
    gapMs: number,
    bpm: number
  ): { duration: NoteEvent['duration']; dotted: boolean; beats: number } | null {
    const quarterMs = 60000 / Math.max(30, Math.min(300, bpm));
    const ratio = gapMs / quarterMs;
    if (ratio < 0.45) return null;
    if (ratio >= 3.5) return { duration: 'whole', dotted: false, beats: 4 };
    if (ratio >= 1.75) return { duration: 'half', dotted: false, beats: 2 };
    if (ratio >= 0.85) return { duration: 'quarter', dotted: false, beats: 1 };
    return { duration: 'eighth', dotted: false, beats: 0.5 };
  }
}
