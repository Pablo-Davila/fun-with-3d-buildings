# Paint the albedo, spawn the detail, shoot closer

**Legend.** **(C)** = a cited source (paper, docs, code) states it. **(I)** = inferred by the research team or by me from cited facts. Research cut-off: 2026-11-20. Where the two earlier rounds of research disagree, the newer one (20 Nov) wins, and the notes for this round win over both.

**Terms used below.**

| Term | Plain meaning |
|---|---|
| **Gaussian / splat** | A Gaussian splat is a 3D scene made of millions of small, soft, coloured, semi-transparent ellipsoids ("Gaussians") fitted to photos. Each Gaussian has a position, size, rotation, opacity and colour. |
| **Albedo** | A surface's own paint colour with all lighting removed. |
| **Shading** | How much light reaches a spot: shadows, contact darkening, colour cast from the room. Roughly, photo colour = albedo × shading (+ shine). |
| **Normal** | The direction a surface faces at a point. Needed to lay a stamp flat on a surface. |
| **UV map** | A flattening of a 3D surface onto a 2D image so a texture can be painted on it. |
| **Decal** | An image (logo, sticker, text) stamped onto a surface. |
| **Re-optimisation** | Re-running the splat's training loop (hundreds to thousands of GPU gradient steps) so the Gaussians match edited target images. |
| **Densification** | The training step that splits or clones Gaussians where more detail is needed. If it stalls, large blurry Gaussians remain. |

## Big picture

