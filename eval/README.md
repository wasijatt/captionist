# Captionist Golden Evaluation Set

Add 30+ clips of 20–60 seconds to `eval/clips/` and matching references to `eval/ref/`. Include varied speakers, noise levels, English-heavy mixes, names, numbers, and Hindi/Urdu code-switching.

## File format

- Audio: `eval/clips/<id>.wav`, `.flac`, or `.mp4`
- Reference: `eval/refs/<id>.json`
- Hypothesis for the current harness: `eval/clips/<id>.hypothesis.txt`

Reference JSON:

```json
{
  "text": "Aaj main office ja raha hoon, meeting at 3 PM.",
  "language": "hinglish",
  "wordTimestamps": [
    { "text": "Aaj", "start": 0.0, "end": 0.35 }
  ],
  "notes": "Human-corrected canonical spelling"
}
```

Supported language values: `hinglish` and `roman-urdu`.

Run:

```powershell
npm run eval -- --config baseline
```

Results are saved to `eval/results/<date>-<config>.json`. The harness currently reports WER, CER, English-word accuracy, canonical-spelling rate, missing-word rate, and extra-word rate. It skips clips without both a reference and `.hypothesis.txt` file.
