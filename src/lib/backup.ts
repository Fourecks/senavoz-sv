import { MOTION_POINTS } from './motion';
import type { LibraryBackup, Sign, SignSample } from './db';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function vector(value: unknown, sizes: number[]): value is number[] {
  return Array.isArray(value) && sizes.includes(value.length)
    && value.every((number) => typeof number === 'number' && Number.isFinite(number) && Math.abs(number) <= 1000);
}

function sign(value: unknown): value is Sign {
  return record(value) && isText(value.id, 120) && isText(value.label, 80) && isText(value.utterance, 160)
    && Number.isFinite(value.createdAt) && (value.nearFace === undefined || typeof value.nearFace === 'boolean');
}

function motion(value: unknown, featureLength: number): boolean {
  if (!Array.isArray(value) || value.length !== MOTION_POINTS) return false;
  return value.every((frame) => vector(frame, [featureLength === 63 ? 65 : 133]));
}

function sample(value: unknown): value is SignSample {
  return record(value) && isText(value.id, 120) && isText(value.signId, 120) && isText(value.hand, 40)
    && Number.isFinite(value.createdAt) && vector(value.features, [63, 129])
    && (value.faceOffset === undefined || vector(value.faceOffset, [value.features.length === 63 ? 2 : 4]))
    && (value.motion === undefined || motion(value.motion, value.features.length));
}

export function parseBackup(value: unknown): LibraryBackup {
  if (!record(value) || value.version !== 1 || !Array.isArray(value.signs) || value.signs.length > 3000
    || !Array.isArray(value.samples) || value.samples.length > 12000
    || !value.signs.every(sign) || !value.samples.every(sample)) {
    throw new Error('Ese archivo no es una copia válida de SeñaVoz.');
  }
  const signIds = new Set(value.signs.map((entry) => entry.id));
  const sampleIds = new Set(value.samples.map((entry) => entry.id));
  if (signIds.size !== value.signs.length || sampleIds.size !== value.samples.length
    || value.samples.some((entry) => !signIds.has(entry.signId))) {
    throw new Error('La copia tiene registros duplicados o faltan etiquetas.');
  }
  return { version: 1, signs: value.signs, samples: value.samples };
}

export function downloadBackup(backup: LibraryBackup) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = 'senavoz-biblioteca.json';
  download.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
