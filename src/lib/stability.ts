import { rmsDistance, type RecognitionSensitivity, type TrackedPrediction } from './classifier';

const MAX_FRAME_GAP_MS = 180;

type Candidate = {
  id: string;
  count: number;
  clearCount: number;
  since: number;
  lastSeen: number;
  position: number[];
};

export const emptyCandidate = (): Candidate => ({
  id: '', count: 0, clearCount: 0, since: 0, lastSeen: 0, position: [],
});

export function observeSign(
  candidate: Candidate,
  prediction: TrackedPrediction,
  now: number,
  sensitivity: RecognitionSensitivity,
): Candidate {
  const { sign, position, distance, gap } = prediction;
  const clear = distance <= 0.16 && gap >= 0.055;
  const precise = sensitivity === 'precise';
  const maxDisplacement = precise ? 0.028 : 0.045;
  const moved = (precise || !clear) && rmsDistance(position, candidate.position) > maxDisplacement;
  if (candidate.id !== sign.id || now - candidate.lastSeen > MAX_FRAME_GAP_MS || moved) {
    return { id: sign.id, count: 1, clearCount: Number(clear), since: now, lastSeen: now, position };
  }

  return {
    ...candidate,
    count: candidate.count + 1,
    clearCount: clear ? candidate.clearCount + 1 : 0,
    lastSeen: now,
    position: precise || !clear ? candidate.position : position,
  };
}

export function forgetUnseen(candidate: Candidate, now: number): Candidate {
  return now - candidate.lastSeen > MAX_FRAME_GAP_MS ? emptyCandidate() : candidate;
}

export function isStable(candidate: Candidate, now: number, sensitivity: RecognitionSensitivity): boolean {
  const elapsed = now - candidate.since;
  if (sensitivity === 'precise') return candidate.count >= 4 && elapsed >= 250;
  return (candidate.clearCount >= 3 && elapsed >= 115) || (candidate.count >= 4 && elapsed >= 180);
}
