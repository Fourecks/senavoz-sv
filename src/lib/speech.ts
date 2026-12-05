const spanishLetterNames: Readonly<Record<string, string>> = {
  a: 'a',
  b: 'be',
  c: 'ce',
  d: 'de',
  e: 'e',
  f: 'efe',
  g: 'ge',
  h: 'hache',
  i: 'i',
  j: 'jota',
  k: 'ka',
  l: 'ele',
  m: 'eme',
  n: 'ene',
  ñ: 'eñe',
  o: 'o',
  p: 'pe',
  q: 'cu',
  r: 'erre',
  s: 'ese',
  t: 'te',
  u: 'u',
  v: 'uve',
  w: 'doble u',
  x: 'equis',
  y: 'ye',
  z: 'zeta',
};

export function formatSpeechText(text: string): string {
  const letter = text.trim().toLowerCase();
  // Send the letter name so the voice does not announce its capitalization.
  return Object.hasOwn(spanishLetterNames, letter) ? spanishLetterNames[letter] : text;
}
