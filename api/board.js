import { shuffledLetters } from '../lib/letters.js';

// Rozdá písmena po pyramidě. Prohlížeč si pak o otázky řekne po dávkách,
// aby se každé volání vešlo do časového limitu serverless funkce.
export default function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ letters: shuffledLetters() });
}
