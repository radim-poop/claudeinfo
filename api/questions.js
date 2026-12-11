import { generateQuestions } from '../lib/generator.js';
import { sanitizeLetters } from '../lib/letters.js';

// Volitelná pojistka: když je na nasazení nastavená proměnná GAME_CODE,
// bez správného kódu se otázky negenerují. Smysl to dává hlavně ve chvíli,
// kdy je na veřejné adrese API klíč – jinak může kredit protáčet kdokoli.
const GAME_CODE = process.env.GAME_CODE?.trim();

function validate(body) {
  const themes = Array.isArray(body?.themes)
    ? body.themes.map((t) => String(t).slice(0, 60)).filter(Boolean).slice(0, 8)
    : [];
  if (!themes.length) throw new Error('Vyberte alespoň jedno téma.');
  return {
    themes,
    letters: sanitizeLetters(body.letters),
    difficulty: Math.min(10, Math.max(1, Math.round(Number(body.difficulty) || 5))),
    direction: String(body.direction ?? 'Vyvážený mix').slice(0, 120),
    note: String(body.note ?? '').slice(0, 400).trim(),
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Nepodporovaná metoda.' });
    return;
  }
  try {
    // Vercel JSON tělo parsuje sám, ale při jiném Content-Type přijde řetězec.
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body ?? {});

    if (GAME_CODE && String(body.code ?? '').trim() !== GAME_CODE) {
      res.status(401).json({ error: 'Neplatný herní kód.' });
      return;
    }

    const params = validate(body);
    const result = await generateQuestions(params);
    res.status(200).json({
      source: result.source,
      reason: result.reason ?? null,
      questions: result.questions,
      letters: params.letters,
    });
  } catch (err) {
    res.status(400).json({ error: err.message ?? 'Neznámá chyba.' });
  }
}
