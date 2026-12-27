# Kaddourb/boussole-tft

- **URL**: https://github.com/Kaddourb/boussole-tft
- **카테고리**: ai_coach_overlay
- **설명**: Aide au choix de compo sur Teamfight Tactics. Projet de fan, non affilié à Riot Games.
- **스타 / 포크**: ★ 0 / 🍴 0
- **언어 / 라이선스**: Python / -
- **최근 푸시**: 2026-12-25
- **세트 19 직접 언급**: 아니오
- **루트 구조**: 📁 .github, .gitignore, README.md, 📁 outils, 📁 site

---

# Boussole TFT

Deux versions d'un petit outil d'aide au choix de compo sur Teamfight Tactics.
Il ne lit pas le jeu : on entre ses unités à la main.

- `site/` : les pages publiées (`3/` et `2/`, avec le sélecteur `versions.*`)
- La version 3 construit ses propres compos à partir des résultats de parties
- `outils/` : collecte quotidienne des données et import depuis les versions locales
- `.github/workflows/site.yml` : mise à jour et publication automatiques

Sources : MetaTFT, TFTAcademy, OP.GG. Projet de fan, non affilié à Riot Games ni à ces sites.
Teamfight Tactics et ses images appartiennent à Riot Games, Inc.
