import type { Sign, SignSample } from './db';

export type Prediction = { sign: Sign; distance: number; gap: number } | null;

export type RecognitionSensitivity = 'responsive' | 'precise';
export type TrackedPrediction = NonNullable<Prediction> & { position: number[] };

type Point = { x: number; y: number; z: number };
export type DetectedHand = { points: Point[]; side: string };

export function normalizeLandmarks(points: Point[], handedness: string): number[] {
  if (points.length !== 21) throw new Error('Se esperaban 21 puntos de la mano.');
  const wrist = points[0];
  const palmScale = Math.hypot(points[5].x - wrist.x, points[5].y - wrist.y, points[5].z - wrist.z) || 1;
  const mirror = handedness.toLowerCase().includes('left') ? -1 : 1;
  return points.flatMap((point) => [
    ((point.x - wrist.x) * mirror) / palmScale,
    (point.y - wrist.y) / palmScale,
    (point.z - wrist.z) / palmScale,
  ]);
}

export function describeHands(hands: DetectedHand[], aspectRatio: number): number[] | null {
  if (hands.length === 1) return normalizeLandmarks(hands[0].points, hands[0].side);
  const left = hands.find((hand) => hand.side === 'Left');
  const right = hands.find((hand) => hand.side === 'Right');
  if (hands.length !== 2 || !left || !right) return null;

  const correctAspect = ({ x, y, z }: Point) => ({ x: x * aspectRatio, y, z: z * aspectRatio });
  const leftPoints = left.points.map(correctAspect);
  const rightPoints = right.points.map(correctAspect);
  const palmSize = (points: Point[]) => Math.hypot(
    points[5].x - points[0].x, points[5].y - points[0].y, points[5].z - points[0].z,
  );
  const scale = (palmSize(leftPoints) + palmSize(rightPoints)) / 2;
  if (scale < 0.001) return null;

  const dx = (rightPoints[0].x - leftPoints[0].x) / scale;
  const dy = (rightPoints[0].y - leftPoints[0].y) / scale;
  const features = [
    ...normalizeLandmarks(leftPoints, left.side),
    ...normalizeLandmarks(rightPoints, right.side),
    dx * 2, dy * 2, Math.log(palmSize(rightPoints) / palmSize(leftPoints)),
  ];
  return features.every(Number.isFinite) ? features : null;
}

export function describeFaceOffset(hands: DetectedHand[], face: Point[], aspectRatio: number): number[] | undefined {
  const firstEye = face[33];
  const secondEye = face[263];
  if (!firstEye || !secondEye) return undefined;

  const eyeX = (secondEye.x - firstEye.x) * aspectRatio;
  const eyeY = secondEye.y - firstEye.y;
  const scale = Math.hypot(eyeX, eyeY);
  if (scale < 0.02) return undefined;

  const centerX = (firstEye.x + secondEye.x) / 2;
  const centerY = (firstEye.y + secondEye.y) / 2;
  const orderedHands = [...hands].sort((a, b) => a.side.localeCompare(b.side));
  return orderedHands.flatMap(({ points }) => {
    const x = ((points[8].x + points[12].x) / 2 - centerX) * aspectRatio;
    const y = (points[8].y + points[12].y) / 2 - centerY;
    return [(x * eyeX + y * eyeY) / scale ** 2, (-x * eyeY + y * eyeX) / scale ** 2];
  });
}

export function rmsDistance(a: number[], b: number[]): number {
  if (a.length !== b.length) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) sum += (a[i] - b[i]) ** 2;
  return Math.sqrt(sum / a.length);
}

function tracked(prediction: NonNullable<Prediction>, hands: DetectedHand[]): TrackedPrediction {
  const ordered = [...hands].sort((a, b) => a.side.localeCompare(b.side));
  return {
    ...prediction,
    position: ordered.flatMap(({ points }) => [0, 5, 8, 12, 17, 20].flatMap(
      (index) => [points[index].x, points[index].y],
    )),
  };
}

