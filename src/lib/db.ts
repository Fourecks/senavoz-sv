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
  faceOffset?: number[];
  hand: string;
  createdAt: number;
};

type StoreName = 'signs' | 'samples';

const DB_NAME = 'senavoz-local';
const DB_VERSION = 2;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('signs')) db.createObjectStore('signs', { keyPath: 'id' });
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
