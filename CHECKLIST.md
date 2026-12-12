# CaptionForge delivery checklist

## Completed
- [x] Next.js App Router + TypeScript + Tailwind project
- [x] SQLite/Drizzle foundation and environment template
- [x] Groq speech-to-text and LLM provider classes
- [x] OpenAI-compatible provider extension point
- [x] Chunk transcription and LLM post-processing API routes
- [x] Browser FFmpeg audio preparation and fixed overlapping chunks
- [x] Chunk overlap merge and caption re-segmenting utilities
- [x] Landing, upload, language/script selectors, glossary, and processing progress
- [x] Synced media preview shell and editable caption list
- [x] SRT, VTT, TXT, and ASS exports
- [x] Browser MP4 burn-in export with 500 MB warning
- [x] AES-256-GCM API key encryption implementation
- [x] Argon2 password verification and secure HTTP-only session cookies
- [x] First-run admin seeding and protected admin dashboard
- [x] Provider, plan, usage, jobs, and settings dashboard sections
- [x] Unit tests for formats, merge logic, fallback, and encryption
- [x] WER evaluation CLI scaffold and sample README
- [x] Security headers and Zod input validation
- [x] Responsive UI and dark/light theme support
- [x] Deployment and provider switching documentation

## Known limitations
- SQLite must be switched to Turso or an adapter-backed hosted database for Vercel production.
- The MP4 burn-in feature is browser-memory constrained for very large videos.
- Audio silence detection is planned as an enhancement; chunking currently uses fixed 45-second windows with overlap.
- Provider dashboard edits need CSRF finalization before public multi-user deployment.
- Split/merge editor commands, project persistence, charts, and live provider rotation remain production extension points.
- The WER CLI computes Levenshtein edit distance; it does not yet transcribe audio automatically.
