// Nabídka témat pro generátor otázek. Uživatel si může vybrat ručně,
// nebo si nechat vylosovat náhodnou trojici/pětici.

export const THEMES = [
  'Dějiny Česka',
  'Světové dějiny',
  'Zeměpis světa',
  'Zeměpis Česka',
  'Vesmír a astronomie',
  'Fyzika',
  'Chemie',
  'Biologie a příroda',
  'Lidské tělo a medicína',
  'Matematika a čísla',
  'Česká literatura',
  'Světová literatura',
  'Film a seriály',
  'Hudba klasická',
  'Hudba populární',
  'Výtvarné umění',
  'Architektura',
  'Divadlo',
  'Fotbal',
  'Hokej',
  'Olympijské hry',
  'Sport obecně',
  'Gastronomie a nápoje',
  'Technika a vynálezy',
  'Počítače a internet',
  'Doprava a letectví',
  'Mytologie a báje',
  'Náboženství',
  'Filozofie',
  'Jazyk a etymologie',
  'Politika a instituce',
  'Ekonomie a peníze',
  'Móda a design',
  'Hrady a zámky',
  'Rostliny a houby',
  'Zvířata',
  'Počasí a klima',
  'Moře a oceány',
  'Videohry',
  'Komiks a fantasy',
  'Reklama a značky',
  'Kuriozity a rekordy',
];

// Volitelné zaměření – "tematický směr", kterým se má sada otázek nést.
export const DIRECTIONS = [
  { id: 'mix', label: 'Vyvážený mix', hint: 'Klasický televizní mix napříč obory.' },
  { id: 'popkultura', label: 'Popkultura', hint: 'Film, hudba, seriály, internet, značky.' },
  { id: 'akademicke', label: 'Akademické', hint: 'Věda, dějiny, literatura, vážná témata.' },
  { id: 'ceske', label: 'Ryze české', hint: 'Vše se odehrává v českém kontextu.' },
  { id: 'svetove', label: 'Světové', hint: 'Mezinárodní přesah, minimum lokálních reálií.' },
  { id: 'prakticke', label: 'Praktické znalosti', hint: 'Věci z běžného života, domácnost, příroda, zdraví.' },
  { id: 'retro', label: 'Retro (20. století)', hint: 'Události, osobnosti a kultura 20. století.' },
  { id: 'soucasnost', label: 'Současnost', hint: 'Poslední dvě dekády.' },
];

export function randomThemes(n = 4) {
  const pool = [...THEMES];
  const out = [];
  while (out.length < n && pool.length) {
    out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  return out;
}
