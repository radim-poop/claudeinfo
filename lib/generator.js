import { WILDCARD, answerMatchesLetter } from './letters.js';
import { fallbackQuestions } from './fallback.js';

const MODEL = 'claude-opus-5';

// Ke každému poli potřebujeme dvě otázky: druhá se použije, když pole propadne
// (odpověděl na něj někdo špatně) a sáhne po něm další hráč.
const VARIANTS_PER_FIELD = 2;

const QUESTION_SCHEMA = {
  type: 'object',
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          letter: { type: 'string', description: 'Písmeno pole, na které odpověď začíná (★ = libovolné).' },
          topic: { type: 'string', description: 'Téma otázky – jedno ze zadaných.' },
          question: { type: 'string', description: 'Znění otázky, jedna věta česky.' },
          answer: { type: 'string', description: 'Správná odpověď, 1–3 slova.' },
          accept: {
            type: 'array',
            items: { type: 'string' },
            description: 'Další tvary odpovědi, které se mají uznat.',
          },
          options: {
            type: 'array',
            items: { type: 'string' },
            description: 'Přesně 4 varianty, jedna z nich doslova shodná s answer.',
          },
          explanation: { type: 'string', description: 'Jedna krátká doplňující věta.' },
        },
        required: ['letter', 'topic', 'question', 'answer', 'accept', 'options', 'explanation'],
        additionalProperties: false,
      },
    },
  },
  required: ['questions'],
  additionalProperties: false,
};

const SYSTEM_PROMPT = `Jsi autor otázek pro českou televizní vědomostní soutěž ve stylu AZ-kvízu.
Píšeš výhradně česky, pro české publikum. Otázky jsou věcně přesné, ověřitelné
a mají jedinou nespornou odpověď. Nikdy si nevymýšlíš fakta – když si nejsi
jistý, zvolíš raději jiné, bezpečně ověřitelné téma.`;

function difficultyBrief(d) {
  if (d <= 2) return 'velmi lehká – obecně známé věci na úrovni základní školy, odpoví skoro každý';
  if (d <= 4) return 'lehčí – běžný všeobecný přehled dospělého člověka';
  if (d <= 6) return 'střední – solidní přehled, část hráčů zaváhá';
  if (d <= 8) return 'těžká – vyžaduje hlubší zájem o obor, méně známá jména a detaily';
  return 'expertní – znalecká úroveň, obskurní detaily, správně odpoví jen málokdo';
}

function buildPrompt({ themes, direction, difficulty, letters, note }) {
  const total = letters.length * VARIANTS_PER_FIELD;
  const list = letters.map((l, i) => `${String(i + 1).padStart(2, ' ')}. ${l}`).join('\n');
  return `Vytvoř sadu ${total} otázek pro hru ve stylu AZ-kvízu.

## Zadání
- Témata, ze kterých čerpej: ${themes.join(', ')}
- Tematický směr: ${direction}
- Obtížnost: ${difficulty}/10 – ${difficultyBrief(difficulty)}${note ? `\n- Doplňující pokyn od hráčů: ${note}` : ''}

## Písmena polí
Pyramida má ${letters.length} polí označených těmito písmeny:

${list}

Ke každému písmenu vytvoř **${VARIANTS_PER_FIELD} různé otázky** (druhá se použije,
když na pole někdo odpoví špatně a sáhne po něm další hráč). Otázky vracej
v jednom poli "questions" seřazené po dvojicích: nejdřív obě otázky k prvnímu
písmenu, pak obě ke druhému a tak dál – celkem ${total} položek. Do pole "letter"
vždy zapiš písmeno, ke kterému otázka patří.

Odpověď MUSÍ začínat daným písmenem – u "CH" musí odpověď začínat dvojicí
písmen CH, u písmen s háčkem (Č, Ř, Š, Ž) musí odpověď začínat právě tím
písmenem s háčkem. U žolíku ★ může odpověď začínat jakkoli.

## Pravidla
1. Otázka je jedna věta. Žádné návodné formulace, žádná nápověda v otázce.
2. Odpověď je 1–3 slova: konkrétní jméno, název, pojem nebo číslo. Nikdy věta.
3. Odpověď ani její kořen se nesmí objevit v textu otázky.
4. Pole "options" má přesně 4 položky. Právě jedna je znak po znaku shodná
   s polem "answer". Zbylé tři jsou věrohodné a pokud možno začínají stejným
   písmenem, aby se nedaly uhodnout podle abecedy.
5. Do "accept" dej alternativní tvary, které se mají uznat (jiný pravopis,
   plné jméno, cizojazyčná varianta, číslo slovem i číslicí). Když žádné
   nejsou, dej prázdné pole.
6. "explanation" je jedna krátká věta se zajímavostí navíc.
7. Žádné dvě otázky v celé sadě se nesmí ptát na totéž ani mít stejnou odpověď –
   platí to i pro dvojici otázek u stejného písmene, ta musí být zřetelně jiná.
8. Rozlož témata rovnoměrně – z jednoho tématu nejvýš 5 otázek.
9. Obtížnost drž stejnou u všech otázek, ať hráči nedostanou nespravedlivý mix.`;
}

