# Gap and novelty analysis: lighting-aware, curvature-following painting on Gaussian splats of real scenes

Scope: works from 2024 to Nov 2026 that combine (a) interactive brush, stamp or decal painting, (b) on 3DGS or NeRF reconstructions of real captured scenes, and (c) paint that inherits the scene's existing shading, ideally while also following curvature (warp or geodesic decals). Each claim is tagged **Confirmed** (checked against a primary page this session) or **Inferred** (my reasoning, or recalled and not re-checked).

Search coverage: about 20 searches and fetches on arXiv, GitHub, ACM DL, radiancefields.com and the SIGGRAPH blog. Terms included splat painting, intrinsic 3DGS editing, decal/sticker on 3DGS, Texture-GS, recolouring (ReCoGS, palette methods), NeRF decals (InstantSticker, Seal-3D), commercial tools (SuperSplat, Brush, Splat Dissolve) and indoor inverse rendering.

---

## Q1. Does anything already combine (a) + (b) + (c), with curvature following?

### Takeaway
I found nothing that does all three together with curvature-following (warp) decals. That is, nothing paints interactively with brushes or stamps on a real captured 3DGS scene while the paint keeps that scene's shading and cast shadows and wraps around curved surfaces.

The closest work is **Lanvin et al., "Intrinsic decomposition and editing of 3D Gaussian splats" (I3D 2026, Inria)**. It covers (b) and (c) fully, but only part of (a): its edit is a texture pasted onto a **planar** proxy, not brush painting and not warped onto curves. Separately, InstantSticker (2025) covers (a) and (c) plus curvature warping, but on **meshes of single objects**, not splats of real scenes. The gap is therefore narrow but real: the pieces exist in separate papers and have not been combined.

### Cited findings

