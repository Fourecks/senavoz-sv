import { rmsDistance } from './classifier';

const MIN_FRAMES = 4;
const HOLD_MS = 250;
const MAX_FRAME_GAP_MS = 180;
const MAX_DISPLACEMENT = 0.028;

type Candidate = {
  id: string;
  count: number;
  since: number;
  lastSeen: number;
  position: number[];
};

export const emptyCandidate = (): Candidate => ({ id: '', count: 0, since: 0, lastSeen: 0, position: [] });

export function observeSign(candidate: Candidate, id: string, position: number[], now: number): Candidate {
  if (candidate.id !== id || now - candidate.lastSeen > MAX_FRAME_GAP_MS
    || rmsDistance(position, candidate.position) > MAX_DISPLACEMENT) {
    return { id, count: 1, since: now, lastSeen: now, position };
  }
  return { ...candidate, count: candidate.count + 1, lastSeen: now };
}

export function forgetUnseen(candidate: Candidate, now: number): Candidate {
  return now - candidate.lastSeen > MAX_FRAME_GAP_MS ? emptyCandidate() : candidate;
}

export function isStable(candidate: Candidate, now: number): boolean {
  return candidate.count >= MIN_FRAMES && now - candidate.since >= HOLD_MS;
}
