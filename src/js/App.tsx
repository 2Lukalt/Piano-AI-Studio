import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Mic,
  Square,
  Pause,
  Play,
  Music,
  Sliders,
  Home,
  Activity,
  Trash2,
  RotateCcw,
  Save,
  FolderOpen,
  Plus,
  Minus,
  Sun,
  Moon,
  Volume2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  FilePlus2,
} from 'lucide-react';
import {
  detectYinPitch,
  formatMidiNote,
  frequencyToMidi,
  NoteEvent,
  PianoPolyphonicDetector,
  QuantizationLevel,
  RhythmAIAnalyzer,
  ScoreDocument,
  TimeSignature,
} from './audioEngine';
import { deleteScoreLocal, listScoresLocal, saveScoreLocal } from './storage';
import { GrandStaffSVG } from './GrandStaffSVG';

type SectionId = 'home' | 'recognition' | 'score' | 'metronome' | 'settings';

class StudioErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Erreur inattendue' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-6 text-center text-slate-100">
          <AlertCircle className="mb-3 h-10 w-10 text-rose-400" />
          <h1 className="text-xl font-semibold">Piano AI Studio — Récupération</h1>
          <p className="mt-2 max-w-md text-sm text-slate-400">{this.state.message}</p>
          <button
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-4 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-medium text-slate-950"
          >
            Recharger l&apos;interface
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<SectionId>('recognition');
  const [darkMode, setDarkMode] = useState<boolean>(true);

  // État d'écoute audio & détection 88 touches (monophonique + polyphonique)
  const [listeningState, setListeningState] = useState<'stopped' | 'listening' | 'paused'>('stopped');
  const [micError, setMicError] = useState<string | null>(null);
  const [sensitivity, setSensitivity] = useState<number>(0.015);
  const [polyphonicMode, setPolyphonicMode] = useState<boolean>(true);

  const [liveMidi, setLiveMidi] = useState<number | null>(null);
  const [livePolyMidis, setLivePolyMidis] = useState<number[]>([]);
  const [liveFrequency, setLiveFrequency] = useState<number>(0);
  const [liveConfidence, setLiveConfidence] = useState<number>(0);
  const [uncertainSignal, setUncertainSignal] = useState<boolean>(false);

  // Partition & transcription
  const [scoreTitle, setScoreTitle] = useState<string>('Nouvelle partition');
  const [scoreId, setScoreId] = useState<string>(() => `score_${Date.now()}`);
  const [events, setEvents] = useState<NoteEvent[]>([]);
  const [transcriptionPaused, setTranscriptionPaused] = useState<boolean>(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [savedScores, setSavedScores] = useState<ScoreDocument[]>([]);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // Métronome indépendant Web Audio API
  const [bpm, setBpm] = useState<number>(96);
  const [timeSignature, setTimeSignature] = useState<TimeSignature>('4/4');
  const [metronomeRunning, setMetronomeRunning] = useState<boolean>(false);
  const [currentBeat, setCurrentBeat] = useState<number>(0);
  const tapTimesRef = useRef<number[]>([]);

  // IA Rythmique (conditionnée obligatoirement par rhythmEnabled && metronomeRunning)
  const [rhythmEnabled, setRhythmEnabled] = useState<boolean>(false);
  const [quantization, setQuantization] = useState<QuantizationLevel>('medium');
  const [lastDetectedDuration, setLastDetectedDuration] = useState<string>('Noire');
  const [lastDetectedNoteLabel, setLastDetectedNoteLabel] = useState<string>('—');

  const isRhythmActive = rhythmEnabled && metronomeRunning;
  const rhythmStatusLabel = !rhythmEnabled
    ? 'Désactivée'
    : !metronomeRunning
    ? 'En attente du métronome'
    : 'Active';

  // Références Audio & DSP
  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const polyDetectorRef = useRef<PianoPolyphonicDetector>(new PianoPolyphonicDetector());
  const rhythmAnalyzerRef = useRef<RhythmAIAnalyzer>(new RhythmAIAnalyzer());

  // Suivi d'événements pour éviter les doublons et mesurer les durées réelles
  const stableCandidateRef = useRef<{ key: string; frames: number }>({ key: '', frames: 0 });
  const activeNoteOnRef = useRef<{ midis: number[]; startTime: number; confidence: number } | null>(null);
  const lastNoteOffTimeRef = useRef<number | null>(null);

  // Références synchronisées pour la boucle DSP
  const stateRef = useRef({
    listeningState,
    sensitivity,
    polyphonicMode,
    transcriptionPaused,
    isRhythmActive,
    bpm,
    quantization,
  });
  useEffect(() => {
    stateRef.current = {
      listeningState,
      sensitivity,
      polyphonicMode,
      transcriptionPaused,
      isRhythmActive,
      bpm,
      quantization,
    };
  }, [listeningState, sensitivity, polyphonicMode, transcriptionPaused, isRhythmActive, bpm, quantization]);

  const refreshSavedScores = useCallback(async () => {
    const list = await listScoresLocal();
    setSavedScores(list);
  }, []);

  useEffect(() => {
    if (activeTab === 'home') {
      refreshSavedScores();
    }
  }, [activeTab, refreshSavedScores]);

  const beatsCount = timeSignature === '2/4' ? 2 : timeSignature === '3/4' ? 3 : timeSignature === '5/4' ? 5 : timeSignature === '6/8' ? 6 : 4;

  // Métronome Web Audio API
  useEffect(() => {
    if (!metronomeRunning) {
      setCurrentBeat(0);
      return;
    }

    const AudioContextCtor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioContextCtor();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    let beatIndex = 0;
    const playClick = (accent: boolean) => {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(accent ? 1120 : 760, now);
      gain.gain.setValueAtTime(accent ? 0.28 : 0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);
    };

    const tick = () => {
      const isAccent = beatIndex === 0;
      playClick(isAccent);
      setCurrentBeat(beatIndex + 1);
      beatIndex = (beatIndex + 1) % beatsCount;
    };

    tick();
    const intervalMs = timeSignature === '6/8' ? (60000 / bpm) / 2 : 60000 / bpm;
    const timer = window.setInterval(tick, intervalMs);
    return () => window.clearInterval(timer);
  }, [metronomeRunning, bpm, beatsCount, timeSignature]);

  const formatDurationFr = (d: NoteEvent['duration'], dotted?: boolean): string => {
    const base =
      d === 'whole'
        ? 'Ronde'
        : d === 'half'
        ? 'Blanche'
        : d === 'quarter'
        ? 'Noire'
        : d === 'eighth'
        ? 'Croche'
        : 'Double croche';
    return dotted ? `${base} pointée` : base;
  };

  const commitNoteEvent = useCallback((midis: number[], durationMs: number, confidence: number) => {
    if (stateRef.current.transcriptionPaused || midis.length === 0) return;

    const now = performance.now();
    let duration: NoteEvent['duration'] = 'quarter';
    let dotted = false;

    if (stateRef.current.isRhythmActive) {
      if (lastNoteOffTimeRef.current !== null) {
        const gapMs = now - durationMs - lastNoteOffTimeRef.current;
        const rest = rhythmAnalyzerRef.current.detectRest(gapMs, stateRef.current.bpm);
        if (rest) {
          const restEvent: NoteEvent = {
            id: `rest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            midis: [],
            duration: rest.duration,
            dotted: rest.dotted,
            isRest: true,
            confidence: 0.9,
            timestamp: Date.now(),
          };
          setEvents((prev) => [...prev, restEvent]);
        }
      }
      const classified = rhythmAnalyzerRef.current.classifyDuration(
        durationMs,
        stateRef.current.bpm,
        stateRef.current.quantization
      );
      duration = classified.duration;
      dotted = classified.dotted;
    }

    lastNoteOffTimeRef.current = now;

    const newEvent: NoteEvent = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      midis: [...midis].sort((a, b) => a - b),
      duration,
      dotted,
      confidence,
      timestamp: Date.now(),
    };

    setEvents((prev) => [...prev, newEvent]);
    setLastDetectedDuration(formatDurationFr(duration, dotted));
    setLastDetectedNoteLabel(newEvent.midis.map((m) => formatMidiNote(m).fr).join(' + '));
  }, []);

  const stopAudioLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    analyserRef.current = null;
    polyDetectorRef.current.reset();
    stableCandidateRef.current = { key: '', frames: 0 };
    activeNoteOnRef.current = null;
    setListeningState('stopped');
    setLiveMidi(null);
    setLivePolyMidis([]);
    setLiveFrequency(0);
    setLiveConfidence(0);
    setUncertainSignal(false);
  }, []);

  const startListening = async () => {
    setMicError(null);
    if (listeningState === 'paused' && analyserRef.current) {
      setListeningState('listening');
      return;
    }

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microphone non disponible (HTTPS ou navigateur compatible requis).');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      streamRef.current = stream;

      const AudioContextCtor =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContextCtor();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0;
      source.connect(analyser);
      analyserRef.current = analyser;

      polyDetectorRef.current.reset();
      stableCandidateRef.current = { key: '', frames: 0 };
      activeNoteOnRef.current = null;
      lastNoteOffTimeRef.current = null;
      setListeningState('listening');

      const buffer = new Float32Array(analyser.fftSize);

      const processFrame = () => {
        if (!analyserRef.current) return;

        if (stateRef.current.listeningState === 'listening') {
          analyserRef.current.getFloatTimeDomainData(buffer);
          const { frequency, confidence, rms } = detectYinPitch(
            buffer,
            ctx.sampleRate,
            stateRef.current.sensitivity
          );

          const primaryMidi =
            frequency >= 26.5 && frequency <= 4250 && confidence >= 0.72
              ? Math.max(21, Math.min(108, frequencyToMidi(frequency)))
              : null;

          const polyMidis = stateRef.current.polyphonicMode
            ? polyDetectorRef.current.analyze(
                buffer,
                ctx.sampleRate,
                rms,
                stateRef.current.sensitivity,
                primaryMidi
              )
            : primaryMidi !== null
            ? [primaryMidi]
            : [];

          if (rms >= stateRef.current.sensitivity && polyMidis.length === 0 && primaryMidi === null) {
            setUncertainSignal(true);
          } else {
            setUncertainSignal(false);
          }

          setLiveMidi(primaryMidi ?? (polyMidis[0] ?? null));
          setLivePolyMidis(polyMidis);
          setLiveFrequency(frequency > 0 ? Math.round(frequency * 10) / 10 : 0);
          setLiveConfidence(Math.round(confidence * 100));

          const candidateKey = polyMidis.join(',');
          if (polyMidis.length > 0) {
            if (stableCandidateRef.current.key === candidateKey) {
              stableCandidateRef.current.frames += 1;
            } else {
              stableCandidateRef.current = { key: candidateKey, frames: 1 };
            }

            if (stableCandidateRef.current.frames === 3) {
              if (activeNoteOnRef.current) {
                const dur = performance.now() - activeNoteOnRef.current.startTime;
                commitNoteEvent(activeNoteOnRef.current.midis, dur, activeNoteOnRef.current.confidence);
              }
              activeNoteOnRef.current = {
                midis: polyMidis,
                startTime: performance.now(),
                confidence: Math.max(0.75, confidence),
              };
            }
          } else {
            stableCandidateRef.current = { key: '', frames: 0 };
            if (activeNoteOnRef.current) {
              const dur = performance.now() - activeNoteOnRef.current.startTime;
              if (dur >= 65) {
                commitNoteEvent(activeNoteOnRef.current.midis, dur, activeNoteOnRef.current.confidence);
              }
              activeNoteOnRef.current = null;
            }
          }
        }

        rafRef.current = requestAnimationFrame(processFrame);
      };

      rafRef.current = requestAnimationFrame(processFrame);
    } catch (err) {
      setMicError(
        err instanceof Error
          ? err.message
          : "Impossible d'accéder au microphone. Vérifiez les permissions Safari."
      );
      setListeningState('stopped');
    }
  };

  useEffect(() => {
    return () => stopAudioLoop();
  }, [stopAudioLoop]);

  const handleTapTempo = () => {
    const now = performance.now();
    const taps = tapTimesRef.current.filter((t) => now - t < 2500);
    taps.push(now);
    tapTimesRef.current = taps;
    if (taps.length >= 2) {
      const intervals = [];
      for (let i = 1; i < taps.length; i++) {
        intervals.push(taps[i] - taps[i - 1]);
      }
      const avgMs = intervals.reduce((a, b) => a + b, 0) / intervals.length;
      const computed = Math.round(60000 / avgMs);
      setBpm(Math.max(30, Math.min(300, computed)));
    }
  };

  const handleSaveScore = async () => {
    const doc: ScoreDocument = {
      id: scoreId,
      title: scoreTitle.trim() || 'Partition sans titre',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      bpm,
      timeSignature,
      events,
    };
    await saveScoreLocal(doc);
    await refreshSavedScores();
    setSaveFeedback('Partition enregistrée localement.');
    setTimeout(() => setSaveFeedback(null), 2500);
  };

  const handleNewScore = () => {
    setScoreId(`score_${Date.now()}`);
    setScoreTitle('Nouvelle partition');
    setEvents([]);
    setSelectedEventId(null);
  };

  const handleLoadScore = (doc: ScoreDocument) => {
    setScoreId(doc.id);
    setScoreTitle(doc.title);
    setBpm(doc.bpm);
    setTimeSignature(doc.timeSignature);
    setEvents(doc.events);
    setSelectedEventId(null);
    setActiveTab('score');
  };

  const adjustSelectedPitch = (deltaSemitones: number) => {
    if (!selectedEventId) return;
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== selectedEventId || ev.isRest) return ev;
        const updatedMidis = ev.midis.map((m) => Math.max(21, Math.min(108, m + deltaSemitones)));
        return { ...ev, midis: updatedMidis };
      })
    );
  };

  const primaryNoteDisplay = liveMidi !== null ? formatMidiNote(liveMidi) : null;

  const themeShell = darkMode
    ? 'bg-slate-950 text-slate-100'
    : 'bg-slate-100 text-slate-900';
  const cardShell = darkMode
    ? 'border-slate-800 bg-slate-900/90'
    : 'border-slate-300 bg-white';

  return (
    <StudioErrorBoundary>
      <div className={`flex min-h-screen flex-col ${themeShell}`}>
        {/* En-tête studio */}
        <header
          className={`flex items-center justify-between border-b px-4 py-3 ${
            darkMode ? 'border-slate-800 bg-slate-900/95' : 'border-slate-300 bg-white'
          }`}
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/20 text-sky-400">
              <Music className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight sm:text-lg">Piano AI Studio</h1>
              <p className="text-xs text-slate-400">88 touches • Polyphonie &amp; IA Rythmique</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Bouton indépendant Reconnaissance du rythme */}
            <button
              onClick={() => setRhythmEnabled((v) => !v)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition sm:text-sm ${
                rhythmEnabled
                  ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                  : darkMode
                  ? 'border-slate-700 bg-slate-800 text-slate-300'
                  : 'border-slate-300 bg-slate-200 text-slate-700'
              }`}
            >
              <Sparkles className="h-4 w-4" />
              <span>Reconnaissance du rythme</span>
            </button>

            <button
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Basculer thème clair ou sombre"
              className={`rounded-xl border p-2.5 ${
                darkMode ? 'border-slate-700 bg-slate-800 text-slate-200' : 'border-slate-300 bg-slate-200 text-slate-800'
              }`}
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Bandeau d'état de la reconnaissance rythmique */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2 text-xs ${
            darkMode ? 'border-slate-800/80 bg-slate-900/60 text-slate-300' : 'border-slate-200 bg-slate-50 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2">
            <span
              className={`inline-block h-2.5 w-2.5 rounded-full ${
                isRhythmActive
                  ? 'bg-emerald-400 animate-pulse'
                  : rhythmEnabled
                  ? 'bg-amber-400'
                  : 'bg-slate-500'
              }`}
            />
            <span className="font-medium">IA Rythme : {rhythmStatusLabel}</span>
          </div>

          {isRhythmActive && (
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span>BPM : <strong>{bpm}</strong></span>
              <span>Temps : <strong>{currentBeat || 1}/{beatsCount}</strong></span>
              <span>Dernière durée : <strong>{lastDetectedDuration}</strong></span>
              <span>Dernière note : <strong>{lastDetectedNoteLabel}</strong></span>
            </div>
          )}
        </div>

        {/* Contenu principal */}
        <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 p-4 pb-24">
          {activeTab === 'home' && (
            <section className="space-y-4">
              <div className={`rounded-2xl border p-5 ${cardShell}`}>
                <h2 className="text-lg font-semibold">Bienvenue dans Piano AI Studio</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Reconnaissance polyphonique des 88 touches (La0 à Do8), transcription sur double portée Clé de Sol &amp; Clé de Fa, métronome Web Audio et analyse rythmique synchronisée.
                </p>
                <div className="mt-4 flex flex-wrap gap-3">
                  <button
                    onClick={() => setActiveTab('recognition')}
                    className="rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950"
                  >
                    Ouvrir la reconnaissance
                  </button>
                  <button
                    onClick={() => setActiveTab('score')}
                    className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm font-semibold"
                  >
                    Voir la partition ({events.length})
                  </button>
                </div>
              </div>

              <div className={`rounded-2xl border p-5 ${cardShell}`}>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-base font-semibold">Partitions enregistrées localement</h3>
                  <button
                    onClick={refreshSavedScores}
                    className="text-xs font-medium text-sky-400 hover:underline"
                  >
                    Actualiser
                  </button>
                </div>
                {savedScores.length === 0 ? (
                  <p className="text-sm text-slate-400">Aucune partition sauvegardée pour le moment.</p>
                ) : (
                  <div className="space-y-2">
                    {savedScores.map((sc) => (
                      <div
                        key={sc.id}
                        className="flex items-center justify-between rounded-xl border border-slate-700/60 p-3"
                      >
                        <div>
                          <div className="font-medium">{sc.title}</div>
                          <div className="text-xs text-slate-400">
                            {sc.events.length} événement(s) • {sc.bpm} BPM • {sc.timeSignature}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleLoadScore(sc)}
                            className="flex items-center gap-1 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-300"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            Ouvrir
                          </button>
                          <button
                            onClick={async () => {
                              await deleteScoreLocal(sc.id);
                              refreshSavedScores();
                            }}
                            className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/10"
                            aria-label="Supprimer la partition"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          )}

          {activeTab === 'recognition' && (
            <section className="space-y-4">
              {micError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-500/50 bg-rose-500/10 p-3 text-sm text-rose-300">
                  <AlertCircle className="h-5 w-5 shrink-0" />
                  <span>{micError}</span>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                {/* Carte affichage temps réel */}
                <div className={`rounded-2xl border p-5 ${cardShell}`}>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Détection temps réel
                    </span>
                    <button
                      onClick={() => setPolyphonicMode((p) => !p)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        polyphonicMode
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {polyphonicMode ? 'Mode Polyphonique (Accords)' : 'Mode Monophonique'}
                    </button>
                  </div>

                  <div className="my-5 flex flex-col items-center justify-center text-center">
                    {primaryNoteDisplay ? (
                      <>
                        <div className="text-5xl font-extrabold tracking-tight text-sky-400">
                          {primaryNoteDisplay.intl}{' '}
                          <span className="text-2xl font-semibold text-slate-300">
                            ({primaryNoteDisplay.fr})
                          </span>
                        </div>
                        <div className="mt-2 text-sm text-slate-400">
                          Fréquence fondamentale : <strong>{liveFrequency} Hz</strong>
                        </div>
                      </>
                    ) : (
                      <div className="py-4 text-lg font-medium text-slate-500">
                        {uncertainSignal
                          ? 'Signal incertain — note ignorée'
                          : listeningState === 'listening'
                          ? 'En attente d’une note ou d’un accord...'
                          : 'Écoute arrêtée'}
                      </div>
                    )}

                    {/* Notes simultanées détectées */}
                    {polyphonicMode && livePolyMidis.length > 0 && (
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        {livePolyMidis.map((m) => {
                          const f = formatMidiNote(m);
                          return (
                            <span
                              key={m}
                              className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-sm font-semibold text-sky-300"
                            >
                              {f.intl} / {f.fr}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Indicateur de confiance */}
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-400">
                      <span>Confiance de détection</span>
                      <span>{liveConfidence}%</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-sky-400 transition-all duration-150"
                        style={{ width: `${liveConfidence}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Contrôles microphone & sensibilité */}
                <div className={`flex flex-col justify-between rounded-2xl border p-5 ${cardShell}`}>
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Contrôle Microphone
                    </span>
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      <button
                        onClick={startListening}
                        disabled={listeningState === 'listening'}
                        className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-3 text-sm font-bold text-slate-950 disabled:opacity-40"
                      >
                        <Mic className="h-4 w-4" />
                        Démarrer
                      </button>
                      <button
                        onClick={() => setListeningState('paused')}
                        disabled={listeningState !== 'listening'}
                        className="flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-3 text-sm font-bold text-slate-950 disabled:opacity-40"
                      >
                        <Pause className="h-4 w-4" />
                        Pause
                      </button>
                      <button
                        onClick={stopAudioLoop}
                        disabled={listeningState === 'stopped'}
                        className="flex items-center justify-center gap-2 rounded-xl bg-rose-500 px-3 py-3 text-sm font-bold text-white disabled:opacity-40"
                      >
                        <Square className="h-4 w-4" />
                        Arrêter
                      </button>
                    </div>
                  </div>

                  <div className="mt-6">
                    <div className="mb-1 flex justify-between text-xs text-slate-400">
                      <span>Sensibilité microphone (seuil bruit)</span>
                      <span>{Math.round((1 - sensitivity / 0.08) * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.004}
                      max={0.06}
                      step={0.002}
                      value={sensitivity}
                      onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                      className="w-full accent-sky-400"
                    />
                  </div>
                </div>
              </div>

              {/* Aperçu direct de la partition sous la reconnaissance */}
              <div className={`rounded-2xl border p-4 ${cardShell}`}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold">Partition en direct</span>
                  <span className="text-xs text-slate-400">{events.length} événement(s)</span>
                </div>
                <GrandStaffSVG
                  events={events}
                  selectedEventId={selectedEventId}
                  onSelectEvent={setSelectedEventId}
                  timeSignature={timeSignature}
                  darkMode={darkMode}
                />
              </div>
            </section>
          )}

          {activeTab === 'score' && (
            <section className="space-y-4">
              <div className={`rounded-2xl border p-4 ${cardShell}`}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <input
                    type="text"
                    value={scoreTitle}
                    onChange={(e) => setScoreTitle(e.target.value)}
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                      darkMode ? 'border-slate-700 bg-slate-800 text-white' : 'border-slate-300 bg-slate-50 text-slate-900'
                    }`}
                  />

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setTranscriptionPaused((p) => !p)}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold"
                    >
                      {transcriptionPaused ? <Play className="h-3.5 w-3.5 text-emerald-400" /> : <Pause className="h-3.5 w-3.5 text-amber-400" />}
                      {transcriptionPaused ? 'Reprendre' : 'Pause transcription'}
                    </button>

                    <button
                      onClick={() => setEvents((prev) => prev.slice(0, -1))}
                      disabled={events.length === 0}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold disabled:opacity-40"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Effacer dernière
                    </button>

                    <button
                      onClick={() => {
                        setEvents([]);
                        setSelectedEventId(null);
                      }}
                      disabled={events.length === 0}
                      className="flex items-center gap-1.5 rounded-xl border border-rose-500/40 px-3 py-2 text-xs font-semibold text-rose-400 disabled:opacity-40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Tout effacer
                    </button>

                    <button
                      onClick={handleNewScore}
                      className="flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold"
                    >
                      <FilePlus2 className="h-3.5 w-3.5" />
                      Nouvelle
                    </button>

                    <button
                      onClick={handleSaveScore}
                      className="flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-bold text-slate-950"
                    >
                      <Save className="h-3.5 w-3.5" />
                      Enregistrer
                    </button>
                  </div>
                </div>

                {saveFeedback && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{saveFeedback}</span>
                  </div>
                )}

                {selectedEventId && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/10 px-3 py-2 text-xs">
                    <span className="font-semibold text-sky-300">Correction manuelle de la note sélectionnée :</span>
                    <button
                      onClick={() => adjustSelectedPitch(-1)}
                      className="rounded-lg bg-slate-800 px-2.5 py-1 font-semibold text-white"
                    >
                      -1 demi-ton
                    </button>
                    <button
                      onClick={() => adjustSelectedPitch(1)}
                      className="rounded-lg bg-slate-800 px-2.5 py-1 font-semibold text-white"
                    >
                      +1 demi-ton
                    </button>
                    <button
                      onClick={() => {
                        setEvents((prev) => prev.filter((e) => e.id !== selectedEventId));
                        setSelectedEventId(null);
                      }}
                      className="rounded-lg bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-300"
                    >
                      Supprimer cette note
                    </button>
                  </div>
                )}

                <div className="mt-4">
                  <GrandStaffSVG
                    events={events}
                    selectedEventId={selectedEventId}
                    onSelectEvent={setSelectedEventId}
                    timeSignature={timeSignature}
                    darkMode={darkMode}
                  />
                </div>
              </div>
            </section>
          )}

          {activeTab === 'metronome' && (
            <section className={`rounded-2xl border p-6 ${cardShell}`}>
              <div className="flex flex-col items-center text-center">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Métronome Web Audio Haute Précision
                </span>
                <div className="my-4 text-6xl font-black text-sky-400">
                  {bpm} <span className="text-xl font-semibold text-slate-400">BPM</span>
                </div>

                {/* Indicateurs visuels de battement */}
                <div className="my-4 flex items-center gap-3">
                  {Array.from({ length: beatsCount }).map((_, idx) => {
                    const active = metronomeRunning && currentBeat === idx + 1;
                    const isFirst = idx === 0;
                    return (
                      <div
                        key={idx}
                        className={`h-5 w-5 rounded-full transition-transform ${
                          active
                            ? isFirst
                              ? 'scale-125 bg-amber-400 shadow-lg shadow-amber-400/40'
                              : 'scale-110 bg-sky-400'
                            : 'bg-slate-700'
                        }`}
                      />
                    );
                  })}
                </div>

                {/* Boutons + / - et curseur */}
                <div className="my-3 flex w-full max-w-md items-center gap-3">
                  <button
                    onClick={() => setBpm((b) => Math.max(30, b - 1))}
                    className="rounded-xl border border-slate-700 p-3"
                    aria-label="Diminuer BPM"
                  >
                    <Minus className="h-5 w-5" />
                  </button>
                  <input
                    type="range"
                    min={30}
                    max={300}
                    value={bpm}
                    onChange={(e) => setBpm(Number(e.target.value))}
                    className="flex-1 accent-sky-400"
                  />
                  <button
                    onClick={() => setBpm((b) => Math.min(300, b + 1))}
                    className="rounded-xl border border-slate-700 p-3"
                    aria-label="Augmenter BPM"
                  >
                    <Plus className="h-5 w-5" />
                  </button>
                </div>

                {/* Signatures rythmiques */}
                <div className="my-4 flex flex-wrap justify-center gap-2">
                  {(['2/4', '3/4', '4/4', '5/4', '6/8'] as TimeSignature[]).map((ts) => (
                    <button
                      key={ts}
                      onClick={() => setTimeSignature(ts)}
                      className={`rounded-xl px-4 py-2 text-sm font-bold ${
                        timeSignature === ts
                          ? 'bg-sky-500 text-slate-950'
                          : 'border border-slate-700 text-slate-300'
                      }`}
                    >
                      {ts}
                    </button>
                  ))}
                </div>

                {/* Démarrer/Arrêter & Tap Tempo */}
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  <button
                    onClick={() => setMetronomeRunning((r) => !r)}
                    className={`flex items-center gap-2 rounded-xl px-6 py-3 text-base font-bold ${
                      metronomeRunning
                        ? 'bg-rose-500 text-white'
                        : 'bg-emerald-500 text-slate-950'
                    }`}
                  >
                    <Volume2 className="h-5 w-5" />
                    {metronomeRunning ? 'Arrêter le métronome' : 'Démarrer le métronome'}
                  </button>

                  <button
                    onClick={handleTapTempo}
                    className="rounded-xl border border-slate-700 px-5 py-3 text-sm font-semibold"
                  >
                    Tap Tempo
                  </button>
                </div>
              </div>
            </section>
          )}

          {activeTab === 'settings' && (
            <section className={`space-y-4 rounded-2xl border p-5 ${cardShell}`}>
              <h2 className="text-lg font-semibold">Paramètres Audio &amp; IA Rythmique</h2>

              <div>
                <label className="block text-sm font-medium">
                  Quantification rythmique IA (lorsque le métronome et la reconnaissance rythmique sont actifs)
                </label>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      { id: 'none', label: 'Aucune' },
                      { id: 'light', label: 'Légère' },
                      { id: 'medium', label: 'Moyenne' },
                      { id: 'strict', label: 'Stricte' },
                    ] as { id: QuantizationLevel; label: string }[]
                  ).map((q) => (
                    <button
                      key={q.id}
                      onClick={() => setQuantization(q.id)}
                      className={`rounded-xl px-3 py-2.5 text-xs font-semibold ${
                        quantization === q.id
                          ? 'bg-sky-500 text-slate-950'
                          : 'border border-slate-700 text-slate-300'
                      }`}
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-slate-800 pt-4 text-xs text-slate-400">
                <p>
                  Architecture 100 % locale : traitement DSP Web Audio API (YIN + Goertzel multi-pitch 88 touches), gravure Grand Staff SVG et persistance IndexedDB sans dépendance serveur externe obligatoire.
                </p>
              </div>
            </section>
          )}
        </main>

        {/* Navigation inférieure tactile optimisée iPad / iPhone */}
        <nav
          className={`fixed bottom-0 left-0 right-0 z-20 border-t px-2 py-2 ${
            darkMode ? 'border-slate-800 bg-slate-900/95' : 'border-slate-300 bg-white/95'
          }`}
        >
          <div className="mx-auto grid max-w-3xl grid-cols-5 gap-1">
            {(
              [
                { id: 'home', label: 'Accueil', icon: Home },
                { id: 'recognition', label: 'Reconnaissance', icon: Activity },
                { id: 'score', label: 'Partition', icon: Music },
                { id: 'metronome', label: 'Métronome', icon: Volume2 },
                { id: 'settings', label: 'Paramètres', icon: Sliders },
              ] as { id: SectionId; label: string; icon: React.ComponentType<{ className?: string }> }[]
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex flex-col items-center justify-center rounded-xl py-2 text-xs font-semibold transition ${
                    active
                      ? 'bg-sky-500/20 text-sky-400'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Icon className="mb-1 h-5 w-5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </StudioErrorBoundary>
  );
}
