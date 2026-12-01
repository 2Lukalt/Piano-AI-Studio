# Documentation Technique — Piano AI Studio

## 1. Chaîne de traitement du signal audio (`src/js/audioEngine.ts`)

1. **Acquisition Web Audio API** :
   - Capture brute (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`) pour préserver le spectre harmonique naturel du piano acoustique ou numérique.
   - Fenêtre d'analyse temporelle `fftSize = 4096` (~93 ms à 44,1 kHz) permettant de résoudre les fondamentales graves jusqu'à `A0` (`27.5 Hz`).
2. **Détection fondamentale YIN (`detectYinPitch`)** :
   - Calcul de la fonction de différence cumulée normalisée (CMNDF) avec interpolation parabolique et vérification sous-harmonique (`2 * tau`) pour éviter les sauts d'octave dans les graves.
3. **Analyse polyphonique 88 touches (`PianoPolyphonicDetector`)** :
   - Banc de 88 résonateurs Goertzel accordés sur les fréquences tempérées exactes (`MIDI 21` à `108`).
   - Tamis soustractif éliminant les partiels harmoniques (`+12`, `+19`, `+24`, `+28`, `+31` demi-tons) lorsqu'une fondamentale inférieure est active.
   - Hystérésis d'attaque (2 trames consécutives) et de relâchement (4 trames) pour éliminer les oscillations rapides.
4. **Analyseur rythmique (`RhythmAIAnalyzer`)** :
   - Actif exclusivement lorsque `rhythmEnabled === true` **et** `metronomeRunning === true`.
   - Mesure la durée entre l'attaque stabilisée et le relâchement, compare au temps courant (`60000 / BPM`), applique la grille de quantification choisie et détecte les silences inter-notes.

## 2. Gravure musicale (`src/js/GrandStaffSVG.tsx`)

- Rendu vectoriel SVG autonome sans dépendance externe.
- Répartition automatique sur la **Clé de Sol** (`MIDI >= 60`, Do4 et au-dessus) et la **Clé de Fa** (`MIDI < 60`), empilement vertical des accords simultanés, calcul automatique des lignes supplémentaires et affichage des barres de mesure selon la signature rythmique choisie.
