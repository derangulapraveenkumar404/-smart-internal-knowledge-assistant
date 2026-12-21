# Missing: the Mobile Network Coverage / RSRP Machine Learning Project

## Status: BLOCKED — not uploaded

The task brief describes a Python ML project (≈18,048 rows; features `D3, HR, TILT, FQ, OBS`;
target `RSRP`; preprocessing, model comparison, coverage estimation, base-station placement,
Streamlit dashboard, CLI, experiment suite, tests, IEEE paper).

**None of it is present in this workspace.** The only uploaded artefact is
`DocuMind-render-ready.zip`, a Node.js/React RAG application that has no relationship to
the RSRP work (its test fixtures merely mention "RSRP" as sample text).

## Consequences

Nothing from Phase 7 (ML experiments) or Phase 8 (IEEE paper) could be executed:
no source, no dataset, no saved models, no prior results. Producing a paper or metrics now
would require inventing measurements, which the brief explicitly forbids.

## What is needed

Either one of:

1. **The project archive / folder** (`src/`, `data/`, `models/`, `tests/`, `app.py`, `main.py`, `requirements.txt`), or
2. **Just the dataset CSV** if the code lives elsewhere.

Minimum requirements to unblock the full pipeline:

| Item | Why |
|---|---|
| CSV with `D3, HR, TILT, FQ, OBS, RSRP` | Everything depends on it |
| Feature semantics (`D3` = distance? `HR` = height? `OBS` = obstruction flag?) | To avoid misinterpreting columns |
| Confirmation whether any GPS / site / route / timestamp columns exist in the original source | Determines whether *any* spatial validation claim is legitimate |

## Ready-to-run plan once uploaded

1. Audit: leakage (IQR/quantile fit before split), weak-signal filtering, duplicate feature
   combinations, row-order dependence, artifact/result mismatch, provenance hashes.
2. Pipeline: train-only preprocessing, seed control, filtered vs unfiltered ablation.
3. Models: Dummy, Linear, Tree, KNN, SVR, RF, ExtraTrees, GB, HistGB, XGBoost +
   **classical path-loss baselines** (free-space, Okumura–Hata, COST-231) — these are
   mandatory given that `D3` is likely distance.
4. Uncertainty: residual-bootstrap, quantile regression and split-conformal on a separate
   calibration split; report interval coverage, width and calibration error.
5. Placement: random / top-K / greedy / greedy+swap / probabilistic / scenario-based
   risk-sensitive, with optimization scenarios separated from evaluation scenarios and the
   selected sites assessed for stability across seeds.
6. Experiments, figures, tests, then the IEEE paper using only measured values, with
   simulated placement results labelled as simulated.
