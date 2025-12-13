
import { VoiceName, PodcastSegment, PodcastMode, DialogueTurn } from '../types';

const DB_NAME = 'GeminiCastDB';
const DB_VERSION = 2; // Incremented version for schema changes if needed (though object store structure is flexible)
const STORE_META = 'meta';
const STORE_AUDIO = 'audio';

let dbPromise: Promise<IDBDatabase> | null = null;

function getDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      
      request.onupgradeneeded = (e: any) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META);
        }
        if (!db.objectStoreNames.contains(STORE_AUDIO)) {
          db.createObjectStore(STORE_AUDIO);
        }
      };
      
      request.onsuccess = (e: any) => resolve(e.target.result);
      request.onerror = (e: any) => reject(e.target.error);
    });
  }
  return dbPromise;
}

export interface ProjectMeta {
  mode: PodcastMode;
  script: string;
  duoScript: DialogueTurn[];
  voice: VoiceName; // Kept for legacy compatibility / Solo mode
  voiceAssignments: { speakerA: VoiceName, speakerB: VoiceName };
  step: number;
  segments: PodcastSegment[];
}

export async function saveProjectMeta(meta: ProjectMeta) {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(meta, 'currentProject');
    return new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (error) {
    console.error("Failed to save project meta:", error);
  }
}

export async function loadProjectMeta(): Promise<ProjectMeta | null> {
  try {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const request = tx.objectStore(STORE_META).get('currentProject');
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.error("Failed to load project meta:", error);
    return null;
  }
}

export async function saveAudioChunk(id: number, data: Float32Array) {
  try {
    const db = await getDB();
    const tx = db.transaction(STORE_AUDIO, 'readwrite');
    tx.objectStore(STORE_AUDIO).put(data, id);
    return new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (error) {
    console.error(`Failed to save audio chunk ${id}:`, error);
  }
}

export async function loadAudioChunk(id: number): Promise<Float32Array | null> {
  try {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const request = tx.objectStore(STORE_AUDIO).get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null); // Return null if not found, don't reject
    });
  } catch (error) {
    console.error(`Failed to load audio chunk ${id}:`, error);
    return null;
  }
}

export async function clearProject() {
  try {
    const db = await getDB();
    const tx = db.transaction([STORE_META, STORE_AUDIO], 'readwrite');
    tx.objectStore(STORE_META).clear();
    tx.objectStore(STORE_AUDIO).clear();
    return new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (error) {
    console.error("Failed to clear project:", error);
  }
}
