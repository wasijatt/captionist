# Whisper Fine-Tuning for Hinglish and Roman Urdu

Do not start fine-tuning until there are 10–50 hours of verified, consented audio pairs.

## Dataset

- Export audio chunks and exact user-corrected text as JSONL plus `.wav` files.
- Keep native audio, timestamps, speaker/language labels, and canonical spelling.
- Split 80/10/10 by speaker and clip, not randomly, to test generalization.
- Keep a locked golden set outside training and run WER/CER/canonical metrics after every checkpoint.

## LoRA starting point

- Use Whisper large-v3 or a compatible Whisper-family checkpoint only if the deployment/license permits it.
- Train Hindi/Roman Hinglish and Roman Urdu separately or in a multi-task model, with language tags.
- Recommended starting values: 16–32 rank LoRA, bf16/fp16, 8–16 second chunks, low learning rate, and early stopping on a held-out code-mixed set.
- Monitor hallucination, English-word preservation, missing words, and canonical spelling in addition to WER.

## Deployment

- Deploy the adapted model behind the existing `SpeechToTextProvider` interface.
- Add provider-level routing only if it wins the golden-set comparison without increasing missing/extra-word rates.
- Keep Groq Whisper as fallback and preserve rate-limit/backoff behavior.
