import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WILDCARD } from './letters.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const BANK = JSON.parse(fs.readFileSync(path.join(here, '..', 'data', 'fallback-questions.json'), 'utf8'));

function byLetter(list) {
  const map = new Map();
  for (const q of list) {
    if (!map.has(q.letter)) map.set(q.letter, []);
    map.get(q.letter).push(q);
  }
  return map;
}

const EASY = byLetter(BANK.easy);
const HARD = byLetter(BANK.hard);
const WILD = [...BANK.wild];

function pick(arr, used) {
  const fresh = arr.filter((q) => !used.has(q.question));
  const pool = fresh.length ? fresh : arr;
  return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Sestaví sadu otázek ze zabudované banky – používá se, když není k dispozici
 * API klíč nebo když generování přes Claude selže.
 *
 * @param {string[]} sequence písmena v pořadí, v jakém se otázky očekávají
 *                            (každé pole potřebuje dvě varianty)
 * @param {number} difficulty 1–10
 * @returns {object[]} otázky ve stejném pořadí jako sequence
 */
export function fallbackQuestions(sequence, difficulty) {
  const primary = difficulty <= 5 ? EASY : HARD;
  const secondary = difficulty <= 5 ? HARD : EASY;
  const used = new Set();

  return sequence.map((letter) => {
    let source;
    if (letter === WILDCARD) {
      source = WILD;
    } else {
      // Banka drží pro každé písmeno lehčí i těžší variantu – zadaná obtížnost
      // určuje jen pořadí, ve kterém se sahá po první z nich.
      source = [...(primary.get(letter) ?? []), ...(secondary.get(letter) ?? [])];
      if (!source.length) source = WILD;
    }
    const q = pick(source, used);
    used.add(q.question);
    return { ...q, letter, accept: q.accept ?? [] };
  });
}
