# Language selection and Roman-script bug trace

## Trace of the current flow

1. **UI state and request:** [app/upload/page.tsx](../app/upload/page.tsx#L95-L101) initializes the input language to `roman-urdu` and output script to `roman-urdu`. The source-language selector uses `handleLanguageChange()` to update the source and usually select a matching output script ([app/upload/page.tsx](../app/upload/page.tsx#L162-L165)); the output-script selector can still be changed independently ([app/upload/page.tsx](../app/upload/page.tsx#L909-L920)). There is no `en` default overriding the selected choice.
2. **Every audio chunk:** [app/upload/page.tsx](../app/upload/page.tsx#L384-L439) sends `inputLanguage`, offset, glossary, temperature, and comparison choice to `/api/transcribe` for each chunk. Recovery chunks call the same helper ([app/upload/page.tsx](../app/upload/page.tsx#L564-L580)). The output script is only sent later to post-processing, not the transcription request.
3. **Transcription API:** [app/api/transcribe/route.ts](../app/api/transcribe/route.ts#L8-L29) validates source-language IDs. It calls the provider's `/audio/transcriptions` endpoint through [lib/providers/groq.ts](../lib/providers/groq.ts#L18-L31), not `/audio/translations`. The route maps Roman Urdu/Urdu to `ur`, Hinglish/Hindi to `hi`, Punjabi to `pa`, and English to `en` ([lib/captions/prompt.ts](../lib/captions/prompt.ts#L3-L9), [app/api/transcribe/route.ts](../app/api/transcribe/route.ts#L143-L158)). Whisper is conditioned with a language-style sample, glossary, and prior chunk text ([lib/captions/prompt.ts](../lib/captions/prompt.ts#L11-L42)); temperature is passed through from the client (normally zero).
4. **Prompt selection:** [app/api/postprocess/route.ts](../app/api/postprocess/route.ts#L42-L60) chooses a prompt using output script plus some source-language special cases. It has no english.md fallback for Roman Urdu/Hinglish today, but this dispatch is a local conditional rather than a checked shared lookup. An unknown ID is rejected by the request schema; a missing prompt file fails the request.
5. **LLM instructions:** The post-process route calls the LLM for all non-empty output, including Roman Urdu and Hinglish ([app/upload/page.tsx](../app/upload/page.tsx#L601-L625), [app/api/postprocess/route.ts](app/api/postprocess/route.ts#L67-L94)). The existing Roman Urdu and Hinglish prompts ask for script conversion and preserving English words ([prompts/roman-urdu.md](../prompts/roman-urdu.md#L1-L13), [prompts/hinglish.md](../prompts/hinglish.md#L1-L14)); they do not call a translation endpoint.
6. **Validation gap / root cause:** [lib/captions/postprocess.ts](../lib/captions/postprocess.ts#L39-L113) checks IDs, timestamps, and approximate word count only. Structurally valid English can pass those checks; structurally invalid output is silently replaced with the raw ASR segment. It does not check the desired script or whether a Roman Urdu/Hinglish segment is actually English. This is the primary root cause: language/script correctness is prompt-only, with no output guarantee layer. The transcription request also does not receive the selected output script, so it cannot distinguish a transcription from an explicitly requested English translation.
7. **Caching:** No transcription/post-processing result cache or cache-key implementation was found in the route, client, or provider flow. If caching is added later, both source language and output script must be part of its key.
8. **Preview/export:** Post-processed segments are stored in the same client state used by the editor and export paths, so the main issue is incorrect text entering that shared segment state, not independent language conversion in the renderers ([app/upload/page.tsx](../app/upload/page.tsx#L624-L625), [app/upload/page.tsx](../app/upload/page.tsx#L649-L778)).

## Fix plan

- Centralize source-language and output-format metadata and use strict lookup (unknown IDs throw; no default prompt).
- Pass output format to each transcription request. Use transcription for source-language output, and reserve the translation endpoint for the explicit English-translation selection.
- Keep Roman Urdu/Hinglish as transliteration prompts, then validate script and language. Retry bad Roman output once; if still bad, use deterministic Urdu/Devanagari-to-Latin transliteration and mark it for review rather than silently reverting to English/raw source text.
- Report the configured/actual Whisper language, output label, and model in the UI.
- Add lookup, prompt, validation, mocked-provider integration, and language-error evaluation coverage.

## Changes made

- Added the shared source/output metadata in [lib/languages.ts](../lib/languages.ts); UI selectors/defaults, transcription language codes, output rendering metadata, and API routes now look up this config and explicitly reject unknown IDs.
- The upload page passes `outputScript` with every normal and recovery chunk. The transcription route uses `/audio/transcriptions` for normal captioning and selects `/audio/translations` only for explicit English translation. It fixes Whisper temperature at zero and reports the actual language/model/output label to the UI.
- The prompt loader has no English fallback and reports missing configured prompt files by name. Roman Urdu/Hinglish prompt headers now prohibit translation and both include 20+ source-script examples plus five explicitly wrong English translations.
- Post-processing now checks Roman-only script and English-function-word dominance, retries once with a stricter instruction, and falls back to deterministic Urdu/Devanagari transliteration marked `needsReview`. Structural failures no longer silently return an unmarked raw batch. Word-count validation is strict ±15%, including short captions.
- Added tests for strict lookups, prompt loading, script/language detection, fallback, word-count checks, and mocked transcription/translation route behavior in [tests/language.test.ts](../tests/language.test.ts). Evaluation can report wrong-language percentage by language from [scripts/eval/wer.ts](../scripts/eval/wer.ts).

## Verification

- TypeScript check passed (`npx tsc --noEmit`).
- Test suite passed: 37 tests across 6 files with the installed Vitest binary.
- Targeted lint passed for the changed language pipeline and test files. The full upload-page lint still has an existing `react-hooks/set-state-in-effect` issue in the template-loading effect; that unrelated behavior was not changed.
- No result cache exists in the inspected request path, so there is no stale-English cache key to invalidate.
- Real one-minute Urdu/Hinglish audio and MP4 parity could not be exercised without an audio fixture and live provider credentials. The app marks deterministic fallback segments for review; character mapping is a safeguard, not a substitute for human review or LLM transliteration quality.

## Post-process HTTP 500 follow-up

The provider's exact upstream status cannot be determined from the reported access log alone (the request log omitted the response body). The route previously converted two failed LLM attempts—such as rate limiting, provider errors, or unusable JSON—into a thrown error and HTTP 500. It now returns source-preserving, rule-based Roman fallback segments marked `needsReview`, together with a visible `warnings` message containing the captured provider/validation reason. Unexpected route errors are also logged with `[CaptionForge][postprocess]` for diagnosis. A mocked 429 integration test covers this path.
