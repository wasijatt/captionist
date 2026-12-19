# CaptionForge evaluation set

See `../../eval/README.md` for the canonical golden-set layout.

The harness supports:

```powershell
npm run eval -- --config baseline
npm run eval:wer -- --reference reference.srt --hypothesis hypothesis.srt --normalize roman-urdu
```

Golden clips belong under `eval/clips/` and human references under `eval/refs/`.
