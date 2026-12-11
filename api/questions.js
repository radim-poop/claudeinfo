import { generateQuestions } from '../lib/generator.js';
import { shuffledLetters } from '../lib/letters.js';

function validate(body) {
  const themes = Array.isArray(body?.themes)
    ? body.themes.map((t) => String(t).slice(0, 60)).filter(Boolean).slice(0, 8)
    : [];
  if (!themes.length) throw new Error('Vyberte alespoň jedno téma.');
  return {
    themes,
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
    const params = validate(body);
    const letters = shuffledLetters();
    const result = await generateQuestions({ ...params, letters });
    res.status(200).json({
      source: result.source,
      reason: result.reason ?? null,
      questions: result.questions,
      letters,
    });
  } catch (err) {
    res.status(400).json({ error: err.message ?? 'Neznámá chyba.' });
  }
}
