export type Sign = {
  id: string;
  label: string;
  utterance: string;
  nearFace?: boolean;
  createdAt: number;
};

export type SignSample = {
  id: string;
  signId: string;
  features: number[];
  motion?: number[][];
  faceOffset?: number[];
  hand: string;
  createdAt: number;
};

type StoreName = 'signs' | 'samples';

const DB_NAME = 'senavoz-local';
const DB_VERSION = 3;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      if (!db.objectStoreNames.contains('signs')) db.createObjectStore('signs', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('metadata')) db.createObjectStore('metadata');
      if (event.oldVersion >= 2) return;
      const signs = request.transaction!.objectStore('signs');
      const existing = signs.getAll();
      existing.onsuccess = () => {
        const rené = (existing.result as Sign[]).find(
          (sign) => sign.label.trim().toLowerCase().normalize('NFD').replace(/\p{M}/gu, '') === 'rene',
        );
        if (rené) {
          signs.put({ ...rené, nearFace: true });
        } else {
          signs.add({ id: 'personal-rene', label: 'René', utterance: 'René', nearFace: true, createdAt: Date.now() });
        }
      };
      if (!db.objectStoreNames.contains('samples')) {
        const samples = db.createObjectStore('samples', { keyPath: 'id' });
        samples.createIndex('signId', 'signId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('No se pudo abrir el almacenamiento local.'));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Falló una operación local.'));
  });
}

async function withStore<T>(name: StoreName, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    const tx = db.transaction(name, mode);
    const transactionDone = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('No se pudo completar el guardado.'));
      tx.onabort = () => reject(tx.error ?? new Error('Se canceló el guardado.'));
    });
    const result = await requestResult(work(tx.objectStore(name)));
    await transactionDone;
    return result;
  } finally {
    db.close();
  }
}

export const listSigns = () => withStore<Sign[]>('signs', 'readonly', (store) => store.getAll());
export const saveSign = (sign: Sign) => withStore<IDBValidKey>('signs', 'readwrite', (store) => store.put(sign));
export const listSamples = () => withStore<SignSample[]>('samples', 'readonly', (store) => store.getAll());
export const saveSample = (sample: SignSample) => withStore<IDBValidKey>('samples', 'readwrite', (store) => store.put(sample));

export async function deleteSign(signId: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['signs', 'samples'], 'readwrite');
      const sampleStore = tx.objectStore('samples');
      const index = sampleStore.index('signId');
      const cursor = index.openCursor(IDBKeyRange.only(signId));
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (current) {
          current.delete();
          current.continue();
        }
      };
      tx.objectStore('signs').delete(signId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('No se pudo eliminar la seña.'));
      tx.onabort = () => reject(tx.error ?? new Error('Se canceló la eliminación.'));
    });
  } finally {
    db.close();
  }
}

export async function clearLibrary(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['signs', 'samples'], 'readwrite');
      tx.objectStore('signs').clear();
      tx.objectStore('samples').clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('No se pudo borrar la biblioteca.'));
      tx.onabort = () => reject(tx.error ?? new Error('Se canceló el borrado.'));
    });
  } finally {
    db.close();
  }
}

export type LibraryBackup = { version: 1; signs: Sign[]; samples: SignSample[] };

export const labelKey = (label: string) => label.trim().normalize('NFC').toLocaleLowerCase('es');

export async function mergeLibrary(backup: LibraryBackup, seed?: string): Promise<{ signs: number; samples: number }> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(['signs', 'samples', 'metadata'], 'readwrite');
      const signs = tx.objectStore('signs');
      const samples = tx.objectStore('samples');
      const metadata = tx.objectStore('metadata');
      const allSigns = signs.getAll();
      const sampleIds = samples.getAllKeys();
      const alreadyLoaded = seed ? metadata.get(seed) : null;
      const added = { signs: 0, samples: 0 };
      const merge = () => {
        if (allSigns.readyState !== 'done' || sampleIds.readyState !== 'done') return;
        if (alreadyLoaded && (alreadyLoaded.readyState !== 'done' || alreadyLoaded.result)) return;

        const labels = new Map((allSigns.result as Sign[]).map((sign) => [labelKey(sign.label), sign]));
        const signIds = new Set((allSigns.result as Sign[]).map((sign) => sign.id));
        const ids = new Map<string, string>();
        for (const incoming of backup.signs) {
          const key = labelKey(incoming.label);
          const existing = labels.get(key);
          if (existing) {
            ids.set(incoming.id, existing.id);
            continue;
          }
          const id = signIds.has(incoming.id) ? crypto.randomUUID() : incoming.id;
          const sign = { ...incoming, id };
          signs.add(sign);
          ids.set(incoming.id, id);
          signIds.add(id);
          labels.set(key, sign);
          added.signs += 1;
        }
        const knownSamples = new Set(sampleIds.result);
        for (const sample of backup.samples) {
          const signId = ids.get(sample.signId);
          if (!signId || knownSamples.has(sample.id)) continue;
          samples.add({ ...sample, signId });
          knownSamples.add(sample.id);
          added.samples += 1;
        }
        if (seed) metadata.put(true, seed);
      };

      allSigns.onsuccess = merge;
      sampleIds.onsuccess = merge;
      if (alreadyLoaded) alreadyLoaded.onsuccess = merge;
      tx.oncomplete = () => resolve(added);
      tx.onabort = () => reject(tx.error ?? new Error('No se pudo combinar la biblioteca.'));
    });
  } finally {
    db.close();
  }
}
