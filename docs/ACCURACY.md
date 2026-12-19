# Accuracy Measurements

## Status

A measured baseline cannot be claimed until at least 30 golden clips are added and hypotheses are generated. The initial harness execution on 2026-12-19 found 0 clips, so all baseline rates are unavailable (`N/A`), not zero.

## Baseline

| Config | Clips | WER | CER | English accuracy | Canonical spelling | Missing words | Extra words |
|---|---:|---:|---:|---:|---:|---:|---:|
| current | 0 | N/A | N/A | N/A | N/A | N/A | N/A |

## Configuration comparison

No variants are recommended yet. Add human references and hypotheses before comparing configurations or providers. The existing pipeline remains the only implemented baseline.

## Measurement assets

Use `eval/README.md` for clip/reference format. Run:

```powershell
npm run eval -- --config baseline
```

Results are written to `eval/results/` with per-clip and overall metrics.
