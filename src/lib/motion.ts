import { rmsDistance, type DetectedHand, type RecognitionSensitivity } from './classifier';
import type { Sign, SignSample } from './db';

export const MOTION_RECORD_MS = 1800;
export const MOTION_POINTS = 9;
export const MOTION_HISTORY_MS = 2000;
const MIN_FRAME_INTERVAL = 40;

export type MotionFrame = {
  time: number;
  features: number[];
  centers: number[];
  scale: number;
  side: string;
  faceOffset?: number[];
};

export type MotionExample = { frames: number[][]; face?: number[] };

export function motionFrame(
  hands: DetectedHand[], features: number[], time: number, aspect: number, faceOffset?: number[],
): MotionFrame {
  const ordered = [...hands].sort((a, b) => a.side.localeCompare(b.side));
  const centers = ordered.flatMap(({ points }) => [points[9].x * aspect, points[9].y]);
  const scales = ordered.map(({ points }) => Math.hypot(
    (points[9].x - points[0].x) * aspect, points[9].y - points[0].y,
  ));
  const scale = Math.max(0.02, scales.reduce((sum, distance) => sum + distance, 0) / scales.length);
  const side = ordered.length === 1 ? ordered[0].side : 'Both';
  return { time, features, centers, scale, side, faceOffset };
}

function sameHands(a: MotionFrame, b: MotionFrame): boolean {
  return a.side === b.side && a.features.length === b.features.length;
}

export function keepMotionFrame(history: MotionFrame[], frame: MotionFrame): MotionFrame[] {
  const previous = history.at(-1);
  if (!previous || !sameHands(previous, frame) || frame.time - previous.time > 210) return [frame];
  if (frame.time - previous.time < MIN_FRAME_INTERVAL) return history;
  return [...history.filter((entry) => frame.time - entry.time <= MOTION_HISTORY_MS), frame];
}

function movement(a: MotionFrame, b: MotionFrame): number {
  const relativeTranslation = rmsDistance(a.centers, b.centers) / Math.max(a.scale, b.scale);
  return Math.max(relativeTranslation, rmsDistance(a.features, b.features));
}

export function movingRecently(frames: MotionFrame[], now: number): boolean {
  const latest = frames.at(-1);
  if (!latest || now - latest.time > 110) return false;
  return frames.some((frame) => latest.time - frame.time >= 55
    && latest.time - frame.time <= 150 && movement(frame, latest) > 0.13);
}

export function compileMotion(frames: MotionFrame[], withFace = false): MotionExample | null {
  if (frames.length < 5) return null;
  const moving = frames.flatMap((frame, index) =>
    index && movement(frames[index - 1], frame) > 0.09 ? [index] : [],
  );
  if (moving.length < 2) return null;

  const active = frames.slice(moving[0] - 1, moving[moving.length - 1] + 1);
  const first = active[0];
  const last = active[active.length - 1];
  const duration = last.time - first.time;
  if (duration < 115 || duration > 1700
    || !active.every((frame) => sameHands(first, frame))
    || !active.some((frame) => movement(first, frame) > 0.25)) return null;
  if (withFace && !last.faceOffset) return null;

  const scales = active.map(({ scale }) => scale).sort((a, b) => a - b);
  const scale = scales[Math.floor(scales.length / 2)];
  const mirror = first.side === 'Left' ? -1 : 1;
  const vectors = active.map(({ centers, features }) => [
    ...features,
    ...centers.map((value, index) => (value - first.centers[index]) / scale * (index % 2 === 0 ? mirror : 1) * 2),
  ]);
  let index = 1;
  const points = Array.from({ length: MOTION_POINTS }, (_, step) => {
    const time = first.time + duration * step / (MOTION_POINTS - 1);
    while (index < active.length - 1 && active[index].time < time) index += 1;
    const fraction = (time - active[index - 1].time) / (active[index].time - active[index - 1].time);
    return vectors[index - 1].map((value, axis) => value + (vectors[index][axis] - value) * fraction);
  });
  return { frames: points, face: withFace ? last.faceOffset : undefined };
}

function clipDistance(a: number[][], b: number[][]): number {
  const n = a.length;
  const scores = Array.from({ length: n + 1 }, () => new Array<number>(n + 1).fill(Infinity));
  scores[0][0] = 0;
  for (let row = 1; row <= n; row += 1) {
    for (let col = Math.max(1, row - 2); col <= Math.min(n, row + 2); col += 1) {
      const cost = rmsDistance(a[row - 1], b[col - 1]);
      scores[row][col] = Math.min(
        scores[row - 1][col - 1] + cost,
        scores[row - 1][col] + cost * 1.2,
        scores[row][col - 1] + cost * 1.2,
      );
    }
  }
  return scores[n][n] / n;
}

export function matchMotion(
  history: MotionFrame[], signs: Sign[], samples: SignSample[], sensitivity: RecognitionSensitivity,
): Sign | null {
  const latest = history.at(-1);
  if (!latest || !samples.length) return null;
  const candidates = [750, 1250, 1850].map((span) =>
    compileMotion(history.filter((frame) => latest.time - frame.time <= span)),
  ).filter((clip): clip is MotionExample => clip !== null);
  const scores = new Map<string, number>();
  const signsById = new Map(signs.map((sign) => [sign.id, sign]));
  for (const sample of samples) {
    const sign = signsById.get(sample.signId);
    if (!sign || !sample.motion || (sign.nearFace && !sample.faceOffset)) continue;
    for (const clip of candidates) {
      if (sample.motion[0].length !== clip.frames[0].length) continue;
      if (sample.faceOffset) {
        if (!latest.faceOffset) continue;
        let distance = rmsDistance(sample.faceOffset, latest.faceOffset);
        const oppositeHand = (latest.side === 'Left' && sample.hand === 'Mano derecha')
          || (latest.side === 'Right' && sample.hand === 'Mano izquierda');
        if (oppositeHand) {
          distance = Math.min(distance, rmsDistance(sample.faceOffset, [-latest.faceOffset[0], latest.faceOffset[1]]));
        }
        if (distance > 0.27) continue;
      }
      const score = clipDistance(clip.frames, sample.motion);
      if (score < (scores.get(sample.signId) ?? Infinity)) scores.set(sample.signId, score);
    }
  }
  const ranked = [...scores].sort((a, b) => a[1] - b[1]);
  const best = ranked[0];
  const limit = sensitivity === 'precise' ? 0.19 : 0.24;
  if (!best || best[1] > limit || (ranked[1] && ranked[1][1] - best[1] < 0.035)) return null;
  return signs.find((sign) => sign.id === best[0]) ?? null;
}
