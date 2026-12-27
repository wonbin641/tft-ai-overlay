# istanisavljevic/placement-study

- **URL**: https://github.com/istanisavljevic/placement-study
- **카테고리**: simulator_ml_analytics
- **설명**: Compare two Teamfight Tactics policies across 1,792 paired simulations. Explore the matchmaker, recorded replays and regression tests in Python.
- **스타 / 포크**: ★ 0 / 🍴 0
- **언어 / 라이선스**: Python / -
- **최근 푸시**: 2026-12-21
- **세트 19 직접 언급**: 아니오
- **루트 구조**: .gitattributes, .gitignore, ENGINEERING.md, README.md, REPRODUCTION.md, analyze.py, counts.json, matching.py, pairs.csv, placement.svg, routes.csv, routes.py, schedule.py, test_analysis.py, test_counterexamples.py, test_matching.py, test_routes.py, validation.json

---

# TFTModel · How much can one player change?

Eight players share a market. If I buy the last copy of a unit, the other seven can’t buy it. How far can one player climb by changing what to buy and when to spend?

Against the same seven simulated opponents, the trained policy finished first **1,070 times**. The starting policy won **338**. Both played the same 448 held-out scenarios under four related combat models.

| Result across 1,792 pairs | Starting policy | Trained policy |
| --- | ---: | ---: |
| First place | 18.9% | **59.7%** |
| Top four | 63.8% | **91.9%** |
| Mean placement | 3.739 | **1.936** |

These are results inside a frozen simulation. The public code reproduces the analysis from recorded ranks and runs a standalone matchmaker. The full simulator, training environment and game assets stay private.

**Start with the code** · [Opponent scheduler](matching.py#L77) · [Two counterexamples](ENGINEERING.md) · [Regression tests](test_counterexamples.py) · [Checkpoint selection](analyze.py#L63)

## A bug in three seats

With three players left, seat 1 had just faced seat 2. The old scout crossed seat 2 off the list for the next fight. Then seat 1 fought a copy of seat 2.

The fix computes the possible matchups for the whole lobby, then accounts for who can own a copied board. The forecast and the draw share the same list of possible schedules. [See the two draws](ENGINEERING.md) or [read the regression test](test_counterexamples.py#L38).

## Run it

Python 3.12 or newer, standard library only. From this directory run

```sh
python -m unittest -v test_counterexamples
python schedule.py --seed 19
python analyze.py
python routes.py BXB --lobby 2
python -m unittest -q
```

The [scheduler](schedule.py) prints the available opponents and the actual draw. Use `--json` on the analysis or replay command for full precision.

## Why generation 48 beat generation 64

The last checkpoint had the best **average** result. Its worst combat model did worse than the earlier checkpoint's worst model. That difference mattered because a policy could learn a quirk of the fight estimator.

| Generation | Mean gain on validation | Smallest gain across models |
| ---: | ---: | ---: |
| 16 | 1.674 | 1.354 |
| 32 | 1.924 | 1.677 |
| **48** | **1.938** | **1.844** |
| 64 | 1.966 | 1.771 |

[The selection rule](analyze.py#L63) maximizes the smallest gain across the four models. Ties go to higher mean gain, then earlier training. The [selection test](test_analysis.py#L47) checks the disagreement between the two rankings. Confirmation used new scenarios after selecting generation 48.

Across the held-out pairs, the trained strategy improved **1,245** times, tied **406** times and lost ground **141** times. The mean gain was **1.803 places**, with a 95% world-level bootstrap interval of **1.660–1.944**. The four estimators share a baseline, so they could all miss the same real-game behavior.

![Simulated finishes before and after training](placement.svg)

[Model-by-model results and reproduction notes](REPRODUCTION.md) · [Paired ranks](pairs.csv) · [Validation means](validation.json)

## One lobby can give a bad tip

In a separate replay, try three choices. **B** saves gold, **S** refreshes the shop and **X** buys experience.

| In lobby 02 | Final place |
| --- | ---: |
| `python routes.py BSX` | 6 |
| `python routes.py BXB` | 1 |
| Adaptive policy | 4 |

That single lobby makes the difference look huge. The [replay tool](routes.py) also compares each fixed sequence with the adaptive policy across all 96 lobbies. Even BXB, the winner in lobby 02, finished ahead in just 15 of 96. It tied in 59 and finished behind in 22. Its mean finish was 2.000 against the adaptive policy’s 1.833. All [27 sequences](routes.csv) and their controls are separate from the 1,792-pair study.

## My role

I designed the simulator’s architecture and experimental methodology, wrote simulation code, investigated failure cases, and validated the results.
