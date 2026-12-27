# moreda-a/tft-simulator

- **URL**: https://github.com/moreda-a/tft-simulator
- **카테고리**: simulator_ml_analytics
- **설명**: Python combat simulations and item comparisons for Teamfight Tactics.
- **스타 / 포크**: ★ 0 / 🍴 0
- **언어 / 라이선스**: JavaScript / -
- **최근 푸시**: 2026-12-26
- **세트 19 직접 언급**: 예
- **루트 구조**: README.md, atlas.cjs, audit_atlas.cjs, build_site.py, 📁 data, 📁 downloads, import_academy.py, import_data.py, rank.py, 📁 results, simulator.py, 📁 tests, 📁 web

---

# TFT simulator

Patch 19.2b snapshot from the Set 19 workbook. The importer accepts a JSON array of four row-major value ranges, in order: Calc data A24:AK118, Calc data A2:Q21, the Ionic Spark row of Comps 19 (A:CD), and Champion roster A1:G95. Run `python import_data.py ranges.json data/19.2b`. Only game data is exported. Null stats represent missing measurements.

Board reference: https://tftacademy.com/tierlist/comps/set-19-ionic-spark

## Run a fight

Python 3.10+ with no third-party packages.

```sh
python simulator.py "Guinsoo's Rageblade" "Last Whisper" "Infinity Edge" --trace
python -m unittest discover -s tests
```

The default fight uses two-star Jinx, 7 Ionic Spark, 2 Hitmaker and a single tank with 100 armor. Jinx is the Big Shot. The 7% attack-speed letters stack every four seconds. Her personalized 25% AD gift arrives at second 12. Gift order depends on relative item counts; use the Fight parameters to change it. There are no permanent consumables, augments, incoming damage, deaths, movement or crowd control. Gwen maintains burn on the target, so a second burn earns zero incremental damage. The board has no external Sunder in the default case.

The model uses star-specific unbuffed missile damage (45/68/350 physical from AD and 6/9/30 physical from AP) scaled by the respective stat modifiers. Basic attacks use 55 base AD with star multipliers. Crits use their expected value. Flail stacks and Nashor's bonus mana use expected crit procs; close build comparisons can change in a real fight. The first missile fires after 0.56 s; the remaining impacts are spread uniformly to 2.24 s. This spacing is a modeling assumption. Mana unlocks at 2.22 s. Jinx initially winds up for 16% of an attack period and needs 24% of a period after the hit before casting.

`calculator_items.json` preserves the workbook snapshot. `items.json` supplies the patch-specific offensive stats for the 35 fixed-recipe completed items. Survival-only effects have no damage value in this backline scenario. The randomized three-slot Thief's Gloves, artifacts, emblems, radiant items, and support items are outside the search.

### Mechanics references

