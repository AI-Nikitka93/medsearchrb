# MedsearchRB Mini App

Telegram Mini App для поиска врачей Минска. Приложение работает как статический Next.js export: свежий (до 24 часов) snapshot обслуживает поиск без нагрузки на API, а при устаревшем или недоступном snapshot приложение сначала пробует Worker API и сохраняет snapshot как резерв при сбое API.

## Production

- Host: `https://ai-nikitka93.github.io/medsearchrb/`
- API fallback: `https://medsearchrb-api.aiartnikitka93.workers.dev`
- Snapshot files: `public/data/catalog*.json`, `public/data/catalog-list*.json`, `public/data/catalog-overview*.json`, `public/data/promotions*.json`

## Local commands

```bash
npm ci
npm run lint
npm run build
npm run dev
```

`npm run build` сначала выполняет `scripts/generate-catalog-snapshot.mjs`, поэтому для свежего snapshot нужны `TURSO_DATABASE_URL` и `TURSO_AUTH_TOKEN` в корневом `.env.local`, `.env` или `.env.txt`.

## Base path

По умолчанию production-сборка рассчитана на корень домена Pages. Если нужен GitHub Pages-style subpath, задайте `NEXT_PUBLIC_BASE_PATH`, например:

```bash
NEXT_PUBLIC_BASE_PATH=/medsearchrb npm run build
```