async function getClient() {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const mod = await import('@anthropic-ai/sdk');
    const Anthropic = mod.default ?? mod.Anthropic;
    return new Anthropic();
  } catch (err) {
    console.warn('[generator] @anthropic-ai/sdk není nainstalované:', err.message);
    return null;
  }
}

function shuffle(arr) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Ověří jednu vygenerovanou otázku; vrátí očištěnou verzi nebo null. */
function sanitizeOne(raw, letter) {
  if (!raw || typeof raw !== 'object') return null;
  const question = String(raw.question ?? '').trim();
  const answer = String(raw.answer ?? '').trim();
  if (question.length < 8 || !answer) return null;
  if (!answerMatchesLetter(answer, letter)) return null;

  let options = Array.isArray(raw.options)
    ? raw.options.map((o) => String(o).trim()).filter(Boolean)
    : [];
  options = [...new Set(options)];
  if (!options.some((o) => o.toLocaleLowerCase('cs-CZ') === answer.toLocaleLowerCase('cs-CZ'))) {
    options.unshift(answer);
  }
  if (options.length < 4) return null;
  options = options.slice(0, 4);
  if (!options.includes(answer)) options[0] = answer;

  const accept = Array.isArray(raw.accept)
    ? raw.accept.map((a) => String(a).trim()).filter(Boolean).slice(0, 6)
    : [];

  return {
    letter,
    topic: String(raw.topic ?? '').trim() || 'Všeobecné',
    question,
    answer,
    accept,
    options: shuffle(options),
    explanation: String(raw.explanation ?? '').trim(),
  };
}

/**
 * Vygeneruje sadu otázek. Když není klíč nebo volání selže, sáhne
 * do zabudované banky a vrátí source: 'fallback'.
 */
export async function generateQuestions({ themes, direction, difficulty, letters, note }) {
  // Očekávané pořadí otázek: dvě po sobě jdoucí pro každé pole.
  const sequence = letters.flatMap((l) => Array(VARIANTS_PER_FIELD).fill(l));
  const group = (flat) => letters.map((_, i) => flat.slice(i * VARIANTS_PER_FIELD, (i + 1) * VARIANTS_PER_FIELD));

  const client = await getClient();
  if (!client) {
    return {
      source: 'fallback',
      reason: process.env.ANTHROPIC_API_KEY
        ? 'Chybí balíček @anthropic-ai/sdk – spusťte npm install.'
        : 'Hraje se ze zabudované banky otázek. Nové otázky na míru umí Claude, potřebuje k tomu API klíč.',
      questions: group(fallbackQuestions(sequence, difficulty)),
    };
  }

  try {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 32000,
      system: SYSTEM_PROMPT,
      output_config: {
        effort: 'medium',
        format: { type: 'json_schema', schema: QUESTION_SCHEMA },
      },
      messages: [{ role: 'user', content: buildPrompt({ themes, direction, difficulty, letters, note }) }],
    });
    const message = await stream.finalMessage();

    if (message.stop_reason === 'refusal') {
      throw new Error('Model odmítl zadání' + (message.stop_details?.explanation ? `: ${message.stop_details.explanation}` : '.'));
    }

    const text = message.content.find((b) => b.type === 'text')?.text ?? '';
    const parsed = JSON.parse(text);
    const raw = Array.isArray(parsed.questions) ? parsed.questions : [];

    // Přiřazujeme podle pořadí; co nesedí, zkusíme dohledat podle písmene,
    // a co se nepovede vůbec, doplníme ze zabudované banky.
    const backup = fallbackQuestions(sequence, difficulty);
    const leftovers = new Map(); // písmeno -> nepoužité kandidáty z odpovědi modelu
    for (const q of raw) {
      const key = String(q?.letter ?? '');
      if (!leftovers.has(key)) leftovers.set(key, []);
      leftovers.get(key).push(q);
    }

    const seenAnswers = new Set();
    let repaired = 0;

    const flat = sequence.map((letter, i) => {
      const tryCandidates = [raw[i], ...(leftovers.get(letter) ?? [])];
      for (const cand of tryCandidates) {
        const clean = sanitizeOne(cand, letter);
        if (!clean) continue;
        const key = clean.answer.toLocaleLowerCase('cs-CZ');
        if (seenAnswers.has(key)) continue;
        seenAnswers.add(key);
        return clean;
      }
      repaired++;
      return backup[i];
    });

    return {
      source: repaired === sequence.length ? 'fallback' : 'ai',
      reason: repaired
        ? `${repaired} z ${sequence.length} otázek neprošlo kontrolou (špatné počáteční písmeno nebo duplicita) a bylo doplněno ze zabudované banky.`
        : null,
      usage: message.usage,
      questions: group(flat),
    };
  } catch (err) {
    console.error('[generator] generování selhalo:', err);
    // Do UI patří krátká věta, ne celé tělo odpovědi z API.
    const detail = err.status ? `API vrátilo ${err.status}` : String(err.message ?? err).slice(0, 120);
    return {
      source: 'fallback',
      reason: `Generování přes Claude selhalo (${detail}). Hraje se ze zabudované banky otázek.`,
      questions: group(fallbackQuestions(sequence, difficulty)),
    };
  }
}