Adobe's Project Deep Brush (MAX Sneaks, 11 Nov 2026) is a **2D-only research preview**: it splits one photo into albedo, shading and geometry, then paints on the albedo so paint keeps the photo's shadows and wraps around folds ([Adobe Labs](https://labs.adobe.com/sneaks/deep-brush)) **(C)**. Nothing does this live on a 3D capture today. The nearest research (Lanvin et al., I3D 2026) separates albedo and shading in a splat but **re-optimises after every edit and only edits flat surfaces** ([arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)) **(C)**. Browser splat editors (SuperSplat, Spark) only select and tint **(C)**. What you should build: offline, give every Gaussian an albedo and a stored shading value; live in the browser, a stroke rewrites albedo and multiplies the stored shading back in, which needs **no re-optimisation**. For sharp stamps, spawn small flat "child" Gaussians on the surface that copy the parent's shading. That exact combination was not found in any paper or product (Q1). Capture an **object in context** (a chair plus its floor) with close, sharp photos, and **train at full image resolution**: the most likely reason your lecture hall looked blurry is that the trainer silently shrank the photos to about 1600 px (Q2).

## Q1. Shading-copying stamp Gaussians: partly done, the exact combination not found

### Verdict: partially done

Your idea is: spawn small Gaussians on the surface under a stamp, give them the stamp's colour as albedo, copy the shading from the large Gaussian underneath ("the parent"), dim the parent, and do it live in a browser with no training. Every *piece* of that has appeared somewhere. **No work found does all of it together**, and no work found copies a parent Gaussian's shading into its children or explicitly dims the parent under a decal **(I, from the search below)**.

The research team scored the candidates against five criteria: (a) spawns new Gaussians locally without a full retrain, (b) places them on the surface, (c) gives them inherited or separately modelled shading, (d) dims or hides the parent, (e) runs live.

| Work | (a) Local spawn | (b) On surface | (c) Shading kept | (d) Parent dimmed | (e) Live | Source |
|---|---|---|---|---|---|---|
| **Lanvin et al.**, I3D 2026 | Yes, but then re-optimises | Yes, RANSAC proxy **plane** | Yes, via a separate shading Gaussian set | No | Interactive UI, offline optimisation | [arXiv](https://arxiv.org/html/2606.31637v1); [code](https://github.com/graphdeco-inria/intr_decomp_3dgs) |
| **GTAvatar**, Eurographics 2026 | No (edits a texture instead) | Yes, via a template mesh UV | Yes, via a shading model | n/a | Yes, >170 FPS | [arXiv](https://arxiv.org/html/2512.09162v1) |
| **SplatPainter** (Stanford + Adobe), ECCV 2026 | Yes, "doubling the number of Gaussians" locally | Not surface-constrained **(I)** | No | Not described | Yes, ~0.3 s per edit on A100 | [arXiv v2](https://arxiv.org/html/2512.05354v2) |
| **NVIDIA Splat Brushes**, SIGGRAPH 2025 | Yes, stamps captured splat chunks | Yes, along a surface spline | No (brush carries its own baked light) **(I)** | Unknown | Yes | [project](https://splatpainting.github.io) |
| **Splatshop**, HPG 2025 | No | No | No: painting "erases" shading | No | Yes | [TU Wien](https://www.cg.tuwien.ac.at/research/publications/2025/schuetz-2025-splatshop/); [Lanvin](https://arxiv.org/html/2606.31637) |
| **InstantSticker**, AAAI 2025 | n/a (mesh) | Yes, ARAP UV | Yes, optimised shadow factor | n/a | ~80 FPS after setup | [AAAI](https://ojs.aaai.org/index.php/AAAI/article/view/33119) |
| Texture-per-Gaussian methods (GStex, Texture-GS) | No (texture tiles inside Gaussians) | Yes | No: texture holds full appearance **(I)** | n/a | Yes, but must be trained with textures from the start | [GStex](https://arxiv.org/abs/2409.12954); [Texture-GS](https://arxiv.org/abs/2403.10050) |
| GaussianEditor / DGE | Densifies edited regions | No | No | No | No, 5–10 min per edit | [arXiv](https://arxiv.org/html/2311.14521v4) |

All rows **(C)** unless marked. Object-insertion methods (GraftRay, LightHarmony3D, TranSplat) handle lighting for *whole inserted objects*, not decal-scale children ([GraftRay](https://arxiv.org/abs/2610.37036); [TranSplat](https://arxiv.org/html/2503.22676v5)) **(C)**. Searches for "Gaussian decal", "sticker Gaussians", "text on Gaussian splats" and "logo insertion 3DGS" found nothing matching **(C, by absence)**.

### What Lanvin et al. actually do, read from the code

This is the closest work, so the details matter. The research team read the released code, and the coordinator re-checked the cloned repo on 2026-11-20 ([graphdeco-inria/intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs)) **(C)**:

| Step | Lanvin et al. (code) | Your design **(I)** |
|---|---|---|
| Find the surface | `fit_plane_ransac(points, n_iterations=100, threshold=0.01, ...)` (`gs_viewer/widgets/complex_edit.py:131`) fits one flat plane to Gaussian centres under the selection; the user can rotate or scale it | Local tangent plane per hit point, or a smoothed proxy surface; works on curved surfaces |
| How many children | `init_edition_gaussians(self, alpha_mask, frac_pixels: float = 0.4, ...)` (`gaussian_viewer.py:369`): a random **40%** of edited pixels. The paper says **20%** | One child per stamp texel (e.g. every 2–5 mm) |
| Child shape | **Isotropic** (round), size from nearest-neighbour distance, no rotation | **Flat** discs lying in the parent's tangent plane |
| Child colour | Starts **grey 0.5**, not the stamp colour | Starts **as the stamp colour** (the albedo) |
| Child shading | None of its own; the scene's **separate shading Gaussian set** supplies it at render time | **Copied from the parent**: shading = parent colour ÷ parent albedo |
| Parent | Not dimmed or pruned explicitly | Opacity reduced under opaque stamp pixels |
| Fitting | `reoptimize_merge_multiview` runs Adam over the **whole albedo set** for 1000 iterations by default (slider 1–10000), loss L1 + 0.2·DSSIM + 0.1·mean scale, in a background thread | None. Closed-form arithmetic, milliseconds |
| Where it runs | CUDA desktop viewer (PyOpenGL + imgui) | Browser |

The paper gives no per-edit timing. The only time stated is about 6 min to train the albedo field on an H100. The authors call their method "a practical solution for edits on planar surfaces" and leave non-planar proxies to future work ([arXiv](https://arxiv.org/html/2606.31637v1)) **(C)**. The code is under an Inria non-commercial research licence **(C)**.

### How to frame the novelty safely

The safe claim is narrow and concrete **(I)**:

> *To our knowledge, this is the first training-free, live, in-browser method that places surface-aligned child Gaussians under a stamp and gives each child the shading of the Gaussian it covers, on generic captured splats.*

Back it with three differences from Lanvin et al. that you can measure: **no re-optimisation** (milliseconds vs 1000 Adam iterations), **non-planar surfaces** (no RANSAC plane), and **per-parent shading inheritance** (no separately trained shading field).

Three risks to state openly **(I)**:

- **Lanvin's separate shading set already gives "the decal keeps the scene's lighting".** A reviewer could call per-parent copying an engineering variant. Your answer is speed, curved surfaces and the browser, not the lighting effect itself.
- **GTAvatar already does sharp decals with preserved lighting**, through textures rather than children. It needs a template mesh and is head-specific ([arXiv](https://arxiv.org/html/2512.09162v1)) **(C)**.
- **Search gaps.** The NVIDIA Splat Brushes PDF (32 MB) could not be parsed, so how it handles lighting mismatch is known only from the project page. SIGGRAPH Asia 2026 proceedings were not specifically searched. SplatPaint 1.0, a gated browser alpha that claims "paint, sculpt, relight", could not be checked ([splatpaint.app](https://splatpaint.app/)) **(C)**.

Say "to our knowledge", cite Lanvin et al. as the closest work, and run their released editor on your own capture as a baseline. That turns the novelty claim into a measured comparison.

### Design consequences worth knowing before you build

- **Children decouple stamp sharpness from capture sharpness, but not shadow sharpness.** A child's albedo can be as crisp as the stamp image. Its shading is copied from one parent, so a shadow edge running *through* a decal stays as soft as the original Gaussians. Better capture (Q2) is still what sharpens shadows **(I)**.
- **Sorting.** Splat renderers sort Gaussians by depth. Children lying exactly in the parent's plane can flicker against it; a tiny offset toward the viewer, or dimming the parent, avoids that **(I)**.
- **Parents are bigger than stamps.** A parent Gaussian can extend past the stamp's edge. Dimming it fully can open a hole around the decal; dim in proportion to how much of its footprint the stamp covers **(I)**.
- **Budget.** A 10 cm × 10 cm decal at 3 mm spacing is about 1,100 children; at 2 mm it is about 2,500. Spark's docs call updating thousands to tens of thousands of splats per call reasonable ([Spark](https://sparkjs.dev/docs/splat-mesh/)) **(C for Spark, I for the counts)**.

## Q2. Your lecture hall was most likely trained on downscaled photos

### Why room splats go soft up close, most likely cause first

**1. The trainer shrank your photos.** Both common open-source trainers downscale by default **(C)**:

- **nerfstudio** (splatfacto): if `downscale_factor` is not set, "images are chosen such that the max dimension is <1600px". It logs `Auto image downscale factor of <N>` at startup. Fix: `--downscale-factor 1` ([nerfstudio_dataparser.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/data/dataparsers/nerfstudio_dataparser.py)).
- **gsplat**'s example trainer defaults to `data_factor = 4`, i.e. quarter resolution. Fix: `--data_factor 1` ([simple_trainer.py](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/examples/simple_trainer.py)).
- **Postshot** has a "Limit Image Size" setting that downscales 3840×2160 to 1920×1080 at 1920 and "may lead to a loss in detail" ([Jawset docs](https://www.jawset.com/docs/d/Postshot+User+Guide/Interface/Training+Configuration)).

Splatfacto's `num_downscales=2` is different: it is only a coarse-to-fine warm-up and does not cap final resolution ([splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py)) **(C)**. With 4–6K source photos, a 1600 px or quarter-resolution run loses **2–4× in linear detail** before training even starts **(I)**.

**2. Too few pixels landed on the surface.** The camera was too far away, or the lens (ultrawide, 360 camera) was too wide. No trainer can recover detail that was never photographed **(I)**.

**3. Motion blur and drifting exposure.** "If the camera changes exposure every few frames, the trainer may bake the lighting change into Gaussians and produce flicker, color bands, or floaters" ([3dgsviewers](https://www.3dgsviewers.com/learn/guide/pipeline/capture)) **(C)**.

**4. Densification stalled.** Splatfacto caps the model at **1,000,000 Gaussians** by default and stops splitting at step 15,000 ([splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py)) **(C)**. A detailed room needs more. AbsGS showed that standard densification leaves large Gaussians unsplit in "over-reconstructed" regions, which renders blurry ([arXiv 2404.10484](https://arxiv.org/abs/2404.10484)) **(C)**.

**5. Pose errors.** A Metashape-posed dataset gave an "extremely blurry" splat even at full resolution, with pose conversion the suspected cause ([nerfstudio #3700](https://github.com/nerfstudio-project/nerfstudio/issues/3700)) **(C)**. Pose refinement is off by default in both splatfacto and gsplat **(C)**.

Anti-aliasing filters such as Mip-Splatting stop artefacts when you zoom past the training resolution, but they do it by blurring. They do not add detail ([Mip-Splatting](https://arxiv.org/pdf/2311.16493); [AA-2DGS](https://arxiv.org/pdf/2506.11252)) **(C)**.

### How much detail is possible: the 2–3 pixel rule

A splat cannot resolve detail finer than what the photos sampled. Mip-Splatting ties each Gaussian's maximum frequency to the input views' sampling rate ([arXiv](https://arxiv.org/pdf/2311.16493)) **(C)**. Sampling theory needs at least 2 pixels per cycle, so plan on **2–3 training pixels per smallest legible feature** **(I)**:

> **mm per pixel ≈ distance (mm) × 2·tan(HFOV/2) ÷ image width (px)**
> **smallest crisp feature ≈ 2–3 × mm per pixel**

(HFOV = horizontal field of view.) Worked examples, all **(I)** arithmetic:

| Camera | mm/px at 1 m | Smallest feature at 0.5 m | at 1 m | at 4 m |
|---|---|---|---|---|
| Full-frame 24 MP, 35 mm lens (6000 px, ~54°) | 0.17 | ~0.2–0.3 mm | ~0.3–0.5 mm | ~1.4–2 mm |
| Phone main lens, full res (4032 px, ~69°) | 0.34 | ~0.35–0.5 mm | ~0.7–1 mm | ~3–4 mm |
| Same phone, **downscaled to 1600 px** (nerfstudio default) | 0.86 | ~0.9–1.3 mm | ~1.7–2.6 mm | **~7–10 mm** |
| Phone ultrawide (4032 px, ~108°) | 0.68 | ~0.7–1 mm | ~1.4–2 mm | ~5.5–8 mm |
| 8K 360 camera (7680 px over 360°) | 0.82 | ~0.8–1.2 mm | ~1.6–2.5 mm | ~6.5–10 mm |
| 4096 px 360 panorama | 1.53 | ~1.5–2.3 mm | ~3–4.6 mm | **~12–18 mm** |

What this means for a lecture hall shot from the aisles at about 4 m: a phone at full resolution gives 3–4 mm features, so text under about 1–2 cm tall turns to mush. The same photos downscaled to 1600 px give about 1 cm features, which looks blurry the moment you zoom in. A 4096 px panorama is about 11 px per degree against about 58 px per degree for a phone's main lens, so a 360-only capture is overview quality at best **(I)**.

Planning rule **(I)**: pick the smallest feature F that must be crisp, require ≤ F/3 mm per pixel, and solve d ≤ (F/3) × width ÷ (2·tan(HFOV/2)). For 2 mm detail on a chair with a phone main lens at full resolution, **d ≤ ~1.9 m**; at 1600 px, **d ≤ ~0.78 m**. Treat the table as an upper bound. Motion blur, compression and lens softness lower it, and video frames (4K, heavily compressed) are typically 1.5–2× worse than stills from the same sensor **(I)**. No published study measures "splat detail vs input pixel size"; the 2–3 px factor comes from sampling theory **(C, by absence)**.

### How to shoot

| Setting | Recommendation | Source |
|---|---|---|
| Shutter | 1/400–1/1000 s handheld (1/800–1/1000 preferred); "noise is preferable to blur, never the other way around" | [Lahitte, Aug 2026](https://tommylahitte.com/blog/gaussian-splatting-best-practices/) **(C)** |
| ISO / aperture | Raise ISO as needed; stop down as far as light allows; flat/Log profile | [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/) **(C)** |
| Lock | Focus, exposure and white balance locked (on phones, tap and hold before walking) | [polyvia3d](https://www.polyvia3d.com/guides/gaussian-splatting-mobile-capture) **(C)** |
| Path | "Translate, don't just rotate"; at least 3 passes (eye level, low looking up, high looking down); ~20 views per point; over-scan | [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/) **(C)** |
| Overlap | 60–80% between neighbouring shots; don't move chairs, doors or curtains mid-capture | [3dgsviewers](https://www.3dgsviewers.com/learn/guide/pipeline/capture) **(C)** |
| Image count | "Most object and room-scale captures use roughly 100 to 300 images"; dense academic scenes (Zip-NeRF) use 1000–2000 | [RadianceFields buyer's guide](https://radiancefields.com/buyers-guide); [Zip-NeRF](https://arxiv.org/pdf/2304.06706) **(C)** |
| Stills vs video | Video at 1–5 fps exported as full-res JPEGs works; sharp stills are better for detail **(I)** | [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/) **(C)** |
| Lighting | All room lights on; block sunlight; avoid mixing warm and cool light | [freegaussian](https://www.freegaussian.ai/blog/indoor-gaussian-splatting-lighting-guide) **(C)** |

Shutter advice in practitioner guides conflicts, from "1/500 s or faster" ([Medium guide](https://medium.com/@Jamesroha/gaussian-splatting-a-complete-student-guide-to-3d-capture-in-2026-1195a6265870)) down to "1/60 s minimum" ([Vulkan docs](https://docs.vulkan.org/samples/latest/samples/complex/render_octomap/Tutorials/capturing-gaussian-splats.html)) **(C)**. Lanvin et al. shot their real scenes on a Canon EOS R6 in continuous mode, dense enough to treat as video ([arXiv](https://arxiv.org/pdf/2606.31637)) **(C)**; their exact image count is not confirmed.

**Lecture-hall specifics.** US mains lighting flickers at 120 Hz. Shutter speeds of 1/60 or 1/120 s avoid banding; some LEDs flicker at hundreds to thousands of Hz ([Photography Life](https://photographylife.com/light-frequency-issue)) **(C)**. So fast shutters can fight the lights. Test a few frames at 1/120 and 1/250 s (with flicker reduction on, if the camera has it). If banding appears, use 1/120 s, brace the camera or pause per shot, and raise ISO **(I)**. Also **(I)**: shoot the hall empty or mask people out; make sure every frame contains some texture (edges, seats), because big blank walls and projector screens break pose estimation; shoot glass and screens at an angle and expect floaters.

**Camera ranking for detail (I).** Mirrorless or DSLR with a 24–35 mm prime > phone main lens at full resolution (use the 48 MP mode if available) > phone ultrawide > 360 camera. A 360 camera is good for robust poses and a room overview, not for zoom-in detail.

**Shoot in layers (I).** One structure-from-motion solve can register all of these if they overlap:

1. Overview: walk the perimeter facing in and out, at 2–3 heights.
2. Medium: along the aisles and rows.
3. Close: orbit each detail target at 0.5–1 m.

**Chair plus floor, for Deep Brush (I).** 150–300 photos: two or three orbits at different heights about 0.6–1.2 m from the chair, an outer ring at about 2 m that takes in the floor context, top-down shots of the seat, and low shots of the legs and the chair–floor contact. A textured floor or mat helps poses. Don't move the chair between passes. A glossy floor will show a mirrored ghost of the chair inside the splat ([Ref-Unlock](https://arxiv.org/pdf/2507.06103)) **(C for the reflection effect)**, so matte it if you can.

### How to train

Train at full resolution (or at least a 3000 px long side), raise the Gaussian cap, use a better densifier, and turn on pose and exposure correction if needed **(I, built on the defaults below)**.

| Setting | Default | For detail | Source |
|---|---|---|---|
| Image resolution | nerfstudio ≤1600 px; gsplat ¼ | Full (`--downscale-factor 1` / `--data_factor 1`) | **(C)** links above |
| Gaussian cap | splatfacto 1M | Room: 3–6M. Chair + floor: 1–2M is plenty **(I)** | [splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py) **(C)** |
| Densifier | splatfacto `default`, absgrad on | MCMC, or `splatfacto-big` (cull 0.005, grad threshold 0.0005) | [method_configs.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/configs/method_configs.py) **(C)** |
| Steps | 30,000 | 60k–100k+ for 3–6M Gaussians at full res **(I)** | — |
| Pose refinement | Off | On (`SO3xR3` / `--pose_opt`) | **(C)** links above |
| Exposure correction | Off | Bilateral grid or appearance model if exposure drifted | [gsplat](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/examples/simple_trainer.py) **(C)** |

Starting commands **(I; check exact flag names with `--help` for your version)**:

```
# gsplat (preferred: see "Colab GPUs" below for why not nerfstudio)
python examples/simple_trainer.py mcmc --data_factor 1 --strategy.cap-max 3000000 \
  --pose_opt --post_processing bilateral_grid --steps_scaler 2   # add --packed if VRAM is tight

# nerfstudio, if you already use it
ns-train splatfacto-big --pipeline.model.strategy mcmc --pipeline.model.max-gs-num 3000000 \
  --pipeline.model.use-bilateral-grid True --pipeline.model.camera-optimizer.mode SO3xR3 \
  --max-num-iterations 60000 nerfstudio-data --downscale-factor 1
```

In Postshot, its docs call the Splat3 profile "the recommended profile for most scenes", say "a high Max Splat Count" suits fine detail, and note quality can keep improving "after twice [the default steps] or more" ([Jawset](https://www.jawset.com/docs/d/Postshot+User+Guide/Interface/Training+Configuration)) **(C)**. One practitioner suggests 1–3M splats to start (up to 6M), stopping when quality plateaus, and about 1–2 h for a room ([Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)) **(C)**. Postshot step counts are not comparable with gsplat's **(I)**.

**Memory.** In the gsplat paper's benchmark, MCMC used about 1M Gaussians and about 2 GB of GPU memory ([arXiv 2409.06765](https://arxiv.org/html/2409.06765v1)) **(C)**. Extrapolating, a T4 (16 GB) is tight at full-res 4K with 3M+ Gaussians; an L4 (24 GB) or A100 handles 4–6M **(I, not benchmarked)**.

**For Deep Brush, geometry matters too.** A geometry-regularised trainer (2DGS in gsplat, PGSR, MILo) gives trustworthy normals for laying stamps flat (see "Mesh vs splat" below). Re-shooting with a fast shutter beats rescuing a blurry dataset with deblurring methods such as BAD-Gaussians ([arXiv 2403.11831](https://arxiv.org/abs/2403.11831)) **(C for the method, I for the advice)**.

### Diagnostic checklist for a blurry splat

Work from the data forward **(I, built on the cited defaults)**:

| # | Check | How | Fix |
|---|---|---|---|
| 1 | **Training resolution** | Find `Auto image downscale factor` in the nerfstudio log, or `data_factor` / "Limit Image Size"; compare a rendered training view's size with the photo's | `--downscale-factor 1` / `--data_factor 1` |
| 2 | **Source sharpness** | 100% crops of 10 random photos; variance-of-Laplacian per image, drop the worst 10–20% (Postshot "Use Best Images" does this); shutter slower than 1/60 s handheld is suspect | Re-shoot, or drop blurry frames |
| 3 | **Exposure consistency** | Plot mean brightness and white balance across the sequence; look for banding stripes | Re-shoot locked, or enable bilateral grid / appearance compensation |
| 4 | **Poses** | Stray cameras outside the room, below the floor or clustered ([Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)) **(C)**; doubled edges in the splat; COLMAP reprojection error above ~1 px (rule of thumb) | Re-run SfM at full resolution; enable pose refinement |
| 5 | **Training vs new view** | Render an exact training camera and compare with its photo at 100% | Training view blurry too → underfit: raise resolution, cap, steps. Training view sharp but others blurry → too few viewpoints. Only zoom-ins bad → beyond the capture's pixel size; get closer photos |
| 6 | **Gaussian count and size** | Did the count hit the cap (1M default) early? Histogram Gaussian sizes in the blurry area | Raise cap, use splatfacto-big thresholds or MCMC, train longer |
| 7 | **Floaters** | View the scene from outside the room | MCMC with regularisation, more views, masks for people, post-hoc pruning |
| 8 | **360 capture** | Compute px per degree (4096 px pano ≈ 11 vs phone ≈ 58) | Add a phone or mirrorless close pass |

The preprocessing path alone can matter: undistorting with COLMAP's own tools gave about 0.9 dB higher PSNR than `ns-process-data` on the same photos ([nerfstudio #2849](https://github.com/nerfstudio-project/nerfstudio/issues/2849)) **(C)**.

## Everything so far, in one place

### Deep Brush itself: decompose once, paint live, 2D only

The official video (9:08, uploaded 12 Nov 2026) shows a standalone web app, "Adobe Labs — Project Deep Brush (Preview)", presented by Iliyan Georgiev of Adobe Research London ([YouTube](https://www.youtube.com/watch?v=QBCukXJZGOY); [Adobe Labs](https://labs.adobe.com/sneaks/deep-brush)) **(C)**. It shows **(C, from the video)**: paint that darkens under a pole's cast shadow; Color, Distance and Orientation masks that keep paint on a wall and behind a climber's arm; **Flat / Tilt / Warp** stamp shapes ("Flat ignores the surface, Tilt leans with it, Warp wraps around it") following cloth folds; bendable text; tattoo stamps on a face; and "paint light" with masked virtual lights. Adobe calls the layers "physically decomposed" ([Adobe Labs](https://labs.adobe.com/sneaks/deep-brush)) **(C)**. There is no paper, no model card and no commitment to ship ([Adobe Blog](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks)) **(C)**.

The likely recipe **(I)**: a slow single-image intrinsic model (albedo, shading, shine) plus depth and normals, run once per photo, then live compositing `paint_albedo × shading + residual`. The team's earlier work supports this: IntrinsicEdit needs about 75 s of preprocessing plus 5 s per edit on an H100, far too slow per stroke ([arXiv 2505.08889](https://arxiv.org/html/2505.08889v2)) **(C)**. The three stamp shapes match classical decal methods: screen projection, a tangent-plane decal, and a geodesic "exponential map" that unrolls the surface around the click ([Schmidt et al. 2006](https://cindygr.github.io/files/sig2006tm.pdf)) **(C for the methods, I for the match)**. The closest open 2D clone is **Inkray** (MIT, Nov 2026), which paints a single photo through three.js with a geodesic wrap ([IAMSebyi/inkray](https://github.com/IAMSebyi/inkray)) **(C)**.

Moving to 3D removes Deep Brush's hardest step, guessing geometry from one photo. What stays hard is **consistent albedo across views** and the fact that **Gaussian size caps sharpness** **(I)**.

### Re-optimisation: not needed per stroke

You can set colours directly. The catch is *which* colour. Overwrite a Gaussian's final colour and you erase its shadows, which is what Splatshop's brush does ([Lanvin](https://arxiv.org/html/2606.31637v1)) **(C)**. Overwrite only its albedo and multiply by stored shading, and the shadow stays. That is arithmetic on stored numbers, not training **(I)**.

Lanvin et al. re-optimise for a different reason: they paint in one 2D view, and "edits made from one view often degrade from other angles" ([arXiv](https://arxiv.org/html/2606.31637v1)) **(C)**. Their texture tool defaults to 1000 iterations and their drawing brush to 221 ([code](https://github.com/graphdeco-inria/intr_decomp_3dgs)) **(C)**. A brush that selects Gaussians in 3D (brush sphere plus a visibility test) is consistent from every angle automatically **(I)**.

Direct painting has three limits, each with a closed-form fix **(I)**: **resolution** (paint can't be sharper than the Gaussians → spawn children, Q1); **bleeding**, because several Gaussians blend into each pixel ([Chao & Gingold](https://arxiv.org/html/2609.03897)) **(C)** → add a visibility threshold; **shading** → the albedo × shading split. If you ever want an optional "commit" pass, Instant Colorization solves per-Gaussian colours in about 1 s on an RTX 4090 instead of 40–50 s for optimisers ([arXiv 2604.17155](https://arxiv.org/html/2604.17155)) **(C)**.

### Mesh vs splat: regularised splat plus a proxy surface from it

A plain splat has the worst geometry of the options; a geometry-regularised splat matches photogrammetry **(C)**:

| Method | DTU error (mm, lower better) | Tanks & Temples F1 (higher better) |
|---|---|---|
| Plain 3DGS / splatfacto | 1.96 | 0.09 |
| 2DGS | 0.76–0.80 | 0.32 |
| PGSR | 0.53 | 0.50 |
| COLMAP photogrammetry | 0.52 | 0.21–0.52 (papers disagree) |

Sources: [2DGS](https://arxiv.org/html/2403.17888); [TopoSurfel](https://arxiv.org/html/2608.20687); [PCAsplat](https://arxiv.org/html/2610.11011). PCAsplat's own re-runs put PGSR and MILo well below their published numbers **(C)**. Splats win on appearance: 0.707 vs 0.561 line pairs/mm against a photogrammetry texture ([Chougule 2025](https://arxiv.org/html/2508.07483)) **(C)**.

Stamps need less accuracy than these benchmarks measure: a normal that is off by 10° stretches a decal by only 1.5% **(I, geometry)**. The real enemy is small bumps, which make Warp text wobble, so **smooth the surface at the stamp's scale** rather than chase sub-millimetre accuracy **(I)**. The pattern to use: paint into the splat you see, and steer the brush with a smoothed proxy surface extracted from that same splat, so the two are aligned for free **(I)**. gsplat's 2DGS rasteriser returns normals and median depth directly ([gsplat docs](https://docs.gsplat.studio/main/apis/rasterization.html)) **(C)**; median depth helps the brush hit the first real surface rather than a reflection ghost **(I)**.

### Substance 3D Painter: great decal tools, wrong input

Painter handles multiple meshes, UDIM tiles and "under 10 million polys" ([Adobe](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/technical-support/performance-guidelines/mesh-and-uv-setup)) **(C)**. Since 12.0 (March 2026) its "Warp to Geometry" grid "can dynamically wrap itself onto the underlying surface", Adobe's closest cousin of Deep Brush's Warp ([Adobe Blog](https://blog.adobe.com/en/publish/2026/03/09/more-control-less-friction-texturing-workflows-latest-substance-3d-innovations)) **(C)**. It cannot help directly **(C/I)**: it does not load Gaussian splats, it needs a UV-mapped mesh, it re-lights base colour with its own shader (so a scan texture is lit twice and paint ignores the real light), it is desktop-only, and 12.x adds no AI features ([12.1 notes](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/release-notes/version-12-1); [12.2 notes](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/release-notes/version-12-2)). It is free for students under a non-commercial licence ([Adobe EDU](https://helpx.adobe.com/enterprise/kb/substance-for-edu-faq.html)) **(C)**, so it is a good reference for how decal tools should feel. On meshes, you can fake Deep Brush in UV space: shading = scan texture ÷ de-lit texture per texel, paint the de-lit texture, display paint × shading **(I)**.

### Closest products and papers

| Kind | Closest | What it lacks |
|---|---|---|
| Research, captured splats | **Lanvin et al.**, I3D 2026 ([arXiv](https://arxiv.org/html/2606.31637v1)) | Re-optimises per edit; planar only; CUDA desktop; non-commercial |
| Research, live edits | **SplatPainter**, ECCV 2026, ~0.3 s/edit ([arXiv](https://arxiv.org/html/2512.05354v2)) | Objects only; no albedo/shading split; no code found |
| Research, live brushes | **NVIDIA Splat Brushes**, SIGGRAPH 2025 ([project](https://splatpainting.github.io)) | Brush keeps its own baked light |
| Research, decals | **InstantSticker**, AAAI 2025; **GTAvatar**, EG 2026 ([AAAI](https://ojs.aaai.org/index.php/AAAI/article/view/33119); [arXiv](https://arxiv.org/html/2512.09162v1)) | Meshes of single objects / heads only |
| Browser product | **Quick GS Editor** on Spark: brush, clone stamp, image projection ([RadianceFields](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)) | No lighting separation; closed source |
| Browser library | **Spark 2.4** (MIT): `SplatEdit` tint volumes and a "Splat Painter" example ([source](https://raw.githubusercontent.com/sparkjsdev/spark/main/examples/splat-painter/index.html)) | Luminance-preserving hue swap: can't paint a dark chair light |
| Browser editor | **SuperSplat 3.x** (MIT, WebGPU) ([PlayCanvas](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/)) | Selection and colour grading only |
| De-lighter | **SideFX Labs "Delight GSplats"** (Aug 2026), "approximate diffuse albedo" ([splats.com](https://www.splats.com/2026/08/11/houdini-splat-relighting-nodes)) | Quality undocumented; a useful baseline |
| Unknown | **SplatPaint 1.0**, gated alpha ([splatpaint.app](https://splatpaint.app/)) | Nothing verifiable: the main novelty risk |

All **(C)** for facts, **(I)** for the ranking. Blender 5.3 (10 Nov 2026) imports splats natively but has no splat paint mode ([Digital Production](https://digitalproduction.com/2026/11/11/blender-5-3-splat-happens-and-everything-else-gets-better/)) **(C)**. PlayCanvas `GsplatRelighting` multiplies splat colour by a shading texture rendered from a proxy mesh, a ready template for "something × shading" compositing ([PlayCanvas](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/relighting/)) **(C/I)**.

### Colab GPUs: L4 for most work, A100 for heavy models

| Runtime | VRAM | Units/hr (user-measured) | Use it for |
|---|---|---|---|
| T4 | 16 GB | ~1.2–1.3 | Per-image models (Marigold, CID, MoGe) |
| **L4** | 24 GB | ~1.94 since late Oct | **Default:** gsplat 3DGS/2DGS, PGSR, albedo lifting |
| **A100 40/80** | 40/80 GB | ~8.9 | DiffusionRenderer, MILo, Lanvin's training |
| G4 (Blackwell) | 96 GB | >10 | Avoid: every CUDA extension must be rebuilt |
| TPU | — | — | Nothing: all components use custom CUDA |

Sources: [note.com](https://note.com/high_u/n/n59e05525fef7?hl=en); [colabtools #6194](https://github.com/googlecolab/colabtools/issues/6194); units cost $10 per 100 **(C)**. A full pipeline fits in one 100-unit month **(I)**. Pitfalls **(C)**: the official nerfstudio Colab pins torch 2.0.1 and was last changed in 2024 ([notebook](https://github.com/nerfstudio-project/nerfstudio/blob/main/colab/demo.ipynb)), so run gsplat directly; Colab's default image is Python 3.13 / CUDA 13 while older repos pin Python 3.9–3.10 ([backend-info](https://github.com/googlecolab/backend-info)); a gsplat source build can take ~66 min, cut to ~5 min with feature flags ([gsplat #1001](https://github.com/nerfstudio-project/gsplat/issues/1001)); and Colab's FAQ bans serving web apps and remote proxies ([FAQ](https://research.google.com/colaboratory/faq.html)), so **run training as batch jobs and serve the painter locally**.

### Licences: fine for a class project, mixed for a product

| Component | Licence | Commercial use? |
|---|---|---|
| [Spark](https://github.com/sparkjsdev/spark), [SuperSplat](https://github.com/playcanvas/supersplat), [Inkray](https://github.com/IAMSebyi/inkray) (code), [potpourri3d](https://github.com/nmwsharp/potpourri3d), [MoGe](https://github.com/microsoft/MoGe), [Splatshop](https://github.com/m-schuetz/Splatshop) | MIT | Yes |
| [gsplat](https://github.com/nerfstudio-project/gsplat), [DN-Splatter](https://github.com/maturk/dn-splatter) | Apache-2.0 | Yes |
| [NVIDIA SplatPainting](https://github.com/nv-tlabs/SplatPainting) | Apache-2.0, except `deps/gsplats` (Inria non-commercial) | Partly |
| [Marigold IID-Lighting](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1) | OpenRAIL++-M | Yes, with use restrictions |
| [DiffusionRenderer](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer) | Code Apache-2.0; weights NVIDIA Open Model License | Check the weights licence |
| [intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs), [MILo](https://github.com/Anttwo/MILo), [Instant Colorization](https://github.com/dlieber01/Instant-Colorization-of-Gaussian-Splats) | Inria / 3DGS non-commercial | **No** |
| [MVInverse](https://github.com/Maddog241/mvinverse) | Pi3 non-commercial | **No** |
| [CID](https://github.com/compphoto/Intrinsic) | Academic only, patent pending | **No** |
| [LUDVIG](https://github.com/naver/ludvig) | Custom Inria/Naver | Check |
| PGSR, COLMAP | Not checked | — |

All **(C)** from the repos' licence files as recorded in the notes. Everything is usable for a class project; the non-commercial rows block later product use **(I)**.

### Scale: an object in its context is the sweet spot

Every curvature-following decal method is evaluated on single objects or avatars, and the one room-scale intrinsic editor (Lanvin et al.) reports blurry albedo leaking into shading and planar-only edits ([InstantSticker](https://arxiv.org/html/2504.06620v1); [Lanvin](https://arxiv.org/html/2606.31637)) **(C)**. Generic 3D editors benchmark on Mip-NeRF 360 object-in-context scenes (garden, kitchen, counter) ([Tinker](https://arxiv.org/html/2508.14811)) **(C)**. A chair plus its floor sits in that tested regime and contains the contact shadow and room colour cast that only exist in context **(I)**. Q2 adds a capture reason: at chair scale you can shoot from 0.5–1 m and get sub-millimetre to millimetre features, while a hall shot from 4 m gives centimetre features **(I)**. Promise repainting, not moving the chair: no method separates an object's cast shadow on the floor as its own layer **(C, by absence)**. Use a whole room only as a stress test.

## Recommended pipeline: cheapest and ambitious

Core design **(I)**: each Gaussian stores linear `albedo`, `shading = DC colour ÷ albedo` and a normal; the higher spherical-harmonic bands (view-dependent shine) stay as a residual. Because shading is a ratio, the unpainted splat renders exactly as captured. A stroke sets albedo′ and recomputes DC = albedo′ × shading. Decals add children (Q1). One approximation remains: a per-Gaussian product is not the per-pixel product of blended layers, which Lanvin's separate fields avoid at the cost of three render passes.

| # | Step | Cheapest version | Ambitious version |
|---|---|---|---|
| 0 | Capture | Phone main lens, full res, locked exposure, fast shutter; 150–300 stills of chair + floor (Q2) | Mirrorless + 35 mm prime; plus a "before/after real sticker" capture pair for evaluation |
| 1 | Camera poses | [COLMAP](https://github.com/colmap/colmap) on laptop CPU | Same, at full resolution with exhaustive matching |
| 2 | Splat with good geometry | gsplat `simple_trainer_2dgs.py`, `--data_factor 1`, **L4** (~1 h incl. build) ([gsplat](https://github.com/nerfstudio-project/gsplat), Apache-2.0) | [MILo](https://github.com/Anttwo/MILo) on **A100-80** (mesh + Gaussians aligned by construction; non-commercial); or [PGSR](https://github.com/zju3dv/PGSR) on L4 |
| 3 | Clean floaters | [SuperSplat](https://github.com/playcanvas/supersplat) in browser (WebGPU), no GPU rental | Same |
| 4 | Proxy surface + normals | 2DGS normals and median-depth mesh, decimated to 100k–500k triangles; L4 / CPU | MILo mesh unwrapped with [xatlas](https://www.github.com/jpcy/xatlas/releases) (MIT); bind each Gaussian to a triangle (GTAvatar-style) |
| 5 | Per-view albedo | [Marigold IID-Lighting](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1) on **T4** | [DiffusionRenderer](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer) Inverse on **A100-80**, cross-checked with [MVInverse](https://github.com/Maddog241/mvinverse) on **L4** |
| 6 | Lift albedo to Gaussians (frozen geometry) | Hand-written weighted average in gsplat, **L4** | Same, or [Instant Colorization](https://github.com/dlieber01/Instant-Colorization-of-Gaussian-Splats) (non-commercial); optionally also train Lanvin's three-field model on **A100-40** to compare |
| 7 | Export | PLY + side binary (albedo, shading, normal); Spark documents no custom PLY attributes ([ext-splats.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/ext-splats.md)) **(C)** | Same |
| 8 | Live painter (local browser) | [Spark](https://github.com/sparkjsdev/spark): albedo brush, Color/Distance/Orientation masks, Flat and Tilt stamps, JS exponential-map Warp on a kNN graph of Gaussian centres; [Inkray](https://github.com/IAMSebyi/inkray) as the composite reference | Plus shading-copying child Gaussians for decals and text; Warp and text as texture writes on the MILo UVs; "paint light" via a proxy-mesh shading multiplier |
| 9 | Optional "commit" | None | Instant Colorization, or a few hundred iterations on the children only, **L4**, to clean seams near depth edges |

Cost and effort **(I)**: cheapest is about $1 of Colab and roughly a week of work, with soft decal edges on large Gaussians and some per-view albedo inconsistency; ambitious is about 30–50 compute units and 3–4 weeks. Note one tension: 2DGS's normal-consistency term buys geometry at a cost of about 0.8 dB PSNR ([2DGS-R](https://arxiv.org/html/2510.16837)) **(C)**, so compare it against a full-res MCMC 3DGS on the same chair before committing **(I)**.

## What is novel, and how to prove it

The defensible contribution, combining both research rounds, is **(I)**:

1. **Shading-preserving live painting on a captured splat**: brushes, stamps and text write per-Gaussian albedo in the browser with no re-optimisation, so captured shadows survive.
2. **Shading-copying child Gaussians** for decals sharper than the capture, on curved surfaces, training-free (Q1).
3. **Warp placement** via a geodesic exponential map on the splat or its proxy.
4. **Deep Brush–style 3D masks** (Color, Distance, Orientation) as per-Gaussian tests.

No paper in this space evaluates edits against **physical ground truth**: Lanvin et al. compare qualitatively and InstantSticker uses an 18-person user study ([arXiv](https://arxiv.org/html/2504.06620v1)) **(C)**. Evaluation ideas **(I)**:

| Experiment | Measure |
|---|---|
| Stick a real printed sticker on the chair, recapture under the same light, and paint the same decal virtually on the "before" splat | Masked PSNR / LPIPS inside the decal; brightness ratio of the decal in shadow vs in light; InstantSticker's warp-distortion metric |
| Your children vs Lanvin's released editor (default 1000 iterations) on the same capture | Time per edit; decal edge sharpness; quality from novel views |
| Ablate the parts: no children, no parent dimming, no shading copy | Same metrics; shows each part earns its place |
| Baselines: Spark's luminance-preserving painter; Splatshop-style colour overwrite; SideFX Delight GSplats albedo | Dark-to-light recolour accuracy; shadow preservation |
| Capture ablation: train at 1600 px vs full res; phone at 1 m vs 4 m | Decal and scene sharpness, tying results to the pixel-size rule (Q2) |
| Browser performance | Stroke latency and frame rate vs number of children spawned |

## Conclusion

The two new answers fit together. Child Gaussians let a stamp be sharper than the capture, but the shading they copy is only as sharp as the capture, so **better photos and smarter children solve different halves of the same sharpness problem**. That gives the project a clean experimental story: vary capture resolution and child spawning independently and show which one fixes which artefact. The lecture-hall blur is most likely a one-flag fix (full-resolution training), which is worth confirming first because it changes how much the rest of the pipeline has to compensate. The window is open but narrowing: Adobe co-authors SplatPainter and built Warp to Geometry, and Lanvin et al. name non-planar edits as their next step.

## Open questions

1. Does the per-Gaussian albedo × shading product hold at shadow and decal edges, or do alpha-blending effects force Lanvin-style separate fields and a multi-pass browser renderer?
2. How do shading-copying children compare visually with Lanvin's re-optimised edits? Nobody has measured it. Do coplanar children flicker against their parents in Spark's depth sort?
3. How much visible detail does 2DGS lose against full-res MCMC 3DGS on a chair, and is the normal quality worth it?
4. With frozen geometry, how close does lifted single-image albedo (Marigold, CID) get to DiffusionRenderer or MVInverse on a chair?
5. Do kNN-graph geodesics short-circuit across cushion folds or slats, making a mesh proxy mandatory for Warp?
6. How many Gaussians can Spark rewrite or add per stroke before latency shows?
7. Unverified training facts: does Postshot's `--max-image-size 0` disable downscaling; is gsplat's current MCMC cap default 1M; what VRAM does full-res 4K training at 3–6M Gaussians actually need on a T4/L4?
8. Is the novelty claim clear of SIGGRAPH Asia 2026 papers (not searched) and the NVIDIA Splat Brushes paper body (not parsed)? What does SplatPaint 1.0 do, and will SplatPainter release code?
9. What are the licences of PGSR and COLMAP?
10. What model and runtime does Deep Brush actually use? Adobe has published nothing.
