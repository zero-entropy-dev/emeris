# {{PROJECT_TITLE}}

An Emeris framework project — TypeScript, browser canvas, the world as source of truth.

This is a **blank** starter: engine spine plus a minimal world (not the Demo Meadow). A few landmarks and wanderers prove the loop works — replace them with your game. Begin with [`ENGINE.md`](ENGINE.md).

## Run

```bash
npm install
npm run dev
```

Use the URL printed at startup or **Run and Debug → Run project**. The title, key and port live in `.emeris/project.json`. Keep the key stable for the same player profile.

Headless: `npm run smoke`

| Key | Action |
|-----|--------|
| Space | Cycle style |
| P / R | Snapshot / restore |
| N | New seed |

## Docs

Architecture: [`ENGINE.md`](ENGINE.md)
