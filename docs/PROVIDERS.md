# Speech Provider Notes

Checked 2026-12-19. Pricing and API details change; verify official pages before production use.

## Current routing

- Groq Whisper remains the fallback and baseline.
- Optional Deepgram and Sarvam implementations are present, but remain disabled unless environment keys are configured.

## Deepgram

Official docs: https://developers.deepgram.com/docs
Official pricing: https://deepgram.com/pricing

- Multilingual mode: use `language=multi` with the Nova-3 multilingual model for code-switching.
- Supports keyterm prompting through the API.
- Public pricing page currently advertises a $200 free starting credit and pay-as-you-go Nova-3 multilingual pre-recorded pricing. Exact account eligibility can change.
- This implementation uses pre-recorded REST and bills only through the user's account.

## Sarvam Saaras

Official docs: https://docs.sarvam.ai/api-reference-docs/audio/speech-to-text

- The provider implementation targets `saaras:v4`; `saaras:v3` remains a possible explicit model fallback only if the account exposes it.
- Official models support Indian-language transcription and code-mixed output modes. Enable exact output mode (`transcribe`, `verbatim`, `translit`, or `codemix`) only after confirming the account's current field names and response schema.
- REST requests are intended for short clips; chunks remain 15–25 seconds in Captionist.
- Pricing/free credits were not hardcoded because the accessible official pricing detail was not conclusive at the 2026-12-19 review.

## Environment variables

```env
DEEPGRAM_API_KEY=
SARVAM_API_KEY=
SARVAM_SAARAS_MODEL=saaras:v4
```

Do not route providers by key presence alone; route only providers with measured wins on the golden set.