**Lanvin, Hu, Lucas, Bousseau, Drettakis: "Intrinsic decomposition and editing of 3D Gaussian splats" (I3D 2026, PACMCGIT; arXiv 2606.31637)**
- **Confirmed.** The scene is split into separate Gaussian sets for albedo, shading and a view-dependent residual. Albedo supervision comes from DiffusionRenderer predictions; shading is then fit with a diffuse image-formation model, and a residual is added on top. Edits change the albedo field "while leaving the shading untouched." [Project page](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/); [arXiv HTML](https://arxiv.org/html/2606.31637v1)
- **Confirmed.** Editing UI: the user drags a rectangle in one input view, and RANSAC fits a proxy plane to the dominant Gaussians. The texture is previewed on that plane. The edited albedo is then rendered from virtual views on a hemisphere (with depth-based occlusion tests), the albedo Gaussians are re-optimised, and new Gaussians are spawned on about 20% of the edited pixels. **Only planar surfaces are supported**; non-planar shapes "would need additional proxies." [arXiv HTML](https://arxiv.org/html/2606.31637v1)
- **Confirmed.** Scenes: 3 real captures named "Basement 1–3" (Canon EOS R6) and 1 synthetic indoor room (288 views) with ground-truth albedo. They are full scenes with local lighting, not objects. [arXiv HTML](https://arxiv.org/html/2606.31637v1)
- **Confirmed.** Evaluation:
  - Albedo PSNR/SSIM/LPIPS on the synthetic room: 29.42 / 0.932 / 0.095, against GI-GS at 13.68 / 0.769 / 0.310 and R3GS at 11.68 / 0.683 / 0.445.
  - Editing is compared **only qualitatively** against ReCoGS and SplatShop. In their words, a red tint in ReCoGS keeps the shading and texture, while a red brush in SplatShop erases both.
  - Training takes about 21–29 min on an H100, against about 5–6 min for vanilla 3DGS. Rendering runs at 96–128 FPS, against 420–830 FPS for vanilla 3DGS.

  [arXiv HTML](https://arxiv.org/html/2606.31637v1); [search snippet of PDF](https://arxiv.org/pdf/2606.31637)
- **Confirmed.** Limitations stated by the authors:
  - The DiffusionRenderer albedo is "blurry", so albedo detail leaks into the shading and stays visible after an edit.
  - The non-linear diffusion outputs cause colour shift.
  - Blurry albedo produces floaters, which a heuristic removes, and 3DGS popping remains visible "most notably in darker regions".
  - The decomposition does **not** allow relighting.
  - Interreflections are not addressed.

  [arXiv HTML](https://arxiv.org/html/2606.31637v1)
- **Confirmed.** Code is public at [graphdeco-inria/intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs). It contains `train.py` (albedo, shading and residual stages), `gaussian_viewer.py` (a PyOpenGL + imgui viewer with a "local" editing mode), `render.py` and `evaluate.py`. Datasets and pretrained scenes are on an Inria site. The repo had 3 commits and about 10 stars when checked. Note that the arXiv text says code "will be released on publication"; the repo now exists.

**InstantSticker (Zhang et al., SJTU/Huawei; arXiv 2504.06620, April 2025)**
- **Confirmed.**
  - Representation and data: a **mesh** (Voxurf or Ref-NeuS geometry) with neural albedo texture and per-vertex features, tested on **single objects** (NeRF-Synthetic, Shiny Blender, DTU).
  - Placement: the user picks four anchors, the region is parameterised with ARAP UV, and the sticker is overlaid on the albedo texture.
  - Lighting: image-based lighting with a Disney BRDF and split-sum, a local-reflection net, and a learnable shadow factor. Sticker edits need no re-optimisation and render at about 80 FPS.
  - Evaluation: a warping metric, **RVW (Ratio Variance Warping)**, which uses geodesic distances, and an 18-person user study on lighting and shadow integration (0.86 against DE-NeRF's 0.55).
  - Stated limitation: "dependent on high-quality mesh input."

  [arXiv HTML](https://arxiv.org/html/2504.06620v1)

**Painting with 3D Gaussian Splat Brushes (Pandey, Hu, Fuji Tsang, Perel, Singh, Shugrina; NVIDIA/Toronto; SIGGRAPH 2025)**
- **Confirmed.**
  - What it does: brushes are cut from captured splat scenes and painted as strokes or clone stamps onto other surfaces. The stamp deforms along a spline, and background diffusion inpainting repairs the seams between stamps. Placement uses surface hits and flat invisible plane proxies.
  - **No lighting adaptation to the target is mentioned.** Brushes carry their own captured appearance.
  - Code: [nv-tlabs/SplatPainting](https://github.com/nv-tlabs/SplatPainting) is public under a non-commercial license, with one commit, and is not accepting contributions.

  [GitHub](https://github.com/nv-tlabs/SplatPainting); [project page](https://splatpainting.github.io); [SIGGRAPH blog](https://blog.siggraph.org/2026/02/painting-with-reality.html/)
- **Inferred.** It covers (a) and (b), and arguably curvature along the stroke path, but not (c).

**ReCoGS (Rutayisire, Capodieci, Pellacini; STAG 2025, arXiv 2511.18441)**
- **Confirmed.** The user selects a region, which is lifted to 3D with monocular depth and reprojected into the training views. The pre-trained 3DGS is then fine-tuned in the background. Code is at github.com/loryruta/recogs, and accuracy depends on the depth and mask quality. [arXiv](https://arxiv.org/abs/2511.18441); [EG DL](https://diglib.eg.org/handle/10.2312/stag20251329)
- **Inferred.** It recolours regions; it does not do decals or textures, and has no explicit albedo/shading split. Lanvin et al. report that it keeps shading because re-optimisation tints the colours.

**Splatshop (Schütz et al.; HPG 2025 / CGF)**
- **Confirmed.** It provides interactive selection, deletion, **painting** and transformation of large 3DGS models (around 100M splats on desktop), with VR support and open-source code. [GitHub](https://github.com/m-schuetz/Splatshop); [Wiley](https://onlinelibrary.wiley.com/doi/10.1111/cgf.70214?af=R)
- **Confirmed** (via Lanvin et al.). Its paint brush overwrites colour, so shading and texture are erased. [arXiv HTML](https://arxiv.org/html/2606.31637v1)

**Splat Painter (UC Berkeley CS 184 final project, Spring 2025)**
- **Confirmed.** A Viser/nerfstudio fork with a React frontend. It has a freeform brush selection (projected Gaussian centres within the brush radius of the stroke), HSV recolouring, and **image projection** onto the selected splats by sampling the pixel under each splat. Lighting preservation is not mentioned. [GitHub](https://github.com/lionelvlv/cs184splatpainter)
- **Inferred.** This matters for a Berkeley class: "brush recolour or project an image onto splats" has already been done as a Berkeley course project. A CS 280A project's novelty has to come from the intrinsic split (shading preservation), the warp/geodesic placement, and the 3D-aware masks.

**Texture-GS (Xu et al., ECCV 2024)**
- **Confirmed.** A UV-mapping MLP maps Gaussian centres to a 2D texture, so the texture can be swapped. Experiments are on **DTU (objects)**, rendering in real time on an RTX 2080 Ti. [ORCA](https://orca.cardiff.ac.uk/170667); [arXiv](https://arxiv.org/abs/2403.10050)
- **Confirmed** (from a later work). A per-Gaussian UV mapping causes discontinuities in texture space. [GTAvatar arXiv](https://arxiv.org/html/2512.09162)
- **Inferred.** It covers texture editing, but is not interactive brush painting and has no shading split; the appearance in the texture is baked.

**Other adjacent work**
- **GTAvatar (Eurographics 2026).** Confirmed: splats are bound to mesh UVs with relightable PBR materials, and the paper shows a decal added in UV. It targets head avatars only, not scenes. [arXiv](https://arxiv.org/html/2512.09162)
- **DeferredGS (2024).** Confirmed: decouples texture and lighting for texture editing and relighting. [arXiv](https://arxiv.org/html/2404.09412)
- **Seal-3D (ICCV 2023).** Confirmed: interactive pixel-level NeRF editing that keeps shading detail, with about 1 s preview. [review](https://liner.com/review/seal3d-interactive-pixellevel-editing-for-neural-radiance-fields)
- **ICE-NeRF** edits colour-MLP weights and struggles on unbounded 360° scenes. **LAENeRF** does local palette recolouring and stylisation. **PaletteNeRF** does palette-based recolouring with illumination changes. These are recolouring works, not decals. Confirmed via search snippets: [InstantSticker related work](https://arxiv.org/html/2504.06620v1); [LAENeRF](https://arxiv.org/html/2312.09913v2); [PaletteNeRF](https://palettenerf.github.io)
- **3DGS palette and colour-grading works.** ColorGradedGaussians (arXiv 2604.01551), "Reparametrizing 3DGS for Real-Time Palette-based Color and Luminance Editing" (arXiv 2609.03897) and VIRGi (arXiv 2603.02986) are global or regional recolouring methods, not decals. Confirmed titles: [2604.01551](https://arxiv.org/pdf/2604.01551); [2609.03897](https://arxiv.org/html/2609.03897v1); [VIRGi](https://fugumt.com/fugumt/paper_check/2603.02986v1_enmode)
- **Localized GS editing with contextual awareness (WACV 2025).** Confirmed: inserts and replaces objects using diffusion inpainting, which keeps lighting consistent with the background. It does not paint. [arXiv](https://arxiv.org/html/2408.00083)
- **GaussianEditor (CVPR 2024).** Confirmed: text-instruction editing through 2D diffusion supervision, with no explicit lighting model. [arXiv](https://arxiv.org/pdf/2311.14521)

**Commercial and community tools**
- **Confirmed.** SuperSplat 3.0 (PlayCanvas, Sept 2026) adds a sphere brush for *selection* and colour grading of the selected Gaussians. That changes stored colours and is not intrinsic-aware. [CG Channel](https://www.cgchannel.com/2026/09/playcanvas-releases-supersplat-editor-3-0/); [PlayCanvas docs](https://developer.playcanvas.com/user-manual/supersplat/editor/color-and-appearance/)
- **Confirmed.** Splat Dissolve v4.5 adds up to 4 lights "on top of the baked shading." This is additive relighting, not decomposition. [radiancefields.com](https://radiancefields.com/tommy-oshimas-splat-dissolve-v4-5-adds-up-to-four-lights)
- **Confirmed.** Painterly Splat renders splats as p5.brush strokes, which is stylisation. [radiancefields.com](https://radiancefields.com/painterly-splat-paints-gaussian-splat-scans-in-the-browser)
- **Confirmed** (by absence of results). Searches for lighting-aware paint in Spark, Luma, Niantic/Scaniverse, Brush or Adobe Substance 3D found nothing. [search results incl. Brush](https://radiancefields.com/brush-releases-v0-3)
- **Inferred.** No commercial splat tool does intrinsic-aware painting as of Nov 2026. Adobe's Deep Brush is a 2D sneak (Nov 12, 2026), and I found no 3D follow-up from Adobe.

### Ranking of the closest works (by coverage of a, b, c and curvature)

| Rank | Work | (a) interactive paint/decal | (b) real captured 3DGS/NeRF scene | (c) keeps shading/shadows | Curvature-following | Code |
|---|---|---|---|---|---|---|
| 1 | Lanvin et al. I3D 2026 | Partial (texture paste on a planar proxy; re-optimisation step, not live brush) | Yes (real basements) | Yes (albedo/shading split) | No (planar only) | Yes, small repo |
| 2 | InstantSticker 2025 | Yes (4-anchor sticker, instant) | No (mesh, single objects; DTU real objects) | Yes (IBL + shadow factor) | Yes (ARAP UV, RVW metric) | Not found |
| 3 | ReCoGS 2025 | Partial (recolour region, not texture) | Yes | Mostly (tint via re-optimisation) | n/a | Yes |
| 4 | SplatPainting (NVIDIA) 2025 | Yes (strokes and stamps of splat brushes) | Yes | No | Partial (spline-deformed stamps on plane proxies) | Yes, non-commercial |
| 5 | Splatshop 2025 / SuperSplat 3.0 | Yes (paint/colour) | Yes | No (overwrites colour) | No | Yes |
| 6 | CS184 Splat Painter 2025 | Yes (brush + image projection) | Yes | No | No (screen-space projection) | Yes |
| 7 | Texture-GS 2024 | Partial (texture swap, offline) | Objects (DTU) | No (baked) | Via UV MLP, discontinuous | Inferred: code exists, not checked |
| 8 | GTAvatar 2026 / DeferredGS 2024 | Partial (UV decal) | Avatars / objects | Yes (PBR) | Via mesh UV | Not checked |

### Inferences
- **Inferred.** The specific combination is unclaimed: an *interactive brush or stamp* that writes to an *albedo layer of a real-scene splat*, *warps on curved surfaces* using a geodesic or exponential-map parameterisation, and has *3D occlusion/orientation masks*. Lanvin et al. is the one paper a reviewer would cite against you, and it is planar, offline (re-optimisation) and not a brush tool.
- **Inferred.** None of these works has a physical ground truth for editing, meaning a real sticker or paint photographed before and after. Lanvin et al. evaluate edits only qualitatively, and InstantSticker uses a user study. A physical before/after benchmark would add real value on its own.

### Gaps
- I could not verify the venues and code for IntrinsicNeRF (ICCV 2023), RecolorNeRF, IReNe, ClimateNeRF, Neural Assets, StyleGaussian, ARF, Ref-NPR, ReGS, GSDeformer or "GaussianPalette". The searches did not return primary pages for them. From prior knowledge (**Inferred**, not re-verified): IntrinsicNeRF supports recolouring via its intrinsic split, and the stylisation works (ARF, StyleGaussian, Ref-NPR, ReGS) are global or reference-based stylisation, not local decals.
- I did not obtain full details of 3D Paintbrush (CVPR 2024, text-driven local mesh textures) or DGE (ECCV 2024).
- The SplatPainting paper PDF was too large to fetch, so I could not check whether it does any target-lighting harmonisation beyond the diffusion seam inpainting.
- I did not exhaustively check the CVPR/ICCV/SIGGRAPH Asia 2026 accepted-paper lists, so an unindexed Nov 2026 preprint could exist.

---

## Q2. What is still novel, and what are 3–5 concrete, evaluable contributions for a 2–4 week project?

### Takeaway
The safest novel claim is **"interactive, shading-preserving, curvature-following decals and brushes on real-scene 3DGS, with 3D-aware masks, evaluated against a physical before/after ground truth."** Each part has precedents in isolation, so the novelty is the combination plus the evaluation. Scope it so that at least 3 contributions fit in 2–4 weeks.

### Cited findings that support feasibility
- **Confirmed.** An intrinsic 3DGS pipeline already exists with code: [intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs). It takes about 21–29 min per scene on an H100 and renders 3 Gaussian sets per frame at 96–128 FPS ([arXiv](https://arxiv.org/html/2606.31637v1)). It is built on the Inria 3DGS codebase, not splatfacto. **Inferred:** you would retrain on your COLMAP/nerfstudio data or port the idea.
- **Confirmed.** DiffusionRenderer, the albedo prior used by Lanvin et al., is a video diffusion model trained on synthetic data and then auto-labels real videos. It is evaluated on SyntheticScenes/SyntheticObjects (Poly Haven and Objaverse assets) and InteriorVerse (NVIDIA, CVPR 2025). [arXiv](https://arxiv.org/pdf/2501.18590)
- **Confirmed.** InstantSticker's RVW warping metric and its user-study protocol are templates you can reuse. [arXiv](https://arxiv.org/html/2504.06620v1)
- **Confirmed.** The ReCoGS, Splatshop and SplatPainting code is public and can serve as baselines (links above).

### Proposed contributions (each with metric and baseline)

1. **Shading-preserving paint on a real-scene splat via a per-Gaussian albedo/shading split** (core contribution).
   - Method: store per-Gaussian albedo `a` and shading `s` (RGB or scalar) with residual `r`, so that colour = `a·s + r`. Paint writes to `a` only, and the renderer computes `a'·s + r` live in three.js. Get the split by distilling multi-view per-image intrinsic predictions into the Gaussians, or reuse Lanvin et al.'s training.
   - Baselines:
     - Naive per-Gaussian recolour (Splatshop/SuperSplat style).
     - A luminance-preserving blend, i.e. `paint × (L_pixel / L_mean)`, multiply blend.
     - ReCoGS.
     - Lanvin et al.'s planar edit.
     - 2D per-view Deep-Brush-style editing (per-view intrinsic + paint, then lifted with DGE/IN2N-style optimisation).
   - Metrics:
     - **Physical ground truth.** Capture a wall, a cloth or a curved object before and after applying a real sticker, a painted shape or printed paper under fixed lighting, and reconstruct both. Paint the same decal virtually on the "before" splat and compare to the "after" capture in held-out views: masked PSNR/SSIM/LPIPS inside the decal region, plus the correlation of the shadow ratio (decal pixel in shadow ÷ decal pixel lit).
     - A synthetic ground truth from a rendered indoor scene with a texture swap.
     - Albedo-leak score: residual shadow edges inside painted regions.
2. **Curvature-following "Warp" decals and text on splats.**
   - Method: estimate surface normals from the splat (the shortest Gaussian axis, rendered depth, or a 2DGS/mesh proxy). Then use a local geodesic/exponential map (e.g. heat-method geodesics on a local point cloud or kNN graph of Gaussian centres), or ARAP on a local mesh, to map decal UVs.
   - Compare **Flat** (screen projection), **Tilt** (tangent-plane projection) and **Warp** (geodesic).
   - Metrics: InstantSticker's RVW, angle/area distortion of a checkerboard decal, and the physical ground truth on folded cloth. Baselines: screen projection (CS184 Splat Painter style) and planar proxy (Lanvin et al.).
3. **3D-aware masks (colour / distance / orientation).** Masks over Gaussians use albedo similarity, depth from the camera and normal–view or normal–reference angle, so paint stays off occluders and other surfaces, as in Deep Brush's Orientation slider.
   - Metric: IoU or precision of painted Gaussians against a hand-labelled target surface, and leakage onto occluders across N held-out views.
   - Baseline: a screen-space brush with no masks.
4. **Multi-view consistency plus a live web runtime.**
   - Metric: reproject the painted texture between views and measure the warping error, i.e. the photometric error of decal pixels after flow/depth reprojection. Also report brush latency in ms and FPS in three.js at 1–5M splats.
   - Baseline: per-view 2D editing lifted to 3D, which is expected to be inconsistent or slow.
5. **Stretch goal: "paint light."** Per-light grey-level masks over Gaussians modulate an added shading term computed from normals and albedo, `a·(s + Σ m_k·L_k(n))`. Evaluate with a small user study. Lanvin et al. explicitly cannot relight, so even simple additive local lights on the albedo layer differ from Splat Dissolve's "light on top of baked shading" ([radiancefields.com](https://radiancefields.com/tommy-oshimas-splat-dissolve-v4-5-adds-up-to-four-lights)).

### Inferences
- **Inferred.**
  - Contributions 1–3 plus the physical ground-truth benchmark are a credible 3–4 week scope with existing code.
  - Contribution 4 mostly comes from the viewer.
  - Contribution 5 is optional.
- **Inferred.** The physical before/after benchmark is the strongest "computational photography" element, and no prior paper in this space has one.
- **Inferred.** Cheapest viable path, without retraining Lanvin et al.:
  1. Run a single-image intrinsic model on the training views.
  2. Optimise one extra per-Gaussian albedo attribute against those maps with the geometry frozen.
  3. Set shading = rendered colour ÷ albedo per Gaussian.

  Shading is then exact by construction (the paint = 0 render is unchanged), and only the albedo quality matters.
- **Inferred.** User study: 10–20 participants doing 2AFC (which looks more like real paint?) between methods, following InstantSticker's design.

### Gaps
- I did not verify which single-image intrinsic models have public weights and suitable licenses as of Nov 2026 (e.g. RGB↔X, Careaga & Aksoy's colourful intrinsic model, DiffusionRenderer's release). Another researcher's notes should cover this.
- I did not find the RGB↔X training datasets in this session.

---

## Q3. Do these methods work better on objects or small scenes than on whole rooms, and why?

### Takeaway
Yes, by both direct and indirect evidence. The decal and texture methods with curvature support (InstantSticker, Texture-GS, GTAvatar) are object- or avatar-only and depend on good meshes or UVs. The one room-scale intrinsic 3DGS editor (Lanvin et al.) is planar-only and reports albedo blur, shading leakage, floaters and darkness-related popping. Indoor inverse-rendering papers list interreflections, area lights and occlusion as failure sources that object benchmarks largely avoid.

### Cited findings
- **Confirmed.** InstantSticker is evaluated only on object datasets (NeRF-Synthetic, Shiny Blender, DTU) and "is dependent on high-quality mesh input." [arXiv](https://arxiv.org/html/2504.06620v1)
- **Confirmed.** Texture-GS experiments are on DTU objects. [ORCA](https://orca.cardiff.ac.uk/170667)
- **Confirmed.** Lanvin et al. on real rooms:
  - The albedo predictor gives "blurry albedo maps", so albedo details appear in the shading.
  - Floaters come from blurry albedo, and popping is most visible in dark regions.
  - Only planar edits are shown, and the "fuzzy" nature of 3DGS makes editing harder.
  - There is no relighting, and interreflections are not modelled.

  [arXiv HTML](https://arxiv.org/html/2606.31637v1)
- **Confirmed.** Indoor-specific ambiguities in recent work:
  - AEGIR models area emitters to stop illumination being baked into albedo ([arXiv](https://arxiv.org/html/2606.28635)).
  - VisibilitySplat notes that incident radiance "can vanish" when surrounding structure occludes the environment map, unless secondary bounces are modelled ([arXiv](https://arxiv.org/html/2610.19847v1)).
  - GAINS reports severe geometry–reflectance–lighting ambiguity with sparse views, and mirror-like surfaces getting absorbed into albedo ([arXiv](https://arxiv.org/pdf/2512.09925)).
  - GS-ID uses diffusion priors and MLP inter-reflection to reduce ambiguity ([ICCV 2025](https://openaccess.thecvf.com/content/ICCV2025/papers/Du_GS-ID_Illumination_Decomposition_on_Gaussian_Splatting_via_Adaptive_Light_Aggregation_ICCV_2025_paper.pdf)).
  - SGS-Intrinsic (CVPR 2026) targets sparse-view indoor inverse rendering specifically ([CVF](https://openaccess.thecvf.com/content/CVPR2026/papers/Niu_SGS-Intrinsic_Semantic-Invariant_Gaussian_Splatting_for_Sparse-View_Indoor_Inverse_Rendering_CVPR_2026_paper.pdf)).
- **Confirmed.** Li et al. (CVPR 2020) note that the colour–light-intensity ambiguity in indoor scenes is hard to resolve and model occlusion and interreflections explicitly. [CVF](https://openaccess.thecvf.com/content_CVPR_2020/papers/Li_Inverse_Rendering_for_Complex_Indoor_Scenes_Shape_Spatially-Varying_Lighting_and_CVPR_2020_paper.pdf)
- **Confirmed.** DiffusionRenderer's inverse model is trained on synthetic data and evaluated on separate synthetic object and scene sets plus InteriorVerse. [arXiv](https://arxiv.org/pdf/2501.18590)

### Inferences (why rooms are harder)
- **Inferred: floaters and sparse surfaces.** Large low-texture or shiny surfaces (floors, glass, white walls) are reconstructed sparsely or with reflection "ghost" layers below the real surface. The paint then lands on floaters or ghost layers, and normals estimated from Gaussian axes are noisy, which breaks Tilt and Warp. Small objects captured on a turntable or by orbiting are densely observed from all sides.
- **Inferred: baked lighting complexity.** Rooms have several local lights, windows, cast shadows from furniture and strong colour bleeding. A single "albedo × shading" model takes the colour bleeding into shading, which is good for paint realism, but the albedo prior has to separate it, and that is where colour shift and leakage appear. Objects under a few distant lights match the image-formation assumptions of IBL methods like InstantSticker.
- **Inferred: interreflections.** Painting a large wall a strong colour should change the bounce light on nearby surfaces. No method above models this, so on room-scale edits the result will look physically incomplete. This is a limitation to state, not to solve.
- **Inferred: training-data scale for intrinsic priors.** Priors are trained mostly on synthetic objects and synthetic interiors. Real rooms with mixed lighting, glass and specular floors fall outside that distribution. Per-view predictions on wide-angle room views are also blurrier and less multi-view-consistent than on close object views, as Lanvin et al. report.
- **Inferred: recommended scope.** Demonstrate first on fabric and curved objects plus one wall region. Show a whole-room example as a qualitative stress test with an explicit failure analysis (floaters, shadow leakage, missing bounce light). A room-vs-object comparison on the same metrics would itself be a useful finding.

### Gaps
- I found no paper that directly compares the quality of the intrinsic decomposition or editing between object-scale and room-scale scenes under the same method. The object-versus-room claim rests on the scope of each paper and their stated limitations, not on a controlled study.
- I found no quantitative numbers on how often paint lands on floaters or reflection layers in indoor splats.
