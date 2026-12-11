# AZ pyramida

Vědomostní hra ve stylu AZ-kvízu České televize. Sedmiřadá pyramida, 28 polí
označených písmeny, otázky generuje Claude podle témat, tematického směru
a obtížnosti, kterou si hráči zvolí před startem.

## Rychlý start

```bash
npm install
npm start
# → http://localhost:3000
```

Bez API klíče je hra plně hratelná — jede ze zabudované banky otázek.
Pro generované otázky nastavte klíč:

```bash
cp .env.example .env
# do .env doplňte ANTHROPIC_API_KEY=sk-ant-...
npm start
```

Klíč lze předat i proměnnou prostředí: `ANTHROPIC_API_KEY=sk-ant-... npm start`.

## Pravidla

| | |
|---|---|
| **Deska** | 28 polí v 7 řadách, každé nese písmeno. Odpověď na otázku daného pole tímto písmenem začíná. Pole **★** je žolík — odpověď může začínat jakkoli. |
| **Tah** | Hráč si vybere volné nebo propadlé pole a dostane otázku. |
| **Správně** | Pole je jeho. |
| **Špatně** | Pole propadne (zčerná). Získá ho kdokoli další, kdo na něj odpoví správně — dostane přitom **jinou otázku**. |
| **Střídání** | Tah jde na dalšího hráče po každé odpovědi, správné i špatné. |
| **Výhra** | Souvislá skupina vlastních polí, která se dotýká **všech tří stran** trojúhelníku — levé, pravé i spodní. |
| **Patová situace** | Když cestu nemůže dokončit nikdo, vyhrává hráč s více poli. |

Vrchol pyramidy je rohem levé i pravé strany zároveň — dotýká se tedy obou.

## Generování otázek

Před každou partií se pošle jeden požadavek na Claude API (model `claude-opus-5`,
strukturovaný výstup podle JSON schématu). Vzniká **56 otázek** — dvě ke každému
poli, aby propadlé pole dostalo napodruhé novou otázku.

Do promptu vstupuje:

- **Témata** — vybraná z nabídky 42 okruhů, nebo náhodně vylosovaná
- **Tematický směr** — popkultura, akademické, ryze české, retro…
- **Obtížnost 1–10** — od „obecně známé věci ze základní školy" po „obskurní detaily"
- **Doplňující pokyn** — volný text od hráčů
- **Písmena polí** — v pořadí, v jakém se rozmístila po pyramidě

Každá vrácená otázka projde kontrolou na serveru: musí mít neprázdné znění,
odpověď začínající správným písmenem, čtyři varianty obsahující správnou
odpověď a nesmí duplikovat odpověď jiné otázky. Co neprojde, se nahradí
otázkou ze zabudované banky a hra o tom hráče informuje.

Kontrola písmen počítá s češtinou: **Írán** patří pod I (délka samohlásky
písmeno nemění), ale **Chile** patří pod CH a nikdy ne pod C, a háčky se
neslučují — **Šanghaj** není pod S.

## Nastavení hry

- 2 nebo 3 hráči, kdokoli z nich může být počítač (tři úrovně síly)
- odpovídání výběrem ze 4 možností, nebo otevřeným psaním
- otevřené odpovědi se porovnávají bez diakritiky a s tolerancí k překlepům;
  sporný případ jde uznat tlačítkem **Přesto uznat**
- časový limit na otázku 20/30/45 s nebo bez limitu
- klávesy **A–D** volí odpověď, **Enter** posouvá na další tah

Počítačový protihráč vybírá pole podle odhadu, kolik polí mu ještě chybí
k propojení tří stran (aproximace Steinerova stromu o třech terminálech),
a zároveň se snaží držet soupeře co nejdál od jeho vlastní cesty.

## Struktura

```
server.js                  HTTP server bez závislostí (statika + API)
lib/generator.js           volání Claude API, prompt, validace otázek
lib/fallback.js            výběr ze zabudované banky
lib/letters.js             rozložení písmen, shoda odpovědi s písmenem
lib/themes.js              nabídka témat a tematických směrů
data/fallback-questions.json  56 otázek pro režim bez API klíče
public/pyramid.js          herní logika (sousedství, výhra, patová situace)
public/app.js              UI, průběh hry, počítačový protihráč
public/styles.css          vizuál
test/logic.test.mjs        testy herní logiky a banky otázek
```

## API

| Endpoint | Popis |
|---|---|
| `GET /api/config` | seznam témat, směrů, dostupnost API klíče a herního kódu |
| `GET /api/board` | rozdá 28 písmen po pyramidě |
| `GET /api/random-themes` | vylosuje čtyři témata |
| `POST /api/questions` | `{ themes, direction, difficulty, note, letters, code }` → `{ letters, questions, source, reason }` |

`source` je `ai` nebo `fallback`; `reason` vysvětluje, proč se sáhlo do banky.

Prohlížeč si o otázky neříká najednou, ale **po dávkách po čtyřech písmenech** —
sedm paralelních požadavků místo jednoho. Jedna serverless funkce by 56 otázek
v časovém limitu nestihla. Každá dávka navíc dostane témata pootočená, aby se
jednotlivé části desky netrefovaly do stejných otázek.

## Nasazení

Běží na Vercelu: statické soubory z `public/`, endpointy jako funkce v `api/`.
`server.js` zůstává pro lokální vývoj — obě cesty volají stejný kód v `lib/`.

Proměnné prostředí:

| Proměnná | Význam |
|---|---|
| `ANTHROPIC_API_KEY` | bez ní se hraje ze zabudované banky |
| `GAME_CODE` | nepovinná pojistka — s ní se bez správného kódu negenerují otázky |

> Na veřejné adrese s API klíčem může kredit protáčet kdokoli, kdo zná odkaz.
> `GAME_CODE` je proti tomu minimální ochrana; hra se na kód zeptá jen tam, kde
> je nastavený, a zapamatuje si ho v prohlížeči.


## Testy

```bash
npm test
```

Pokrývají geometrii pyramidy, detekci výhry a patové situace, shodu odpovědi
s písmenem a úplnost záložní banky. Součástí je i 200 náhodně odehraných
partií — kontrola, že hra vždy skončí a že vítězná cesta opravdu spojuje
všechny tři strany.

## Úpravy

- **Jiná písmena na polích** — `lib/letters.js`, pole `BOARD_LETTERS` (musí mít 28 položek)
- **Vlastní témata** — `lib/themes.js`
- **Jiný model nebo effort** — `lib/generator.js`, konstanta `MODEL` a `output_config`
- **Víc otázek na pole** — `VARIANTS_PER_FIELD` v `lib/generator.js`
- **Barvy hráčů** — proměnné `--p1`, `--p2`, `--p3` v `public/styles.css`
