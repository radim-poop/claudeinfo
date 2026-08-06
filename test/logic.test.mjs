import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CELLS, ROWS, coords, indexOf, NEIGHBORS, SIDES,
  SIDE_LEFT, SIDE_RIGHT, SIDE_BOTTOM,
  winningComponent, canStillWin, stepsToWin,
} from '../public/pyramid.js';
import { shuffledLetters, BOARD_LETTERS, WILDCARD, answerMatchesLetter } from '../lib/letters.js';
import { fallbackQuestions } from '../lib/fallback.js';

test('pyramida má 28 polí v 7 řadách', () => {
  assert.equal(ROWS, 7);
  assert.equal(CELLS, 28);
  for (let idx = 0; idx < CELLS; idx++) {
    const { r, i } = coords(idx);
    assert.equal(indexOf(r, i), idx);
    assert.ok(i <= r);
  }
});

test('sousedství je symetrické a má správné počty', () => {
  for (let a = 0; a < CELLS; a++) {
    for (const b of NEIGHBORS[a]) {
      assert.ok(NEIGHBORS[b].includes(a), `${a} a ${b} nejsou vzájemní sousedé`);
    }
  }
  assert.equal(NEIGHBORS[0].length, 2);             // vrchol
  assert.equal(NEIGHBORS[indexOf(6, 0)].length, 2); // levý dolní roh
  assert.equal(NEIGHBORS[indexOf(6, 6)].length, 2); // pravý dolní roh
  assert.equal(NEIGHBORS[indexOf(3, 1)].length, 6); // vnitřní pole
  assert.equal(NEIGHBORS[indexOf(6, 3)].length, 4); // vnitřek spodní řady
});

test('strany trojúhelníku sedí', () => {
  assert.equal(SIDES[0], SIDE_LEFT | SIDE_RIGHT);                    // vrchol
  assert.equal(SIDES[indexOf(6, 0)], SIDE_LEFT | SIDE_BOTTOM);
  assert.equal(SIDES[indexOf(6, 6)], SIDE_RIGHT | SIDE_BOTTOM);
  assert.equal(SIDES[indexOf(6, 3)], SIDE_BOTTOM);
  assert.equal(SIDES[indexOf(3, 1)], 0);                             // vnitřní pole
});

test('celá levá hrana vyhrává – vrchol je roh levé i pravé strany', () => {
  const own = new Set([0, 1, 3, 6, 10, 15, 21]);
  assert.ok(winningComponent((i) => own.has(i)));
});

test('levá hrana bez vrcholu nevyhrává', () => {
  // Chybí pole 0, tedy jediný dotyk s pravou stranou.
  const own = new Set([1, 3, 6, 10, 15, 21]);
  assert.equal(winningComponent((i) => own.has(i)), null);
});

test('vítězná cesta se pozná – spodní řada spojuje všechny tři strany', () => {
  const bottom = [21, 22, 23, 24, 25, 26, 27];
  const own = new Set(bottom);
  const path = winningComponent((i) => own.has(i));
  assert.ok(path, 'spodní řada musí být vítězná (dotýká se levé, pravé i spodní strany)');
  assert.equal(path.length, 7);
});

test('nesouvislá pole nevyhrávají', () => {
  const own = new Set([indexOf(6, 0), indexOf(6, 6)]); // rohy bez spojení
  assert.equal(winningComponent((i) => own.has(i)), null);
});

test('vrchol + obě dolní pole vlevo tvoří cestu jen když jsou souvislá', () => {
  // Levá hrana + jedno pole vpravo dole => spojí levou, spodní i pravou stranu.
  const own = new Set([0, 1, 3, 6, 10, 15, 21, 22, 23, 24, 25, 26, 27]);
  assert.ok(winningComponent((i) => own.has(i)));
});

test('stepsToWin: hotová cesta má 0, prázdná deska 7', () => {
  const bottom = new Set([21, 22, 23, 24, 25, 26, 27]);
  assert.equal(stepsToWin((i) => bottom.has(i), () => true), 0);
  // Z prázdné desky je nejlevnější cesta spodní řada – sedm polí.
  assert.equal(stepsToWin(() => false, () => true), 7);
});

