import { ScoreDocument } from './audioEngine';

const DB_NAME = 'piano_ai_studio_db';
const STORE_NAME = 'scores';
const LOCAL_FALLBACK_KEY = 'piano_ai_studio_scores_v2';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB non disponible'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveScoreLocal(score: ScoreDocument): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(score);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await listScoresLocal();
    const filtered = existing.filter((s) => s.id !== score.id);
    filtered.unshift(score);
    localStorage.setItem(LOCAL_FALLBACK_KEY, JSON.stringify(filtered));
  }
}

export async function listScoresLocal(): Promise<ScoreDocument[]> {
  try {
    const db = await openDB();
    return await new Promise<ScoreDocument[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = (req.result || []) as ScoreDocument[];
        items.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    try {
      const raw = localStorage.getItem(LOCAL_FALLBACK_KEY);
      return raw ? (JSON.parse(raw) as ScoreDocument[]) : [];
    } catch {
      return [];
    }
  }
}

export async function deleteScoreLocal(id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = await listScoresLocal();
    localStorage.setItem(
      LOCAL_FALLBACK_KEY,
      JSON.stringify(existing.filter((s) => s.id !== id))
    );
  }
}
