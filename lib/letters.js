// Pyramida má 7 řad, celkem 28 polí (1+2+3+4+5+6+7).
//
// V AZ-kvízu odpověď vždy začíná na písmeno, kterým je pole označené.
// Použitelných počátečních písmen má čeština 27 (Q, W, X a Y vynecháváme,
// protože na ně prakticky nejde tvořit odpovědi) – 28. pole je "žolík" (★),
// kde odpověď může začínat jakkoli.
//
// Chcete jiné rozdělení? Stačí přepsat tohle pole – musí mít přesně 28 položek.

export const WILDCARD = '★';

export const BOARD_LETTERS = [
  'A', 'B', 'C', 'Č', 'D', 'E', 'F', 'G', 'H', 'CH',
  'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'R', 'Ř',
  'S', 'Š', 'T', 'U', 'V', 'Z', 'Ž', WILDCARD,
];

export const ROWS = 7;
export const CELL_COUNT = (ROWS * (ROWS + 1)) / 2; // 28

if (BOARD_LETTERS.length !== CELL_COUNT) {
  throw new Error(`BOARD_LETTERS musí mít ${CELL_COUNT} položek, má ${BOARD_LETTERS.length}`);
}

// Délka samohlásky písmeno nemění – „Írán" patří pod I, „Ávalon" pod A.
// Háčky naopak samostatná písmena jsou (Č, Ř, Š, Ž) a nesmí se slučovat.
const LONG_VOWELS = { Á: 'A', É: 'E', Ě: 'E', Í: 'I', Ó: 'O', Ú: 'U', Ů: 'U', Ý: 'Y' };

/**
 * Začíná odpověď na dané písmeno pole?
 * Řeší dvojhlásku CH (a hlídá, aby „Chile" neprošlo pod písmenem C)
 * i délku samohlásek.
 */
export function answerMatchesLetter(answer, letter) {
  if (letter === WILDCARD) return true;
  const upper = String(answer ?? '').trim().toLocaleUpperCase('cs-CZ');
  if (!upper) return false;
  const normalized = [...upper].map((ch) => LONG_VOWELS[ch] ?? ch).join('');
  const target = String(letter).toLocaleUpperCase('cs-CZ');

  if (target === 'CH') return normalized.startsWith('CH');
  if (target === 'C') return normalized.startsWith('C') && !normalized.startsWith('CH');
  return normalized.startsWith(target);
}

/** Náhodné rozmístění písmen po pyramidě (pole indexů 0..27). */
export function shuffledLetters() {
  const letters = [...BOARD_LETTERS];
  for (let i = letters.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  return letters;
}

const KNOWN = new Set(BOARD_LETTERS);

/**
 * Ověří písmena přicházející od klienta. Generování běží po dávkách, takže
 * prohlížeč posílá vždy jen výsek desky – musí ale jít o známá písmena
 * a rozumný počet, ať se z endpointu nedá udělat libovolně velký požadavek.
 */
export function sanitizeLetters(input, max = 8) {
  if (!Array.isArray(input) || !input.length) {
    throw new Error('Chybí písmena polí.');
  }
  const letters = input.map((l) => String(l));
  if (letters.length > max) {
    throw new Error(`Najednou lze zadat nejvýš ${max} písmen.`);
  }
  const unknown = letters.find((l) => !KNOWN.has(l));
  if (unknown) throw new Error(`Neznámé písmeno pole: ${unknown}`);
  return letters;
}
