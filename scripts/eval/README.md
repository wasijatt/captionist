# CaptionForge evaluation set

Place human-reference caption files and matching audio under `scripts/eval/samples/hinglish`, `roman-urdu`, `urdu-script`, `hindi`, or `english`.

For each sample, provide:
- `sample.wav` or `.flac` (audio)
- `reference.srt` (human-corrected captions)
- optional `metadata.json` with provider, prompt, and model values

Run `npm run eval:wer -- --sample scripts/eval/samples/hinglish/example.wav --reference scripts/eval/samples/hinglish/reference.srt`.

The script reports word error rate, substitutions, insertions, and deletions.