- [Jinx stats, spell and traits](https://tft.tools/info/units/da_jinx19)
- [Attack-speed missile scaling](https://tft.ninja/sets/19/units/jinx)
- [Cast and lock durations](https://tftflow.com/champions/set19/jinx)
- [Attack and effect timings](https://tftraits.com/champions/jinx/)
- [Ionic Spark gift targeting](https://tftips.app/en/traits/19_ionicspark)
- [Patch 19.2b item stats and effects](https://www.littlebuddybot.com/en/19.2b/set/)

## Rank item builds

```sh
python rank.py --top 3
python rank.py --slots 3 --require "Guinsoo's Rageblade" --distinct
python rank.py --seconds 30 --armor 120 --sunder
python rank.py --non-tank --armor 40 --gift 4
```

The search independently scores all 35 singles, 630 pairs and 7,770 triples when repeats are enabled. Repeated items share debuffs; the search treats repeated copies as equipable and does not enforce component inventory. Use `--distinct` for three different items. The event clock advances to attack, mana, missile and buff boundaries. Damage stops exactly at the requested time. Crit chance over 100% is modeled as extra crit damage at 1:1.

### Two-star Jinx against a 100-armor tank

| Slots | Highest modeled 20-second DPS | DPS |
|---|---|---:|
| 1 | Deathblade | 219.85 |
| 2 | Deathblade + Giant Slayer | 320.80 |
| 3 | Deathblade + Giant Slayer + Guinsoo's Rageblade | 466.75 |

The guide build, Guinsoo's Rageblade + Last Whisper + Infinity Edge, deals 433.32 DPS in the same fight. Last Whisper also helps allied physical carries; the objective here scores only Jinx. The strongest three-distinct-item alternative to the winner is Giant Slayer + Guinsoo's Rageblade + Last Whisper (453.74 DPS).

At 10 seconds the best triple is Deathblade + Giant Slayer + Last Whisper. At 30 seconds Rageblade wins as a single item. Those time cutoffs change how many attacks and missiles land. The target has unlimited health so overkill never removes it from the test. The scores are comparative simulations, not observed match statistics. Close differences depend on attack timing, crits, gift order and item-effect assumptions.

[Baseline rankings](results/baseline.csv) · [Distinct items](results/distinct.csv) · [10 seconds](results/ten_seconds.csv) · [30 seconds](results/thirty_seconds.csv) · [Allied Sunder](results/allied_sunder.csv) · [40-armor non-tank](results/backline.csv)

## Jinx Item Lab

Run `python build_site.py` with Python 3.10+ and open `dist/index.html` in a browser. The generated page works offline and can be served by any static host. Rebuild after changing simulator logic or item data.

Select a tank, backliner, or mid-fight target switch. Open Fight assumptions to set battle length (1–120 seconds), armor, star level, gift time, Big Shot, and allied Sunder. Apply settings to recalculate while keeping item locks. The Ability and Base stats panels track the selected star level. The browser scores builds locally with the event engine in web/combat.js. Run the tests with Node available to compare the browser calculations against the Python simulator.

The offline page embeds a Jinx portrait from Riot Data Dragon and Set 19 item icons from the Little Buddy Bot set reference. The icon strip follows the alphabetically sorted 19.2b item names.

Red Buff and Morellonomicon refresh one 1%-max-HP true-damage Burn on attack or missile impact. The simulator assumes full one-second ticks starting a second after application. A target switch retires the tank and its Burn. Permanent allied Burn removes incremental item Burn credit. Max HP sets tick size, while armor and durability mitigate physical damage. The geared Shyvana preset uses calculated pre-transform maximum HP and 19% durability from two Spirit Visages. Sunfire proximity, Wound value, healing, shields, and automatic target deaths are outside the backline DPS model. Unit and stat art comes from the Little Buddy Bot Set 19 reference.

### Vayne Graves

Select **Vayne · Vayne Graves** or open the calculator with `?carry=vayne`. The preset uses TFT Academy’s main level-eight board and its three recommended items. The preset enables **Include Trickshot bounce** by default (Gnar and Vayne). Disable it for primary-target DPS, or pass `--no-ricochet` in Python. Combined DPS includes a 22% ricochet to a second identical target, excluding secondary item procs. Graves and Infernal Idol damage are outside Vayne’s personal DPS. Run `python rank.py --carry vayne --distinct` for the Python ranking.

Darkest Hour replaces the next three attack hits with physical damage plus target-max-HP true damage. The model treats the empowered physical packet as an ability for Precision, blocks mana from all three empowered attacks, and assumes item regeneration also pauses until the third hit lands. It approximates the cast duration with inverse attack speed bounded below at 0.26s and uses the shared windup approximation. These are modeling assumptions. See [the board](https://tftacademy.com/tierlist/comps/set-19-vayne-graves) and [the ability and timings](https://tftflow.com/champions/set19/vayne).

## Comp atlas

The 19.2b home page groups the 40 comps visible on TFT Academy’s tier page. The guide feed also contains 17 other boards. Search covers all 57, and related guides are linked as board tabs. The selected carry defaults to the featured item holder; the Rock Idol, AP Juggs (Kayle) and Dig On This Jazz pages open on an itemized damage dealer. Each page also offers other itemized carries from its final board.

Build with `python build_site.py`. Keep `index.html`, `carry.html` and `rank-worker.js` together. Existing Jinx and Vayne links still open their detailed calculators. All scoring runs in the browser. From a checkout with Node installed, the following reproduces the atlas ranking for an Academy board.

```sh
node atlas.cjs set-19-samira-qiyana DA_Qiyana19 3 20 2
node tests/test_atlas.cjs
node audit_atlas.cjs
```

The last command refreshes the four three-item scenarios for every selectable carry. Rebuild the site afterward. The “Within 5% of Academy” filter compares the default three-item DPS winner with the guide's three items. “Review first” includes hero kits, incomplete trios, gaps of 20% or more, and cases where every alternate scenario changed the winner. Rankings use completed items plus compulsory board emblems. Defensive value, target deaths, utility and artifacts can change actual placement.

Board, unit and scaling data live in `data/19.2b/academy.json`. To import another snapshot of this set, run `python import_academy.py PATH` with lxml installed. The directory layout is described at the top of the importer. Refresh the portrait strip if champion IDs change. The source snapshot comes from TFT Academy's guide feed and guide tabs; unit stats and scaling come from TFT Tools, with Riot patch overrides. The general model has distinct kits, role mana, board breakpoints, and a 0.1-second combat clock. Timing, AoE coverage and item effects are approximations. The established Jinx/Ionic and Vayne/Graves pages retain their event engine. Hero and specialist mechanics that need in-game confirmation are called out on their pages.

[Academy tier list](https://tftacademy.com/tierlist/comps) · [Unit data](https://tft.tools/info/units) · [Trait data](https://tft.tools/info/traits) · [Riot 19.2 notes](https://teamfighttactics.leagueoflegends.com/en-us/news/game-updates/teamfight-tactics-patch-19-2/)
