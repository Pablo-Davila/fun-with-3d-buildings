# Adding computer vision

Today a scene is built from Jev's text answers and then only rendered. Adding vision means analysing the rendered image and feeding what it measures back into the scene, so the system checks its own picture:

```
text → Jev → scene settings → render ──┐
                ▲                      │  analyse the image
                └──── adjust ──────────┘  (ID masks, saliency, histograms, CLIP)
```

## Options

| # | Idea | Vision technique | Replaces |
|---|---|---|---|
| 1 | Choose the camera from renders | Render 4–8 candidate views offscreen; score each by the main subject's visible area (ID mask), cropping at the frame edge, occlusion, saliency and placement | Hand-tuned framing rules; would catch the hidden and cropped-subject bugs automatically |
| 2 | Text–image match | CLIP similarity between the page text and the rendered frame, used to pick between candidate scenes or settings | Judging scenes by eye |
| 3 | Automatic exposure (removed 2026-12-04: it lifted dark scenes such as forest floors too much; each mood's own exposure is used) | Centre-weighted log-average luminance of the frame, exposure moved toward each light preset's `meter` (as a camera does) | Per-scene brightness tuning of the presets |
| 4 | Evaluation | CLIP score and VQA checks ("is there a fox?", "is it snowing?") over a fixed test set | Anecdotal screenshots |
| 5 | Missing assets | Single-image-to-3D (e.g. TripoSR) for things the catalog lacks | The "not in the model library yet" note |

## Recommended first step: camera from renders (1) with evaluation (4)

1. After the cast and place are set, generate candidate cameras from Jev's shot and side answers (its top choices plus small variations).
2. Render each candidate at low resolution offscreen, with an ID pass that colours each subject by id.
3. Score each frame: share of the main subject visible and uncropped, other subjects visible, nothing large between camera and subject, subject near a thirds line.
4. Use the best-scoring camera; keep Jev's choice when the scores are close.

This fits the project's rule that code renders answers rather than choosing content: Jev still chooses the shot, and vision only checks that the chosen shot actually shows it.

## Evaluation

- **Test set:** about 30 pages with expected outcomes (for example "sand" has no background models, "a camel" shows the missing-model note, "a brown horse" has no rain).
- **Metrics:** CLIP text–image score per page; VQA accuracy on yes/no questions about each page; for the camera, main-subject visibility from the ID pass.
- **Runs:** before and after each change, so the report has numbers instead of screenshots.
- CLIP can run on the Node server or in the browser (transformers.js), so it costs no Jev credit.

## Open questions

- Does Jev (TypeSafe) accept images? If so, it could judge renders directly instead of CLIP.
- How many offscreen renders per page fit in the time budget (a page currently draws in about 0.5 s)?
- Which of these does the report need most: a better system (1, 3) or measured results (4)?
