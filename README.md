# Piano AI Studio (v2.0.0)

Application web Progressive Web App (PWA) optimisée pour **iPad**, **iPhone** et ordinateur, dédiée à la reconnaissance musicale du piano sur **88 touches (`A0` à `C8`)**, la détection polyphonique d'accords, la transcription sur double portée (**Clé de Sol** et **Clé de Fa**), le métronome haute précision et l'analyse rythmique synchronisée.

## 1. Architecture du projet

```text
Piano-AI-Studio/
├── index.html                  # Point d'entrée HTML + métadonnées PWA iPadOS
├── package.json                # Dépendances React, TypeScript, Vite, Tailwind CSS
├── tsconfig.json               # Configuration TypeScript
├── vite.config.ts              # Configuration du serveur et du build Vite
├── tailwind.config.js          # Configuration Tailwind CSS
├── postcss.config.js           # Configuration PostCSS
├── README.md                   # Documentation générale et guide d'installation
├── CHANGELOG.md                # Journal des versions et évolutions
├── public/
│   ├── manifest.json           # Manifeste PWA (standalone, icônes, thème)
│   ├── sw.js                   # Service Worker hors-ligne et gestion du cache
│   ├── apple-touch-icon.png    # Icône écran d'accueil iPadOS (180x180)
│   ├── icon-192.png            # Icône PWA standard (192x192)
│   └── icon-512.png            # Icône PWA haute résolution (512x512)
├── src/
│   ├── css/
│   │   └── app.css             # Styles globaux, safe-areas iPadOS et Tailwind
│   ├── js/
│   │   ├── main.tsx            # Montage React + enregistrement du Service Worker
│   │   ├── App.tsx             # Interface principale (5 sections) & orchestration
│   │   ├── audioEngine.ts      # Détecteur YIN, polyphonie 88 touches & IA rythmique
│   │   ├── GrandStaffSVG.tsx   # Gravure musicale vectorielle Clé de Sol & Clé de Fa
│   │   └── storage.ts          # Sauvegarde locale IndexedDB (avec repli localStorage)
│   └── assets/
│       └── piano-icon.svg      # Icône vectorielle source
└── docs/
    └── ARCHITECTURE.md         # Documentation technique détaillée des algorithmes
```

## 2. Prérequis & Services Externes

- **Aucune API externe ou clé payante n'est requise** : tout le traitement audio (`Web Audio API`, algorithme `YIN`, banc de filtres polyphonique `Goertzel`, analyseur rythmique) et le stockage (`IndexedDB`) fonctionnent **100 % localement dans le navigateur**.
- **HTTPS obligatoire en production** : Safari sur iPadOS exige une connexion `https://` (ou `localhost` en développement) pour autoriser l'accès au microphone et l'enregistrement du Service Worker.

## 3. Installation et lancement (MacBook / PC)

1. Extraire l'archive `Piano-AI-Studio.zip`.
2. Ouvrir un terminal dans le dossier `Piano-AI-Studio/` :
   ```bash
   npm install
   npm run dev
   ```
3. Pour générer la version de production prête à héberger :
   ```bash
   npm run build
   ```
   Les fichiers prêts à déployer sont produits dans le dossier `dist/`.

## 4. Modification et sauvegarde sur iPad

1. Enregistrez `Piano-AI-Studio.zip` dans **Fichiers > iCloud Drive > Piano AI Studio**.
2. Touchez l'archive ZIP dans l'app **Fichiers** d'iPadOS pour la décompresser automatiquement.
3. Pour faire évoluer le projet avec Gemini ultérieurement, fournissez simplement le fichier concerné (`src/js/App.tsx`, `src/js/audioEngine.ts` ou `src/js/GrandStaffSVG.tsx`).
