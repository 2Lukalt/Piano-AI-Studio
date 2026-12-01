# CHANGELOG — Piano AI Studio

## [2.0.0] - 2026-11-29
### Ajouté
- **Reconnaissance polyphonique 88 touches (`A0` à `C8`)** : détection simultanée d'accords avec filtrage des harmoniques et stabilisation temporelle attaque/relâchement (`PianoPolyphonicDetector`).
- **Reconnaissance rythmique synchronisée au métronome (`RhythmAIAnalyzer`)** : estimation des rondes, blanches, noires, croches, doubles croches, notes pointées et silences.
- **Condition stricte d'activation rythmique** : bouton indépendant *« Reconnaissance du rythme »* actif uniquement lorsque le métronome est en cours de fonctionnement (`Désactivée` / `En attente du métronome` / `Active`).
- **Quantification réglable** : niveaux *Aucune*, *Légère*, *Moyenne* et *Stricte* dans les Paramètres.
- **Architecture modulaire complète** : séparation claire entre `audioEngine.ts`, `GrandStaffSVG.tsx`, `storage.ts`, `App.tsx`, `manifest.json` et `sw.js`.

## [1.0.0] - 2026-11-29
### Ajouté
- Détection monophonique de hauteur sur 88 touches via algorithme **YIN** avec correction sous-harmonique.
- Affichage temps réel en notation internationale (`C4`, `F#4`) et française (`Do4`, `Fa#4`), fréquence et jauge de confiance.
- Transcription chronologique sur double portée **Grand Staff** (Clé de Sol + Clé de Fa) avec lignes supplémentaires, altérations et correction manuelle.
- Métronome Web Audio API indépendant (30–300 BPM, signatures `2/4`, `3/4`, `4/4`, `5/4`, `6/8`, Tap Tempo).
- Persistance locale IndexedDB et support PWA iPadOS.