export function predictHands(
  hands: DetectedHand[],
  features: number[] | null,
  faceOffset: number[] | undefined,
  face: Point[] | undefined,
  aspectRatio: number,
  signs: Sign[],
  samples: SignSample[],
  sensitivity: RecognitionSensitivity,
): TrackedPrediction | null {
  if (hands.length === 2 && features) {
    const pair = predict(features, signs, samples, sensitivity, faceOffset);
    if (pair) return tracked(pair, hands);
  }

  let match: TrackedPrediction | null = null;
  for (const hand of hands) {
    const shape = hands.length === 1 && features ? features : normalizeLandmarks(hand.points, hand.side);
    const position = hands.length === 1 ? faceOffset : face && describeFaceOffset([hand], face, aspectRatio);
    const [wrist, knuckle] = [hand.points[0], hand.points[9]];
    const palmSize = Math.hypot((knuckle.x - wrist.x) * aspectRatio, knuckle.y - wrist.y);
    const side = hand.side === 'Left' ? 'Mano izquierda' : hand.side === 'Right' ? 'Mano derecha' : undefined;
    const candidate = predict(shape, signs, samples, sensitivity, position, side, palmSize < 0.07);
    if (!candidate) continue;
    // Two different one-hand matches in the same frame are ambiguous.
    if (match && match.sign.id !== candidate.sign.id) return null;
    if (!match || candidate.distance < match.distance) match = tracked(candidate, [hand]);
  }
  return match;
}

function predict(
  features: number[], signs: Sign[], samples: SignSample[],
  sensitivity: RecognitionSensitivity, faceOffset?: number[], hand?: string, distant = false,
): Prediction {
  if (faceOffset) {
    const spatial = classify(features, signs, samples, sensitivity, distant, faceOffset, hand);
    if (spatial) return spatial;
  }
  return classify(features, signs, samples, sensitivity, distant);
}

// A small palm in the frame makes depth and the scale from one landmark noisier.
function distantPoseDistance(features: number[], sample: number[]): number {
  let correlation = 0;
  let magnitude = 0;
  for (let i = 0; i < features.length; i += 1) {
    const weight = i % 3 === 2 ? 0.45 : 1;
    correlation += features[i] * sample[i] * weight;
    magnitude += features[i] ** 2 * weight;
  }

  const scale = magnitude > 0 ? Math.max(0.9, Math.min(1.1, correlation / magnitude)) : 1;
  let error = 0;
  for (let i = 0; i < features.length; i += 1) {
    const weight = i % 3 === 2 ? 0.45 : 1;
    error += (features[i] * scale - sample[i]) ** 2 * weight;
  }
  return Math.sqrt(error / (features.length * (2 + 0.45) / 3));
}

function classify(
  features: number[], signs: Sign[], samples: SignSample[],
  sensitivity: RecognitionSensitivity, distant: boolean, faceOffset?: number[], hand?: string,
): Prediction {
  const signById = new Map(signs.map((sign) => [sign.id, sign]));
  const nearestBySign = new Map<string, number[]>();
  for (const sample of samples) {
    const sign = signById.get(sample.signId);
    if (!sign || sample.motion || sample.features.length !== features.length) continue;
    if (faceOffset) {
      if (!sample.faceOffset) continue;
    } else if (sample.faceOffset || sign.nearFace) {
      continue;
    }

    const poseDistance = distant
      ? distantPoseDistance(features, sample.features)
      : rmsDistance(features, sample.features);
    let locationDistance = 0;
    if (faceOffset && sample.faceOffset) {
      locationDistance = rmsDistance(faceOffset, sample.faceOffset);
      const sampleHasSide = sample.hand === 'Mano izquierda' || sample.hand === 'Mano derecha';
      if (faceOffset.length === 2 && hand && sampleHasSide && hand !== sample.hand) {
        const mirroredPosition = [-faceOffset[0], faceOffset[1]];
        locationDistance = Math.min(locationDistance, rmsDistance(mirroredPosition, sample.faceOffset));
      }
    }
    if (!Number.isFinite(poseDistance) || locationDistance > 0.23) continue;
    const distances = nearestBySign.get(sign.id) ?? [];
    distances.push(poseDistance + locationDistance * 0.35);
    nearestBySign.set(sign.id, distances);
  }

  const ranked = [...nearestBySign.entries()]
    .map(([signId, distances]) => {
      const nearest = distances.sort((a, b) => a - b).slice(0, 3);
      const average = nearest.reduce((sum, distance) => sum + distance, 0) / nearest.length;
      return { sign: signById.get(signId)!, distance: nearest[0] * 0.65 + average * 0.35 };
    })
    .sort((a, b) => a.distance - b.distance);

  if (!ranked.length) return null;
  const best = ranked[0];
  const gap = ranked[1] ? ranked[1].distance - best.distance : Number.POSITIVE_INFINITY;
  // Facial position still needs a close match to distinguish signs with the same hand shape.
  const relaxed = sensitivity === 'responsive' && !faceOffset;
  const maxDistance = relaxed ? 0.24 : 0.22;
  const minGap = relaxed ? 0.025 : 0.035;
  if (best.distance > maxDistance || gap < minGap) return null;
  return { ...best, gap };
}
