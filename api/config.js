// Serverless varianta /api/config pro Vercel.
// Lokálně tytéž endpointy obsluhuje server.js.
import { THEMES, DIRECTIONS } from '../lib/themes.js';
import { CELL_COUNT } from '../lib/letters.js';

export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    themes: THEMES,
    directions: DIRECTIONS,
    hasApiKey: Boolean(process.env.ANTHROPIC_API_KEY),
    requiresCode: Boolean(process.env.GAME_CODE?.trim()),
    cellCount: CELL_COUNT,
  });
}
