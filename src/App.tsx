import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FaceLandmarker, FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { clearLibrary, deleteSign, labelKey, listSamples, listSigns, mergeLibrary, saveSample, saveSign, type Sign, type SignSample } from './lib/db';
import { describeFaceOffset, describeHands, predictHands, rmsDistance, type RecognitionSensitivity } from './lib/classifier';
import { formatSpeechText } from './lib/speech';
import { emptyCandidate, forgetUnseen, isStable, observeSign } from './lib/stability';
import { downloadBackup, parseBackup } from './lib/backup';
import Catalog from './Catalog';
import {
  compileMotion, keepMotionFrame, matchMotion, motionFrame, movingRecently, MOTION_RECORD_MS, type MotionFrame,
} from './lib/motion';

const AUTO_SPEAK_DEFAULT = true;
const TASKS_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm';
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const HAND_LINES = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[0,17],[17,18],[18,19],[19,20]];

type Mode = 'recognize' | 'setup' | 'catalog';

type CaptureFrame = { features: number[]; faceOffset?: number[]; hand: string; count: number; time: number };

const CAPTURE_DELAY_MS = 3000;
const CAPTURE_WINDOW_MS = 350;

export default function App() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const candidateRef = useRef(emptyCandidate());
  const sensitivityRef = useRef<RecognitionSensitivity>('responsive');
  const captureFramesRef = useRef<CaptureFrame[]>([]);
  const motionFramesRef = useRef<MotionFrame[]>([]);
  const motionSamplesRef = useRef<SignSample[]>([]);
  const motionEndPoseRef = useRef<number[] | null>(null);
  const lastMotionSearchRef = useRef(-Infinity);
  const captureTimerRef = useRef<number | null>(null);
  const lastRecognizedIdRef = useRef<string | null>(null);
  const missingFramesRef = useRef(0);
  const autoSpeakRef = useRef(AUTO_SPEAK_DEFAULT);
  const lastFrameTimeRef = useRef(-1);
  const modeRef = useRef<Mode>('recognize');
  const signsRef = useRef<Sign[]>([]);
  const samplesRef = useRef<SignSample[]>([]);

  const [mode, setMode] = useState<Mode>('recognize');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraLoading, setCameraLoading] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [modelStatus, setModelStatus] = useState<'off' | 'loading' | 'ready' | 'error'>('off');
  const [modelError, setModelError] = useState('');
  const [handSeen, setHandSeen] = useState(false);
  const [handName, setHandName] = useState('');
  const [captureKind, setCaptureKind] = useState<'pose' | 'motion'>('pose');
  const [captureHandCount, setCaptureHandCount] = useState<1 | 2>(1);
  const [useFacePosition, setUseFacePosition] = useState(false);
  const [faceStatus, setFaceStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [captureSeconds, setCaptureSeconds] = useState<number | null>(null);
  const [capturePending, setCapturePending] = useState(false);
  const [signs, setSigns] = useState<Sign[]>([]);
  const [samples, setSamples] = useState<SignSample[]>([]);
  const [newLabel, setNewLabel] = useState('');
  const [newUtterance, setNewUtterance] = useState('');
  const [selectedSignId, setSelectedSignId] = useState('');
  const [recognized, setRecognized] = useState<Sign | null>(null);
  const [statusMessage, setStatusMessage] = useState('Activa la cámara para comenzar.');
  const [autoSpeak, setAutoSpeak] = useState(AUTO_SPEAK_DEFAULT);
  const [notice, setNotice] = useState('');
  const [sensitivity, setSensitivity] = useState<RecognitionSensitivity>('responsive');
  const [saving, setSaving] = useState(false);
  const backupInputRef = useRef<HTMLInputElement>(null);

  const selectedSign = signs.find((sign) => sign.id === selectedSignId) ?? null;
  const captureFacePosition = Boolean(selectedSign?.nearFace || useFacePosition);
  const sampleCounts = useMemo(() => {
    const counts = new Map<string, number>();
    const faceSigns = new Set(signs.filter((sign) => sign.nearFace).map((sign) => sign.id));
    for (const sample of samples) {
      if (faceSigns.has(sample.signId) && !sample.faceOffset) continue;
      counts.set(sample.signId, (counts.get(sample.signId) ?? 0) + 1);
    }
    return counts;
  }, [samples, signs]);

  const refreshLibrary = useCallback(async () => {
    const [nextSigns, nextSamples] = await Promise.all([listSigns(), listSamples()]);
    setSigns(nextSigns.sort((a, b) => a.label.localeCompare(b.label, 'es')));
    setSamples(nextSamples);
    setSelectedSignId((current) => current && nextSigns.some((sign) => sign.id === current) ? current : nextSigns[0]?.id ?? '');
  }, []);

  useEffect(() => {
    void import('./data/starter-library.json')
      .then(({ default: library }) => mergeLibrary(parseBackup(library), 'initial-library-v1'))
      .catch(() => setNotice('No se pudo cargar la biblioteca inicial.'))
      .then(refreshLibrary)
      .catch(() => setNotice('No se pudo abrir el almacenamiento local del navegador.'));
  }, [refreshLibrary]);

  useEffect(() => { autoSpeakRef.current = autoSpeak; }, [autoSpeak]);
  useEffect(() => { modeRef.current = mode; }, [mode]);
  useEffect(() => { signsRef.current = signs; }, [signs]);
  useEffect(() => {
    samplesRef.current = samples.filter((sample) => !sample.motion);
    motionSamplesRef.current = samples.filter((sample) => sample.motion);
  }, [samples]);

  const speak = useCallback((text: string, interrupt = true) => {
    if (!('speechSynthesis' in window)) {
      setNotice('Este navegador no tiene síntesis de voz disponible.');
      return;
    }
    if (interrupt) window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(formatSpeechText(text));
    utterance.lang = 'es-SV';
    window.speechSynthesis.speak(utterance);
  }, []);

  const startCamera = async () => {
    setCameraError('');
    setFaceStatus('loading');
    setCameraLoading(true);
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 1440 },
          height: { ideal: 1080 },
          aspectRatio: { ideal: 4 / 3 },
        },
      });
      streamRef.current = nextStream;
      setStream(nextStream);
      setStatusMessage('Cámara activa. Esperando el detector de manos.');
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      setCameraError(name === 'NotAllowedError'
        ? 'No se concedió permiso para usar la cámara. Permítelo desde el navegador y vuelve a intentar.'
        : name === 'NotFoundError'
          ? 'No se encontró una cámara disponible en este dispositivo.'
          : 'No se pudo iniciar la cámara. Revisa los permisos del navegador y vuelve a intentar.');
    } finally {
      setCameraLoading(false);
    }
  };

  const cancelCapture = useCallback(() => {
    if (captureTimerRef.current !== null) window.clearInterval(captureTimerRef.current);
    captureTimerRef.current = null;
    setCapturePending(false);
    setCaptureSeconds(null);
  }, []);

  useEffect(() => cancelCapture, [cancelCapture, mode, selectedSignId, captureHandCount, captureFacePosition, captureKind]);

  const stopCamera = useCallback(() => {
    cancelCapture();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setStream(null);
    lastRecognizedIdRef.current = null;
    candidateRef.current = emptyCandidate();
    missingFramesRef.current = 0;
    lastFrameTimeRef.current = -1;
    setModelStatus('off');
    setHandSeen(false);
    captureFramesRef.current = [];
    motionFramesRef.current = [];
    motionEndPoseRef.current = null;
    setRecognized(null);
    setStatusMessage('Cámara detenida.');
    window.speechSynthesis?.cancel();
  }, [cancelCapture]);

  useEffect(() => {
    if (!stream) return;
    let cancelled = false;
    let animationId = 0;
    let landmarker: HandLandmarker | null = null;
    let faceLandmarker: FaceLandmarker | null = null;
    let lastFaceCheck = -Infinity;
    let face: ReturnType<FaceLandmarker['detectForVideo']>['faceLandmarks'][number] | undefined;

    const initialize = async () => {
      setModelStatus('loading');
      setModelError('');
      try {
        const vision = await FilesetResolver.forVisionTasks(TASKS_WASM);
        try {
          landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.45,
            minHandPresenceConfidence: 0.45,
            minTrackingConfidence: 0.4,
          });
        } catch {
          landmarker = await HandLandmarker.createFromOptions(vision, {
            baseOptions: { modelAssetPath: HAND_MODEL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numHands: 2,
            minHandDetectionConfidence: 0.45,
            minHandPresenceConfidence: 0.45,
            minTrackingConfidence: 0.4,
          });
        }
        if (cancelled) { landmarker.close(); return; }
        landmarkerRef.current = landmarker;
        setModelStatus('ready');
        setStatusMessage('Detector listo. Muestra una seña con una o dos manos.');

        setFaceStatus('loading');
        void FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_MODEL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
        }).then((detector) => {
          if (cancelled) {
            detector.close();
          } else {
            faceLandmarker = detector;
            setFaceStatus('ready');
          }
        }).catch(() => {
          if (!cancelled) setFaceStatus('error');
        });

        const showRecognition = (sign: Sign) => {
          if (lastRecognizedIdRef.current === sign.id) return;
          lastRecognizedIdRef.current = sign.id;
          setRecognized(sign);
          setStatusMessage(autoSpeakRef.current
            ? 'Seña reconocida.'
            : 'Seña reconocida. Pulsa Hablar para escucharla.');
          if (autoSpeakRef.current) speak(sign.utterance, false);
        };

        const loop = () => {
          if (cancelled) return;
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || !landmarker || video.readyState < 2) {
            animationId = requestAnimationFrame(loop);
            return;
          }
          if (video.currentTime === lastFrameTimeRef.current) {
            animationId = requestAnimationFrame(loop);
            return;
          }
          lastFrameTimeRef.current = video.currentTime;
          const width = video.videoWidth;
          const height = video.videoHeight;
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          const ctx = canvas.getContext('2d');
          ctx?.clearRect(0, 0, width, height);
          const result = landmarker.detectForVideo(video, performance.now());
          const now = performance.now();
          const hands = result.landmarks.map((points, index) => ({
            points,
            side: result.handedness[index]?.[0]?.categoryName ?? '',
          }));
          if (hands.length) {
            setHandSeen(true);
            missingFramesRef.current = 0;
            const hand = hands.length === 2 ? 'Dos manos' : hands[0].side === 'Left' ? 'Mano izquierda' : 'Mano derecha';
            setHandName(hand);
            const features = describeHands(hands, width / height);
            if (faceLandmarker && now - lastFaceCheck >= 90) {
              lastFaceCheck = now;
              try {
                face = faceLandmarker.detectForVideo(video, now).faceLandmarks[0];
              } catch {
                faceLandmarker.close();
                faceLandmarker = null;
                face = undefined;
                setFaceStatus('error');
              }
            }
            const faceOffset = face && describeFaceOffset(hands, face, width / height);
            if (features) {
              if (modeRef.current === 'setup' || motionSamplesRef.current.length) {
                const frame = motionFrame(hands, features, now, width / height, faceOffset);
                motionFramesRef.current = keepMotionFrame(motionFramesRef.current, frame);
              }
              captureFramesRef.current = captureFramesRef.current.filter(
                (frame) => frame.count === hands.length && now - frame.time <= CAPTURE_WINDOW_MS,
              );
              captureFramesRef.current.push({ features, faceOffset, hand, count: hands.length, time: now });
            } else {
              captureFramesRef.current = [];
            }
            if (ctx) {
              ctx.lineWidth = Math.max(2, width * 0.003);
              ctx.strokeStyle = '#176b55';
              ctx.fillStyle = '#f7bd4b';
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              for (const { points } of hands) {
                for (const [a, b] of HAND_LINES) {
                  ctx.beginPath();
                  ctx.moveTo(points[a].x * width, points[a].y * height);
                  ctx.lineTo(points[b].x * width, points[b].y * height);
                  ctx.stroke();
                }
                for (const point of points) {
                  ctx.beginPath();
                  ctx.arc(point.x * width, point.y * height, Math.max(3, width * 0.005), 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
            if (modeRef.current === 'recognize') {
              const sensitivity = sensitivityRef.current;
              const motionSamples = motionSamplesRef.current;
              const history = motionFramesRef.current;
              const moving = motionSamples.length > 0 && movingRecently(history, now);
              let motionSign: Sign | null = null;
              const latestMotionFrame = history.at(-1);
              if (motionSamples.length && !moving && history.length >= 5 && latestMotionFrame
                && now - latestMotionFrame.time < 120 && now - lastMotionSearchRef.current >= 120) {
                lastMotionSearchRef.current = now;
                motionSign = matchMotion(history, signsRef.current, motionSamples, sensitivity);
              }

              if (motionSign) {
                showRecognition(motionSign);
                motionEndPoseRef.current = features;
                motionFramesRef.current = [];
                candidateRef.current = emptyCandidate();
              }
              const endPose = motionEndPoseRef.current;
              if (endPose && features && rmsDistance(features, endPose) > 0.15) {
                motionEndPoseRef.current = null;
              }
              const allowPose = !moving && !motionSign && !motionEndPoseRef.current;
              if (moving) candidateRef.current = emptyCandidate();
              const prediction = allowPose ? predictHands(
                hands, features, faceOffset, face, width / height, signsRef.current, samplesRef.current, sensitivity,
              ) : null;
              if (prediction) {
                const candidate = observeSign(candidateRef.current, prediction, now, sensitivity);
                candidateRef.current = candidate;
                if (isStable(candidate, now, sensitivity) && prediction.sign.id !== lastRecognizedIdRef.current) {
                  showRecognition(prediction.sign);
                }
              } else {
                candidateRef.current = forgetUnseen(candidateRef.current, now);
                if (allowPose && !candidateRef.current.id) {
                  setStatusMessage(samplesRef.current.length || motionSamples.length
                    ? 'Mano visible. Todavía no hay una coincidencia clara.'
                    : 'Configura al menos una seña para empezar.');
                }
              }
            }
          } else {
            missingFramesRef.current += 1;
            setHandSeen(false);
            captureFramesRef.current = [];
            setHandName('');
            if (missingFramesRef.current >= 5 && now - candidateRef.current.lastSeen > 160) {
              candidateRef.current = emptyCandidate();
              motionFramesRef.current = [];
              motionEndPoseRef.current = null;
              lastRecognizedIdRef.current = null;
              setRecognized(null);
              setStatusMessage('No se detectan manos. Colócalas dentro del marco.');
            }
          }
          animationId = requestAnimationFrame(loop);
        };
        animationId = requestAnimationFrame(loop);
      } catch (error) {
        if (cancelled) return;
        setModelStatus('error');
        setModelError(error instanceof Error ? error.message : 'No se pudo cargar el detector.');
        setStatusMessage('No se pudo iniciar el reconocimiento.');
      }
    };

    const video = videoRef.current;
    if (video) {
      video.srcObject = stream;
      void video.play().catch(() => undefined);
    }
    void initialize();
    return () => {
      cancelled = true;
      cancelAnimationFrame(animationId);
      faceLandmarker?.close();
      landmarker?.close();
      if (landmarkerRef.current === landmarker) landmarkerRef.current = null;
    };
  }, [stream, speak]);

  const openCatalog = () => {
    if (streamRef.current) stopCamera();
    setMode('catalog');
  };

  const practiceCatalogSign = async (label: string) => {
    const existing = signs.find((sign) => labelKey(sign.label) === labelKey(label));
    setSaving(true);
    try {
      const sign = existing ?? { id: crypto.randomUUID(), label, utterance: label, createdAt: Date.now() };
      if (!existing) {
        await saveSign(sign);
        await refreshLibrary();
      }
      setSelectedSignId(sign.id);
      setUseFacePosition(false);
      const recordings = samples.filter((sample) => sample.signId === sign.id);
      setCaptureKind(recordings.length && recordings.every((sample) => sample.motion) ? 'motion' : 'pose');
      setCaptureHandCount(recordings[0]?.features.length === 129 ? 2 : 1);
      setMode('setup');
      window.requestAnimationFrame(() => document.getElementById('sign-select')?.focus());
    } catch {
      setNotice('No se pudo agregar la seña a la biblioteca.');
    } finally {
      setSaving(false);
    }
  };

  const importBackup = async (file: File) => {
    setSaving(true);
    try {
      if (file.size > 25_000_000) throw new Error('La copia supera los 25 MB.');
      const backup = parseBackup(JSON.parse(await file.text()));
      const added = await mergeLibrary(backup);
      await refreshLibrary();
      setNotice(`Se añadieron ${added.signs} etiquetas y ${added.samples} ejemplos. Tus datos anteriores se conservaron.`);
    } catch (error) {
      setNotice(error instanceof SyntaxError ? 'El archivo no contiene JSON válido.'
        : error instanceof Error ? error.message : 'No se pudo importar la copia.');
    } finally {
      setSaving(false);
    }
  };

  const addSign = async (event: React.FormEvent) => {
    event.preventDefault();
    const label = newLabel.trim();
    const utterance = (newUtterance.trim() || label).trim();
    if (!label) return;
    if (signs.some((sign) => labelKey(sign.label) === labelKey(label))) {
      setNotice('Ya existe una seña con esa etiqueta.');
      return;
    }
    const sign: Sign = { id: crypto.randomUUID(), label, utterance, createdAt: Date.now() };
    await saveSign(sign);
    setNewLabel('');
    setNewUtterance('');
    setSelectedSignId(sign.id);
    await refreshLibrary();
    setNotice(`Se creó “${label}”. Ahora graba varios ejemplos separados.`);
  };

  const saveCapturedSample = useCallback(async (sign: Sign, frame: Pick<CaptureFrame, 'features' | 'faceOffset' | 'hand'>, motion?: number[][]) => {
    setSaving(true);
    try {
      const sample: SignSample = {
        id: crypto.randomUUID(),
        signId: sign.id,
        features: frame.features,
        motion,
        faceOffset: frame.faceOffset,
        hand: frame.hand,
        createdAt: Date.now(),
      };
      await saveSample(sample);
      await refreshLibrary();
      setNotice(`Ejemplo guardado para “${sign.label}”. Haz otra repetición separada.`);
    } catch {
      setNotice('No se pudo guardar el ejemplo en este navegador.');
    } finally {
      setSaving(false);
    }
  }, [refreshLibrary]);

  const startCapture = useCallback(() => {
    if (!selectedSign || modelStatus !== 'ready' || saving || captureTimerRef.current !== null) return;
    if (captureFacePosition && faceStatus !== 'ready') return;
    const sign = selectedSign;
    const deadline = performance.now() + CAPTURE_DELAY_MS;
    setCapturePending(false);
    setNotice('');
    setCaptureSeconds(Math.ceil(CAPTURE_DELAY_MS / 1000));
    captureTimerRef.current = window.setInterval(() => {
      const now = performance.now();
      const seconds = Math.ceil((deadline - now) / 1000);
      if (seconds > 0) {
        setCaptureSeconds(seconds);
        return;
      }

      if (captureKind === 'motion') {
        if (now - deadline < MOTION_RECORD_MS) {
          setCaptureSeconds(0);
          return;
        }

        cancelCapture();
        const frames = motionFramesRef.current.filter((frame) =>
          frame.time >= deadline - 120 && frame.features.length === (captureHandCount === 2 ? 129 : 63),
        );
        const clip = compileMotion(frames, captureFacePosition);
        const last = frames.at(-1);
        if (!clip || !last) {
          setNotice('No se captó el movimiento completo. Empieza al ver «Grabando», mueve las manos y mantenlas visibles.');
          return;
        }
        const hand = captureHandCount === 2 ? 'Dos manos' : last.side === 'Left' ? 'Mano izquierda' : 'Mano derecha';
        void saveCapturedSample(sign, { features: last.features, faceOffset: clip.face, hand }, clip.frames);
        return;
      }

      cancelCapture();
      const frames = captureFramesRef.current.filter(
        (frame) => frame.count === captureHandCount && now - frame.time <= CAPTURE_WINDOW_MS,
      );
      const latest = frames.at(-1);
      if (!latest || now - latest.time > 200) {
        setNotice(captureHandCount === 2
          ? 'Muestra las dos manos dentro del marco al terminar la cuenta.'
          : 'Muestra solo una mano dentro del marco al terminar la cuenta.');
        return;
      }
      if (captureFacePosition && !latest.faceOffset) {
        setNotice('Mantén el rostro y las manos visibles al terminar la cuenta.');
        return;
      }
      if (frames.length < 3 || frames.slice(-3).some((frame) => {
        if (rmsDistance(frame.features, latest.features) > 0.12) return true;
        return captureFacePosition && (!frame.faceOffset || !latest.faceOffset
          || rmsDistance(frame.faceOffset, latest.faceOffset) > 0.18);
      })) {
        setNotice('Mantén la seña quieta al terminar la cuenta e inténtalo otra vez.');
        return;
      }
      const recent = frames.slice(-3);
      // Choose the most representative frame without inventing a blended pose.
      const representative = recent.reduce((best, frame) => {
        const totalDistance = (entry: CaptureFrame) => recent.reduce(
          (sum, other) => sum + rmsDistance(entry.features, other.features), 0,
        );
        return totalDistance(frame) < totalDistance(best) ? frame : best;
      }, latest);
      void saveCapturedSample(sign, {
        ...representative,
        faceOffset: captureFacePosition ? representative.faceOffset : undefined,
      });
    }, 100);
  }, [cancelCapture, captureFacePosition, captureHandCount, captureKind, faceStatus, modelStatus, saveCapturedSample, saving, selectedSign]);

  useEffect(() => {
    if (!capturePending || cameraLoading) return;
    if (cameraError || modelStatus === 'error' || (captureFacePosition && faceStatus === 'error')) {
      setCapturePending(false);
      return;
    }
    if (modelStatus === 'ready' && (!captureFacePosition || faceStatus === 'ready')) startCapture();
  }, [cameraError, cameraLoading, captureFacePosition, capturePending, faceStatus, modelStatus, startCapture]);

  const requestCapture = () => {
    if (!selectedSign || saving || capturePending || captureTimerRef.current !== null) return;
    if (modelStatus === 'ready' && (!captureFacePosition || faceStatus === 'ready')) {
      startCapture();
      return;
    }

    const shouldRestart = modelStatus === 'error' || (captureFacePosition && faceStatus === 'error');
    if (shouldRestart) stopCamera();
    setCapturePending(true);
    if (shouldRestart || (!streamRef.current && !cameraLoading)) void startCamera();
  };

  const removeSign = async (sign: Sign) => {
    if (!window.confirm(`¿Borrar “${sign.label}” y todos sus ejemplos guardados en este navegador?`)) return;
    await deleteSign(sign.id);
    if (selectedSignId === sign.id) setSelectedSignId('');
    setRecognized(null);
    await refreshLibrary();
    setNotice(`Se borró “${sign.label}” y sus ejemplos.`);
  };

  const resetLibrary = async () => {
    if (!window.confirm('¿Borrar todas las señas y ejemplos de este navegador? Esta acción no se puede deshacer.')) return;
    await clearLibrary();
    setSigns([]);
    setSamples([]);
    setSelectedSignId('');
    setRecognized(null);
    setNotice('Biblioteca local borrada.');
  };

  const clearRecognition = () => {
    lastRecognizedIdRef.current = null;
    candidateRef.current = emptyCandidate();
    motionFramesRef.current = [];
    motionEndPoseRef.current = null;
    setRecognized(null);
    setStatusMessage('Listo para reconocer otra seña.');
  };

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#inicio" aria-label="SeñaVoz SV, inicio">
          <span className="brand-mark">S</span>
          <span><strong>SeñaVoz SV</strong><small>Prototipo LESSA</small></span>
        </a>
        <nav className="tabs" aria-label="Secciones">
          <button className={mode === 'recognize' ? 'tab active' : 'tab'} onClick={() => setMode('recognize')}>Reconocer</button>
          <button className={mode === 'setup' ? 'tab active' : 'tab'} onClick={() => setMode('setup')}>Configurar señas</button>
          <button className={mode === 'catalog' ? 'tab active' : 'tab'} onClick={openCatalog}>Catálogo LESSA</button>
        </nav>
        <div className="privacy-label"><span className="privacy-dot" /> Datos en este dispositivo</div>
      </header>

      <section className="intro" id="inicio">
        <div>
          <p className="eyebrow">APOYO DE COMUNICACIÓN · LESSA</p>
          <h1>{mode === 'recognize' ? 'Seña a texto y voz' : mode === 'setup' ? 'Agrega tus señas' : 'Catálogo LESSA'}</h1>
          {mode !== 'catalog' && <p className="intro-copy">{mode === 'recognize'
            ? 'Haz una seña entrenada frente a la cámara para convertirla en texto y voz.'
            : 'Crea una etiqueta y graba ejemplos de cómo haces esa seña. Se guardan en este navegador.'}</p>}
        </div>
        <div className="prototype-note"><strong>Prototipo experimental</strong><span>Reconoce posturas y movimientos de la biblioteca entrenada. El catálogo reúne material de consulta y práctica.</span></div>
      </section>

      {mode === 'catalog'
        ? <Catalog signs={signs} sampleCounts={sampleCounts} busy={saving}
            onPractice={(label) => void practiceCatalogSign(label)} />
        : <div className="workspace">
        <section className="camera-card" aria-label="Cámara y reconocimiento">
          <div className="section-heading">
            <div><span className="step-number">01</span><h2>Cámara</h2></div>
            <span className={`status-pill ${modelStatus}`}>{modelStatus === 'ready' ? 'Detector listo' : modelStatus === 'loading' ? 'Cargando detector' : modelStatus === 'error' ? 'Error del detector' : 'Cámara detenida'}</span>
          </div>
          <div className="camera-frame">
            {stream ? <>
              <video ref={videoRef} autoPlay playsInline muted />
              <canvas ref={canvasRef} aria-hidden="true" />
              {captureSeconds !== null && <div className="camera-countdown" role="status">
                <strong>{captureSeconds === 0 ? 'Grabando' : captureSeconds}</strong>
                <span>{captureSeconds === 0 ? 'Haz el movimiento ahora'
                  : captureHandCount === 2 ? 'Muestra las dos manos' : 'Muestra una mano'}</span>
              </div>}
              {!handSeen && <div className="camera-hint"><span className="hand-icon">✋</span><span>{modelStatus === 'loading' ? 'Preparando cámara…' : 'Coloca las manos dentro del marco'}</span></div>}
              <div className={`hand-status ${handSeen ? 'seen' : ''}`}><i />{handSeen ? handName : 'Sin manos detectadas'}</div>
            </> : <div className="camera-empty">
              <div className="camera-symbol">▣</div>
              <strong>La cámara está apagada</strong>
              <span>Actívala para detectar los puntos de tus manos.</span>
              <button className="button primary" onClick={startCamera} disabled={cameraLoading}>{cameraLoading ? 'Solicitando permiso…' : 'Permitir cámara'}</button>
            </div>}
          </div>
          {cameraError && <p className="error-message" role="alert">{cameraError}</p>}
          {modelError && <p className="error-message" role="alert">No cargó el detector. Comprueba la conexión a internet y vuelve a activar la cámara. {modelError}</p>}
          <div className="camera-footer">
            <p className="status-message" aria-live="polite">{statusMessage}</p>
            {stream && <button className="button secondary" onClick={stopCamera}>Detener cámara</button>}
          </div>
        </section>

        <section className="result-card" aria-label="Resultado">
          <div className="section-heading">
            <div><span className="step-number">02</span><h2>Resultado</h2></div>
            <span className="quiet-label">Texto sugerido</span>
          </div>
          <div className={`result-box ${recognized ? 'has-result' : ''}`} aria-live="polite">
            {recognized ? <><span className="result-label">{recognized.label}</span><p>{recognized.utterance}</p></> : <><span className="empty-result">—</span><p>Aquí aparecerá la seña reconocida.</p></>}
          </div>
          <div className="result-actions">
            <button className="button primary" onClick={() => recognized && speak(recognized.utterance)} disabled={!recognized}>▶ <span>Hablar</span></button>
            <button className="button secondary" onClick={clearRecognition} disabled={!recognized}>Reiniciar</button>
          </div>
          <label className="toggle-row">
            <input type="checkbox" checked={autoSpeak} onChange={(event) => setAutoSpeak(event.target.checked)} />
            <span className="toggle-control" />
            <span><strong>Hablar automáticamente</strong><small>Se activa cuando una seña queda estable.</small></span>
          </label>
          <label className="recognition-sensitivity">
            Sensibilidad
            <select value={sensitivity} onChange={(event) => {
              const next = event.target.value === 'precise' ? 'precise' : 'responsive';
              sensitivityRef.current = next;
              candidateRef.current = emptyCandidate();
              setSensitivity(next);
            }}>
              <option value="responsive">Ágil</option>
              <option value="precise">Preciso</option>
            </select>
          </label>
          <div className="library-summary"><strong>{signs.length}</strong> señas · <strong>{samples.length}</strong> ejemplos guardados</div>
        </section>
      </div>}

      {mode === 'setup' && <section className="setup-card">
        <div className="section-heading setup-heading">
          <div><span className="step-number">03</span><div><h2>Configuración de la biblioteca</h2><p>Graba varias repeticiones de la postura o del movimiento.</p></div></div>
          <div className="library-controls">
            <button className="button secondary" disabled={!signs.length || saving}
              onClick={() => downloadBackup({ version: 1, signs, samples })}>Exportar copia</button>
            <button className="button secondary" disabled={captureSeconds !== null || saving}
              onClick={() => backupInputRef.current?.click()}>Importar copia</button>
            <input ref={backupInputRef} type="file" accept=".json,application/json" hidden
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void importBackup(file);
              }} />
            <button className="text-button danger-text" onClick={resetLibrary}
              disabled={!signs.length || captureSeconds !== null || saving}>Borrar toda la biblioteca</button>
          </div>
        </div>
        <div className="setup-grid">
          <form className="new-sign-form" onSubmit={addSign}>
            <h3>Nueva seña</h3>
            <label htmlFor="sign-label">Etiqueta</label>
            <input id="sign-label" value={newLabel} onChange={(event) => setNewLabel(event.target.value)} placeholder="Ej. necesito ayuda" maxLength={40} required />
            <label htmlFor="sign-utterance">Texto que se mostrará y dirá</label>
            <input id="sign-utterance" value={newUtterance} onChange={(event) => setNewUtterance(event.target.value)} placeholder="Si se deja vacío, usa la etiqueta" maxLength={100} />
            <button className="button primary form-button" type="submit">Crear etiqueta</button>
            <p className="form-help">Usa señas que una persona conocedora de LESSA haya validado.</p>
          </form>

          <div className="capture-panel">
            <div className="capture-title"><div><h3>Grabar ejemplos</h3><p>Selecciona una seña y cuántas manos usarás.</p></div><span className="sample-total">{selectedSign ? `${sampleCounts.get(selectedSign.id) ?? 0} ejemplos` : 'Sin selección'}</span></div>
            {signs.length ? <>
              <label htmlFor="sign-select">Seña</label>
              <select id="sign-select" disabled={captureSeconds !== null || saving} value={selectedSignId} onChange={(event) => setSelectedSignId(event.target.value)}>
                <option value="" disabled>Selecciona una seña</option>
                {signs.map((sign) => <option key={sign.id} value={sign.id}>{sign.label} — {sampleCounts.get(sign.id) ?? 0} ejemplos</option>)}
              </select>
              <label htmlFor="capture-kind">Tipo de seña</label>
              <select id="capture-kind" value={captureKind} disabled={captureSeconds !== null || saving}
                onChange={(event) => setCaptureKind(event.target.value === 'motion' ? 'motion' : 'pose')}>
                <option value="pose">Postura</option>
                <option value="motion">Movimiento</option>
              </select>
              <label htmlFor="capture-hand-count">Manos en esta seña</label>
              <select id="capture-hand-count" value={captureHandCount} disabled={captureSeconds !== null || saving}
                onChange={(event) => setCaptureHandCount(event.target.value === '2' ? 2 : 1)}>
                <option value="1">Una mano</option>
                <option value="2">Dos manos</option>
              </select>
              <label className="face-option">
                <input type="checkbox" checked={captureFacePosition}
                  disabled={Boolean(selectedSign?.nearFace) || captureSeconds !== null || saving}
                  onChange={(event) => setUseFacePosition(event.target.checked)} />
                Usar la posición respecto al rostro
              </label>
              {selectedSign?.nearFace && <p className="form-help">Para René, haz la R junto a tus lentes como la haces normalmente.</p>}
              {captureFacePosition && faceStatus !== 'ready' && <p className="form-help" role="status">
                {faceStatus === 'loading' ? 'Preparando el detector del rostro…' : 'No se pudo cargar el detector del rostro. Reinicia la cámara para intentarlo de nuevo.'}
              </p>}
              <p className="capture-instructions">{captureKind === 'motion'
                ? 'Coloca las manos en la posición inicial. Cuando aparezca «Grabando», haz el movimiento una vez.'
                : 'Inicia la cuenta y mantén la seña quieta hasta que termine. Repite para agregar más ejemplos.'}</p>
              {capturePending && <p className="form-help" role="status">
                {cameraLoading ? 'Permite el acceso a la cámara para iniciar la cuenta.'
                  : 'Preparando la cámara. La cuenta comenzará en cuanto esté lista.'}
              </p>}
              {cameraError && <p className="form-help" role="status">{cameraError}</p>}
              {modelStatus === 'error' && <p className="form-help" role="status">
                No se pudo cargar el detector de manos. Pulsa Capturar para volver a intentarlo.
              </p>}
              {capturePending || captureSeconds !== null
                ? <button type="button" className="button secondary capture-button" onClick={cancelCapture}>
                    {capturePending ? 'Cancelar espera' : captureSeconds === 0 ? 'Cancelar grabación' : `Cancelar captura (${captureSeconds})`}
                  </button>
                : <button type="button" className="button primary capture-button" onClick={requestCapture} disabled={!selectedSign || saving}>
                    {saving ? 'Guardando…' : 'Capturar en 3 segundos'}
                  </button>}
            </> : <div className="empty-library">Crea una etiqueta para comenzar a guardar ejemplos.</div>}
          </div>
        </div>
        <div className="sign-list-wrap">
          <div className="list-heading"><h3>Señas guardadas</h3><span>{signs.length}</span></div>
          {signs.length ? <ul className="sign-list">{signs.map((sign) => <li key={sign.id}>
            <div><strong>{sign.label}</strong><span>Dirá: {sign.utterance}</span></div>
            <span className="count-badge">{sampleCounts.get(sign.id) ?? 0} ejemplos</span>
            <button className="text-button danger-text" onClick={() => void removeSign(sign)} disabled={captureSeconds !== null || saving}>Eliminar</button>
          </li>)}</ul> : <p className="empty-list">Todavía no hay señas. Crea la primera arriba.</p>}
        </div>
      </section>}

      <footer className="footer-note"><span>La cámara y los puntos de la mano se procesan en esta página. No se guardan videos.</span><span>SeñaVoz SV · 0.1</span></footer>
      {notice && <div className="toast" role="status"><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Cerrar aviso">×</button></div>}
    </main>
  );
}
