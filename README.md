# CaptionForge

CaptionForge is a Next.js caption generation application for Hinglish, Roman Urdu, Urdu script, Hindi, Punjabi, and English. It processes media in the browser with FFmpeg.wasm and sends 30–45 second audio chunks to serverless provider APIs.

## Setup

```bash
npm install
cp .env.example .env.local
npm run db:generate
npm run dev
```

Open `http://localhost:3000`. The upload page is `/upload`; the admin login is `/admin/login`.

## Environment

- `GROQ_API_KEY`: Groq API key.
- `GROQ_STT_MODEL`: default `whisper-large-v3-turbo`.
- `GROQ_LLM_MODEL`: default `llama-3.3-70b-versatile`.
- `ADMIN_EMAIL` and `ADMIN_PASSWORD`: first-run admin credentials.
- `SESSION_SECRET`: random secret for signed sessions.
- `ENCRYPTION_KEY`: base64url encoding of exactly 32 bytes.
- `DATABASE_URL`: local SQLite file URL.
- `FREE_MODE=true`: free limits; set `false` for paid mode.

Generate a 32-byte key:

```powershell
[Convert]::ToBase64String([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).Replace('+','-').Replace('/','_').TrimEnd('=')
```

Create a Groq key at https://console.groq.com/keys. Official models are `whisper-large-v3-turbo`, `whisper-large-v3`, `llama-3.3-70b-versatile`, and newer OpenAI-compatible models may be selected dynamically in the admin dashboard.

## Architecture

- Next.js App Router, React, Tailwind CSS
- SQLite + Drizzle locally; provider and project abstractions can switch to Turso/Supabase
- Browser FFmpeg.wasm for mono 16 kHz extraction, chunking, ASS burn-in, and MP4 export
- Groq transcription and LLM providers plus an OpenAI-compatible provider interface
- AES-256-GCM encrypted provider API keys
- Chunk overlap merging and LLM JSON post-processing

## Admin

Admin provider controls are available at `/admin` after signing in. `/admin/login` uses the first-run `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables.

## Scripts

```bash
npm run test
npm run lint
npm run build
npm run db:generate
npm run db:studio
npm run eval:wer -- --reference scripts/eval/samples/hinglish/reference.srt --hypothesis scripts/eval/samples/hinglish/hypothesis.srt
```

## Deployment

Deploy to Vercel, set the environment variables, and use a hosted SQLite-compatible database. `/data/captionforge.db` is suitable for local development only because serverless filesystems are ephemeral.

For a paid provider, add an OpenAI-compatible provider in `/admin` with its base URL, model name, and API key. No application code change is required for providers implementing transcription and chat-completions endpoints.

## Known limitations

- SQLite is local-first; Vercel should use Turso or another hosted database adapter.
- The browser pipeline depends on FFmpeg.wasm CDN availability.
- MP4 burn-in can consume substantial browser memory for files above 500 MB.
- Provider CRUD and usage charts are designed for extension; the bundled dashboard seeds Groq defaults and exposes core controls.
