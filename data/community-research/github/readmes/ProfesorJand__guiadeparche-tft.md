# ProfesorJand/guiadeparche-tft

- **URL**: https://github.com/ProfesorJand/guiadeparche-tft
- **카테고리**: set19_data_meta
- **설명**: Guía de Teamfight Tactics, Builds y Meta Comps
- **스타 / 포크**: ★ 2 / 🍴 0
- **언어 / 라이선스**: JavaScript / -
- **최근 푸시**: 2026-12-21
- **세트 19 직접 언급**: 아니오
- **루트 구조**: 📁 .github, .gitignore, 📁 .vscode, CNAME, DB_AUTH_INSTRUCTIONS.md, GEMINI.md, README.md, astro.config.mjs, env.d.ts, package-lock.json, package.json, 📁 public, scrapeSpotify.js, scrapeSpotifyGlobal.js, 📁 scripts, spotify-data-global-music.json, spotify-data-global.json, spotify-data.json, 📁 src, thumbnail.png, tsconfig.json

---

# Astro Starter Kit: Basics

```sh
npm create astro@latest -- --template basics
```

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/withastro/astro/tree/latest/examples/basics)
[![Open with CodeSandbox](https://assets.codesandbox.io/github/button-edit-lime.svg)](https://codesandbox.io/p/sandbox/github/withastro/astro/tree/latest/examples/basics)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/withastro/astro?devcontainer_path=.devcontainer/basics/devcontainer.json)

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

![just-the-basics](https://github.com/withastro/astro/assets/2244813/a0a5533c-a856-4198-8470-2d67b1d7c554)

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
/
├── public/
│   └── favicon.svg
├── src/
│   ├── components/
│   │   └── Card.astro
│   ├── layouts/
│   │   └── Layout.astro
│   └── pages/
│       └── index.astro
└── package.json
```

Astro looks for `.astro` or `.md` files in the `src/pages/` directory. Each page is exposed as a route based on its file name.

There's nothing special about `src/components/`, but that's where we like to put any Astro/React/Vue/Svelte/Preact components.

Any static assets, like images, can be placed in the `public/` directory.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## 👀 Want to learn more?

Feel free to check [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).

npm run start
npx astro db push
npx astro db execute db/seed.ts --remote (para producción)
npx astro db execute db/seed.ts (para desarrollo)
actualizar pagina web