test('canStillWin pozná zablokovaného hráče', () => {
  // Soupeř drží celou spodní řadu i obě hrany – nikudy se neprojde.
  const blocked = new Set([
    0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27,
  ]);
  assert.equal(canStillWin(() => false, (i) => !blocked.has(i)), false);
  assert.equal(stepsToWin(() => false, (i) => !blocked.has(i)), Infinity);
});

test('shoda odpovědi s písmenem řeší délku samohlásek i dvojhlásku CH', () => {
  assert.ok(answerMatchesLetter('Írán', 'I'));
  assert.ok(answerMatchesLetter('Átrium', 'A'));
  assert.ok(answerMatchesLetter('Chile', 'CH'));
  assert.ok(answerMatchesLetter('chobotnice', 'CH'));
  assert.equal(answerMatchesLetter('Chile', 'C'), false, 'CH není C');
  assert.ok(answerMatchesLetter('Curych', 'C'));
  assert.equal(answerMatchesLetter('Sněžka', 'Š'), false, 'háček se neslučuje');
  assert.equal(answerMatchesLetter('Šanghaj', 'S'), false);
  assert.ok(answerMatchesLetter('cokoli', WILDCARD), 'žolík bere vše');
  assert.equal(answerMatchesLetter('', 'A'), false);
});

test('rozmístění písmen dá 28 unikátních polí včetně žolíku', () => {
  const letters = shuffledLetters();
  assert.equal(letters.length, 28);
  assert.deepEqual([...letters].sort(), [...BOARD_LETTERS].sort());
  assert.ok(letters.includes(WILDCARD));
});

test('záložní banka pokryje dvě otázky na každé pole', () => {
  const letters = shuffledLetters();
  const sequence = letters.flatMap((l) => [l, l]);
  for (const difficulty of [2, 8]) {
    const questions = fallbackQuestions(sequence, difficulty);
    assert.equal(questions.length, 56);
    questions.forEach((q, i) => {
      assert.equal(q.letter, sequence[i]);
      assert.ok(q.question && q.answer, 'otázka i odpověď musí být vyplněné');
      assert.equal(q.options.length, 4);
      assert.ok(q.options.includes(q.answer), `varianty musí obsahovat odpověď: ${q.answer}`);
      assert.ok(
        answerMatchesLetter(q.answer, q.letter),
        `odpověď „${q.answer}" musí začínat na ${q.letter}`,
      );
    });
    // Dvě otázky ke stejnému poli se nesmí opakovat.
    for (let i = 0; i < questions.length; i += 2) {
      assert.notEqual(questions[i].question, questions[i + 1].question);
    }
  }
});

test('náhodné partie vždy skončí a vítěz má platnou cestu', () => {
  const FREE = -1;
  const DEAD = -2;
  for (let seedRun = 0; seedRun < 200; seedRun++) {
    const owner = new Array(CELLS).fill(FREE);
    let turn = 0;
    let winner = null;
    let moves = 0;

    while (moves < 500) {
      const free = [];
      for (let i = 0; i < CELLS; i++) if (owner[i] < 0) free.push(i);
      if (!free.length) break;

      const cell = free[Math.floor(Math.random() * free.length)];
      owner[cell] = Math.random() < 0.65 ? turn : DEAD;
      moves++;

      const path = winningComponent((i) => owner[i] === turn);
      if (path) {
        winner = turn;
        let mask = 0;
        for (const c of path) mask |= SIDES[c];
        assert.equal(mask & (SIDE_LEFT | SIDE_RIGHT | SIDE_BOTTOM), SIDE_LEFT | SIDE_RIGHT | SIDE_BOTTOM);
        break;
      }
      const stuck = [0, 1].every(
        (p) => !canStillWin((i) => owner[i] === p, (i) => owner[i] < 0),
      );
      if (stuck) break;
      turn = 1 - turn;
    }
    assert.ok(moves < 500, 'partie se nesmí zacyklit');
    if (winner === null) {
      // Když nikdo nevyhrál, nesmí mít vítěznou cestu ani jeden hráč.
      assert.equal(winningComponent((i) => owner[i] === 0), null);
      assert.equal(winningComponent((i) => owner[i] === 1), null);
    }
  }
});
