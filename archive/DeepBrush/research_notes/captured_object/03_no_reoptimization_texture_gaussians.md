# Painting Gaussian splats without per-edit re-optimisation: closed-form lifting, direct painting, textured and mesh-bound Gaussians (2024 – Nov 2026)

Research date: 2026-11-19. Each claim is marked **Confirmed** (read in a primary source: arXiv page/HTML, project page, GitHub API/licence file) or **Inferred** (my reasoning, or only seen in secondary summaries). Licences were checked through the GitHub API and the LICENSE files on 2026-11-19. "Inria/MPII 3DGS licence" means the original gaussian-splatting non-commercial research licence. It is fine for a class project and not for commercial use.

## Q0. Direct answer: "Do we need re-optimisation per edit? Can't we just predict the colour at that point and paint over it?"

### Takeaway
No. Per-edit re-optimisation is not needed for brush colour. Several shipped tools (Splatshop, Spark SplatEdit) and 2026 papers (Instant Colorization, the palette reparametrisation for SIGGRAPH Asia 2026, SplatPainter) set or solve Gaussian colours directly in milliseconds to about 1 s. Direct painting has three hard limits:
1. **Resolution.** You cannot paint detail finer than the existing Gaussians. A sharp decal needs new, small Gaussians or a texture-bearing primitive.
2. **Bleeding.** Alpha blending mixes several Gaussians into each pixel, so per-Gaussian edits bleed.
3. **Shading.** Naive overwrites erase the baked-in shading. Lanvin et al. show this explicitly for Splatshop.

The fix for shading is an offline intrinsic precompute: store albedo and shading separately, then multiply at render time. Per-edit optimisation is not the fix. Lanvin et al. re-optimise per edit because they lift a single-view 2D albedo edit into multi-view-consistent 3D. They do not need it to assign colour.

### Cited Findings
- **Confirmed.** Splatshop's painting "does not involve any optimization": it directly paints the Gaussians that a 3D brush intersects. Lanvin et al. report that painting red in SplatShop "erases both the shading and the texture" / "overwrites both texture and shadows". — [Lanvin et al. arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)
- **Confirmed.** In Lanvin et al., an edit works like this:
  - The user picks a planar region. RANSAC fits a proxy plane to the most-contributing Gaussians.
  - The edited albedo is rendered from virtual views on a hemisphere.
  - The albedo Gaussians are re-optimised with their Eq. 5 loss; the shading Gaussians stay untouched.
  - "We spawn additional albedo Gaussians on the textured proxy plane by randomly sampling 20% of the pixels covered by the edit in the edited view."
  - Source: [arXiv 2606.31637 v1 (30 Jun 2026, CC BY 4.0; DOI 10.1145/3804495, PACMCGIT/I3D)](https://arxiv.org/html/2606.31637v1)
- **Not confirmed.** The figures "~1000 iterations per texture-plane edit / 221 for the drawing brush" from the brief do **not** appear in arXiv v1. I grepped the HTML for "iteration" and only found the training densification schedule. The repo README describes only a "selection-box → texture plane → multi-view re-optimization" flow and does not mention a drawing brush. The numbers may come from the I3D camera-ready, the supplement or the video. — [graphdeco-inria/intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs)
- **Confirmed.** The SIGGRAPH Asia 2026 palette paper names the core blending problem: in prior per-Gaussian ("primitive-space") palette methods, "alpha-blending breaks per-Gaussian sparsity and causes edits to bleed into unintended regions." It also reports that the baseline "2D edit then finetune SH" adds 5.2 s of finetuning per edit and gives novel-view artefacts, because supervision exists only in the edited view. — [Chao & Gingold arXiv 2609.03897](https://arxiv.org/html/2609.03897); summarised in [search result](https://arxiv.org/pdf/2609.03897)

### Inferences
- **Inferred.** "Predict the colour and paint over it" works well when:
  - the target colour is low-frequency compared with Gaussian size (a brush tint), and
  - the colour is applied to *albedo* (then multiplied by stored shading), not to the final RGB.
- **Inferred.** For a sharp decal or text you must add resolution (spawn small Gaussians, or use textured primitives). That step is still closed-form; it needs no optimisation loop.
- **Inferred.** An optional short refine (a few hundred iterations on a GPU) only pays off for two things: cleaning bleed across depth edges, and making a decal view-consistent where spawned Gaussians overlap old ones.

### Gaps
- Exact per-edit iteration counts and timings for Lanvin's editor are not in the arXiv text.

---

## Q1. Training-free / closed-form lifting of 2D edits and features to Gaussians

### Takeaway
A 2D stroke painted in a few views can be turned into per-Gaussian colours in about 2 ms per view per channel (LUDVIG-style weighted averaging) or in about 1 s for a whole scene with SH (Instant Colorization's per-Gaussian normal equations). Both use the renderer's own alpha-blending weights. Both blur at the Gaussian scale, and both mislabel large or semi-transparent Gaussians that straddle a boundary.

### Cited Findings
- **LUDVIG** (Marrie, Menegaux, Arbel, Larlus, Mairal; arXiv 2410.14462, Oct 2024; **ICCV 2025**). **Confirmed.**
  - Formula: f_i = Σ_(d,p) w̄_i(d,p)·F_(d,p), where w_i = α_i·∏_(j<i)(1−α_j) is normalised over all pixels the Gaussian touches (f = D⁻¹WᵀF).
  - It uses the 3DGS renderer itself with colours swapped for features, at "about 2 ms per image and feature dimension."
  - Adds optional graph diffusion over DINOv2 similarity.
  - Limitations: depends on 3DGS quality; specular scenes and semi-transparent floaters are a problem.
  - Sources: [arXiv HTML](https://arxiv.org/html/2410.14462v5); [ICCV 2025 poster](https://iccv.thecvf.com/virtual/2025/poster/293)
- **LUDVIG code:** [naver/ludvig](https://github.com/naver/ludvig). Custom licence: "Copyright (C) 2024, 2025 Inria and Naver Corporation", which you must accept to use. **Confirmed** (GitHub licence file).
- **FlashSplat** (Shen, Yang, Wang, NUS; **ECCV 2024**, arXiv 2409.08270). **Confirmed.**
  - Rendered 2D masks are a linear function of per-Gaussian labels, so the label assignment is an integer LP that can be solved in closed form ("single step").
  - About 30 s, roughly 50× faster than prior methods.
  - Adds a background bias for noise robustness.
  - Sources: [ECCV page](https://www.ecva.net/papers/eccv_2024/papers_ECCV/html/3300_ECCV_2024_paper.php); [arXiv](https://arxiv.org/abs/2409.08270v1)
- **FlashSplat code:** [florinshen/FlashSplat](https://github.com/florinshen/FlashSplat), Inria/MPII 3DGS licence. **Confirmed.**
- **Instant Colorization of Gaussian Splats** (Lieber, Mock, Wandel; arXiv 2604.17155, 18 Apr 2026; preprint). **Confirmed.**
  - Per Gaussian, it solves visibility-weighted least squares with the normal equation: c_i = (Y_iᵀV_iY_i + w_iΛ)⁻¹Y_iᵀV_iĈ_i.
  - c_i are **SH coefficients** (degree 3 for colour, 0 for segmentation), with Tikhonov regularisation per band.
  - Visibility is d(image)/d(colour_i), so occlusion and transparency come from alpha blending.
  - About 1 s on an RTX 4090 (relighting, first iteration), versus 40–50 s for Adam-type optimisers.
  - Limitations: ill-posed for Gaussians seen in few views; wrong labels at boundaries; only linear (SH) colour models; "not yet real-time."
  - Code: [dlieber01/Instant-Colorization-of-Gaussian-Splats](https://github.com/dlieber01/Instant-Colorization-of-Gaussian-Splats), under the Inria/MPII 3DGS licence file.
  - Sources: [arXiv abs](https://arxiv.org/abs/2604.17155); [HTML](https://arxiv.org/html/2604.17155)
- **Reparametrizing 3DGS for Real-Time Palette-based Color and Luminance Editing** (Chao & Gingold; arXiv 2609.03897, 3 Sep 2026; **SIGGRAPH Asia 2026**, Kuala Lumpur, Dec 1–4). **Confirmed.**
  - Briefly finetunes a pretrained vanilla 3DGS so that SH encode view-dependent *palette weights*.
  - Decomposes in *view space* after splatting, then edits with IRLS + damped block-coordinate descent "in tens of milliseconds."
  - Supports palette edits, tone curves and pixel-level colour constraints ("click a pixel, make it blue").
  - Bakes back into vanilla 3DGS: palette edits in closed form, tone-curve edits in seconds.
  - Limitation: the finetuning stage is needed once per scene.
  - Code: [tedchao/ReparamGS-Palette](https://github.com/tedchao/ReparamGS-Palette) (licence not checked).
  - Source: [arXiv HTML](https://arxiv.org/html/2609.03897)
- **SplatPainter: Interactive Authoring of 3D Gaussians from 2D Edits via Test-Time Training** (Zheng, Tan, Zhang, Wang, Wang Yifan (Adobe), Guibas, Wetzstein (Stanford); arXiv 2512.05354, v2 24 Jun 2026; venue not stated). **Confirmed.**
  - A feed-forward, state-aware model that takes an existing 3DGS asset plus 2D edited views (paint-overs/graffiti, zoom-in super-resolution, relit views) and outputs updated Gaussian attributes.
  - Speed: about 0.3 s per local edit after about 1.5 s of per-asset preprocessing, on one A100. Baselines: 3DGS optimisation 323 s.
  - For local edits it ray-casts to the voxels hit first and "effectively doubles the Gaussians in that local region" for finer detail.
  - Trained on Objaverse/TexVerse **objects**; no real captured scenes were evaluated.
  - The internal timings are somewhat inconsistent (Table 1 ≈ 2.18 s).
  - No code or weights mentioned.
  - Source: [arXiv HTML](https://arxiv.org/html/2512.05354)
- **Gaussian Grouping** (ECCV 2024) is a learned-identity baseline, not closed-form. Code: [lkeab/gaussian-grouping](https://github.com/lkeab/gaussian-grouping), Apache-2.0 (**Confirmed** via GitHub API). I did not research it further.

### Inferences
- **Inferred.** A painted stroke can be lifted with LUDVIG's formula. Render the stroke's RGB and mask from the current view (plus 2–4 nearby virtual views if the stroke is drawn on a 3D surface). Then accumulate w_i·rgb and w_i per Gaussian in one splatting pass (a few ms in CUDA). In WebGL this needs a custom "feature render" pass. Results:
  - Gaussians fully under the stroke take its colour.
  - Gaussians straddling the stroke edge take a *blended* colour, so the edges are soft at the Gaussian-footprint scale.
  - Large background Gaussians that only partly overlap the stroke get partial tints. A threshold on Σw_i (the fraction of a Gaussian's total contribution that lies inside the mask) limits this.
- **Inferred.** Lifting into SH (Instant Colorization) matters only if you want view-dependent paint. For paint on albedo, write only the DC term and zero (or keep) the higher bands.

### Gaps
- No paper evaluates LUDVIG-style lifting specifically for *RGB paint strokes*. Its artefacts are inferred from its segmentation results.
- Instant Colorization's view count and real-time feasibility are not stated.

---

## Q2. Direct per-Gaussian painting in 3D (brush volume + visibility)

### Takeaway
This is what current tools ship:
- Splatshop: CUDA/VR, MIT, brush-intersection painting.
- Spark SplatEdit: browser/three.js, MIT, SDF-shape RGBA edits evaluated at splat centres, live.
- SuperSplat: MIT, selection-based editing. I did not confirm a paint brush.
- NVIDIA's SIGGRAPH 2025 Splat Brushes: stamps *captured splat content* along a surface spline.

None of them splits large Gaussians for painting. Splatshop's workaround is "centre" intersection mode, which avoids selecting nearby large splats. Lanvin et al. and SplatPainter *add* Gaussians in edited regions.

### Cited Findings
- **Splatshop: Efficiently Editing Large Gaussian Splat Models** (Schütz, Peters, Hahlbohm, Eisemann, Magnor, Wimmer; **CGF 44 / HPG 2025**). **Confirmed.**
  - Toolbox: selection, deletion, painting, transforms.
  - First VR-capable editor; up to about 100M splats; about 90 fps in VR up to about 10M splats.
  - Sources: [TU-BS page](https://graphics.tu-bs.de/publications/schutz2025splatshop); [HPG slides](https://highperformancegraphics.org/untracked/2025/presentations/Pa4b_1_splatshop_hpg.pdf)
- **Splatshop README.** **Confirmed.**
  - Painting is bound to the `b` key.
  - "No Spherical Harmonics due to large mem req. with modest gains."
  - Brush intersection mode "center" "avoids selecting nearby large splats."
  - No splitting is mentioned.
  - Needs CUDA 12.4 and an RTX 4070+; VR via OpenVR on Windows only.
  - Licence: MIT (Copyright 2025 Markus Schütz), with sub-licences taking precedence.
  - Sources: [GitHub](https://github.com/m-schuetz/Splatshop); [LICENSE.md](https://raw.githubusercontent.com/m-schuetz/Splatshop/main/LICENSE.md)
- **Spark SplatEdit** (three.js splat renderer). **Confirmed.**
  - Each edit evaluates an RGBA + XYZ-displacement field *at each splat centre*.
  - The field comes from blended SDF shapes (sphere, box, capsule, plane, …).
  - Blend modes: MULTIPLY (default), SET_RGB, ADD_RGBA, with `softEdge` and `sdfSmooth`.
  - Changes "apply immediately".
  - No texture or decal parameters are documented.
  - Licence: MIT ([sparkjsdev/spark](https://github.com/sparkjsdev/spark), very active: pushed 2026-11-19).
  - Source: [Spark docs](https://sparkjs.dev/docs/splat-editing/)
- **Painting with 3D Gaussian Splat Brushes** (Pandey, Hu, Fuji Tsang, Perel, Singh, Shugrina; U Toronto + NVIDIA; **SIGGRAPH 2025** Conference Papers, DOI 10.1145/3721238.3730724; also Real-Time Live! 2025). **Confirmed.**
  - Workflow: select a subset of Gaussians as a brush → fit a 3D spline to the first-hit surface points → place stamps rigidly along it → deform each stamp non-rigidly to follow the spline.
  - A *background* diffusion-inpainting process repairs seams between stamps.
  - Real-time "even with hundreds of thousands of splats per brush."
  - Sources: [project page](https://splatpainting.github.io); [SIGGRAPH blog](https://blog.siggraph.org/2026/02/painting-with-reality.html/)
- **SplatPainting code:** [nv-tlabs/SplatPainting](https://github.com/nv-tlabs/SplatPainting). Apache-2.0 except `deps/gsplats/` (Inria/MPII non-commercial). **Confirmed** (licence file).
- **SuperSplat:** [playcanvas/supersplat](https://github.com/playcanvas/supersplat), MIT, very active. **Confirmed** via GitHub API. My search did not find documentation of a paint brush (**Gap**).
- **Lanvin et al.** spawn new albedo Gaussians at 20% of the edited pixels, placed at proxy-plane depth. The size is not specified. During training they seed residual Gaussians by unprojecting 1% of pixels where gt − albedo·shading > 0.1. **Confirmed.** — [arXiv HTML](https://arxiv.org/html/2606.31637v1); [README](https://github.com/graphdeco-inria/intr_decomp_3dgs)

### Inferences
- **Inferred.** For the "3D Deep Brush" brush, use this recipe:
  1. Ray-cast to the first surface hit.
  2. Take Gaussians whose centres are inside the brush sphere *and* pass a visibility test (centre depth ≤ rendered depth + ε, or LUDVIG weight > τ in the current view).
  3. Optionally test |normal · view| for Deep Brush's normal masks.
  4. Write the albedo DC term.
- **Inferred.** For Gaussians whose screen footprint is much larger than the brush:
  - either leave them unchanged (Splatshop's "centre" approach), or
  - spawn child Gaussians on the surface at brush resolution. Copy the parent's shading, set the new albedo, make them flat (2DGS-like) and orient them by the local normal. Optionally reduce the parent's opacity under the stroke.
  - This is the closed-form analogue of Lanvin's 20% pixel spawning and SplatPainter's local Gaussian doubling.

### Gaps
- Whether SuperSplat (late 2026) has a colour brush is unverified.
- No paper found that does explicit local *splitting* of large Gaussians for painting.

---

## Q3. Texture-parameterised Gaussians (paint into a texture, not into per-Gaussian colour)

### Takeaway
Textured-primitive methods (GStex, Textured Gaussians, BBSplat, Gaussian Billboards, HDGS, Content-Aware Texturing, TextureSplat, LGTM, "Bake It Till You Make It") store sub-primitive detail in per-primitive textures, and several work on real captured scenes. Only GStex and Texture-GS demonstrate editing or painting. Painting into *per-primitive* texture tiles is instantaneous (a texel write) but has no seamless global UV space. Texture-GS's learned global UV is the most "paintable" design, but it is object/DTU-scale and from 2024. These methods require retraining the scene in their representation (offline, acceptable). Browser viewers do not support them out of the box.

### Cited Findings
- **GStex** (Rong, Chen, Bahmani, Kutulakos, Lindell; **WACV 2025**, arXiv 2409.12954). **Confirmed.**
  - Per-2D-Gaussian texture maps decouple appearance from geometry.
  - Shown for "scene appearance editing and re-texturing" (whiteboard test).
  - Code: [victor-rong/GStex](https://github.com/victor-rong/GStex), Apache-2.0 (GitHub API).
  - Sources: [CVF](https://openaccess.thecvf.com/content/WACV2025/html/Rong_GStex_Per-Primitive_Texturing_of_2D_Gaussian_Splatting_for_Decoupled_Appearance_WACV_2025_paper.html); [arXiv](https://arxiv.org/abs/2409.12954)
- **Textured Gaussians for Enhanced 3D Scene Appearance Modeling** (Chao et al.; **CVPR 2025**, arXiv 2411.18625). **Confirmed.**
  - Per-Gaussian alpha / RGB / RGBA textures with a *fixed total texel budget*, so more Gaussians means smaller textures.
  - Real scenes: Mip-NeRF 360, T&T, Deep Blending, and custom captures including "Chair".
  - No editing demo.
  - Code: [bchao1/textured_gaussians](https://github.com/bchao1/textured_gaussians), Apache-2.0.
  - Source: [project page](https://textured-gaussians.github.io)
- **BBSplat: BillBoard Splatting** (Svitov et al.; **ICCV 2025**, arXiv 2411.08508). **Confirmed.**
  - Textured planar primitives with learnable RGB and alpha maps; drop-in replacements for Gaussians.
  - Code: [david-svitov/BBSplat](https://github.com/david-svitov/BBSplat), Inria/MPII 3DGS licence file (plus a BSD-3 file per a mirror).
  - Source: [arXiv](https://arxiv.org/html/2411.08508v4)
- **Texture-GS** (Xu et al.; **ECCV 2024**, arXiv 2403.10050). **Confirmed** (secondary summary of the abstract).
  - A UV-mapping MLP sends Gaussian centres to a *global* 2D texture, with a Taylor expansion at ray–Gaussian intersections.
  - Supports global texture swapping and fine-grained texture editing in real time on an RTX 2080 Ti on DTU.
  - The edit quality depends on the learned UV MLP.
  - No official code found.
  - Sources: [ECCV poster](https://eccv2024.ecva.net/virtual/2024/poster/581); [arXiv](https://arxiv.org/abs/2403.10050)
- **Content-Aware Texturing for Gaussian Splatting** (Papantonakis, Kopanas, Durand, Drettakis; **EGSR 2025**, arXiv 2512.02621). **Confirmed.**
  - Per-2D-Gaussian textures with adaptive texel resolution, on captured real scenes.
  - No editing mentioned.
  - Code: [graphdeco-inria/gs-texturing](https://github.com/graphdeco-inria/gs-texturing), custom (Inria) licence.
  - Source: [arXiv](https://arxiv.org/abs/2512.02621)
- **TextureSplat** (**3DV 2026**, arXiv 2506.13348). **Confirmed** (repo summary).
  - Per-primitive albedo, metallic, roughness and tangent-space normal maps on 2DGS, for reflective scenes.
  - Source: [maeyounes/TextureSplat](https://github.com/maeyounes/TextureSplat)
- **LGTM: Less Gaussians, Texture More: 4K Feed-Forward Textured Splatting** (**ICLR 2026**, arXiv 2603.25745). **Confirmed.**
  - Predicts per-primitive RGBA textures feed-forward.
  - A reconstruction method, not editing.
  - Sources: [arXiv](https://arxiv.org/abs/2603.25745v1); [project](https://yxlao.github.io/lgtm/)
- **Bake It Till You Make It: Ultrafast Spatial Texture-Atlas Splatting** (Kelkar, Niedermayr, Petkov, Engel, Westermann; arXiv 2607.13808, Jul/Sep 2026; preprint). **Confirmed.**
  - 2D surfels carry low-frequency, view-dependent colour.
  - View-*independent* high-frequency texture is baked from a hash grid into a **hardware texture atlas**, one texture fetch per fragment.
  - 2,700–4,400 FPS with the hardware rasteriser.
  - Editing is not discussed.
  - Project: [nilkel.github.io/bitymi](https://nilkel.github.io/bitymi/)
  - Source: [arXiv](https://arxiv.org/abs/2607.13808)
- **PointGT: Simultaneous Geometry and Texture Editing for Point-Based Representations** (Zhang, Shramko, Srinivasan, Li; **ECCV 2026**, arXiv 2609.03341). **Confirmed.**
  - A point-based representation plus a *learned UV mapping* for high-resolution texture editing, combined with geometry deformation.
  - Object-focused ("object geometry and appearance").
  - Project: [zvict.github.io/pointgt](https://zvict.github.io/pointgt/)
  - Source: [arXiv](https://arxiv.org/abs/2609.03341)
- **UVGS** (Rai et al., **CVPR 2025**, arXiv 2502.01846). **Confirmed.**
  - Spherical UV mapping of Gaussians into image-like attribute maps, used for generation, compression and inpainting.
  - Not a paintable surface texture.
  - Source: [arXiv](https://arxiv.org/pdf/2502.01846)
- **Gaussian Billboards** (arXiv 2412.12734) and **HDGS** (arXiv 2412.01823) are textured 2DGS variants that appeared in search. I did not examine them in detail. **Confirmed** (existence only). — [Gaussian Billboards](https://arxiv.org/pdf/2412.12734); [HDGS](https://arxiv.org/pdf/2412.01823)

### Inferences
- **Inferred.** Per-primitive textures *can* hold a sharp decal. Project the decal onto the surface, and for each textured primitive under it, write texels at the ray–primitive intersection UVs. This is a GPU compute pass at interactive rates.
- **Inferred.** Seams appear where neighbouring primitives overlap, because each one blends its own texel. A decal has to be written into every overlapping primitive, weighted consistently, or it ghosts.
- **Inferred.** With a fixed texel budget (Textured Gaussians), texel density on a chair surface may be lower than decal detail, so a per-scene upscale (Content-Aware Texturing's adaptive resolution) helps.
- **Inferred.** None of these formats renders in Spark or other three.js splat viewers without a custom shader. "Bake It Till You Make It", which uses the hardware rasteriser and a single atlas, is the most WebGL-friendly design, but it has no code yet.

### Gaps
- No textured-Gaussian paper reports live painting latency.
- I found no 2026 paper that demonstrates a decal or text painting UI on textured Gaussians of a real captured scene.

---

## Q4. Mesh-bound / hybrid Gaussians and triangle splatting

### Takeaway
Binding Gaussians to a mesh UV atlas, so that you paint the texture and the splat follows, is mature for **avatars**: GTAvatar (EG 2026) states that texture edits need no further optimisation. It is rare for **real scenes**. MILo gives a good mesh from a splat. Triangle Splatting+ and MeshSplatting give game-engine meshes, but with per-vertex/SH colour and lower quality than 3DGS. The "best of both worlds" is not yet available off the shelf for captured scenes.

### Cited Findings
- **GTAvatar: Bridging Gaussian Splatting and Texture Mapping for Relightable and Editable Gaussian Avatars** (Baert et al.; arXiv 2512.09162; **Eurographics 2026**, CGF). **Confirmed.**
  - 2D Gaussians are bound to FLAME triangles and embedded in one UV texture space; the rasteriser samples the UV texture.
  - Texture edits need no further optimisation.
  - Regularisation is needed because naive UV embedding gives discontinuous textures.
  - Head avatars only.
  - Sources: [arXiv](https://arxiv.org/pdf/2512.09162); [Inria team page](https://team.inria.fr/virtus/eurographics-2026-paper-bridging-gaussian-splatting-and-texture-mapping-for-relightable-and-editable-gaussian-avatars/)
- **MILo: Mesh-In-the-Loop Gaussian Splatting** (Guédon, Gomez, Maruani, Gong, Drettakis, Ovsjanikov; **SIGGRAPH Asia 2025** / TOG; arXiv 2506.24096). **Confirmed.**
  - Extracts a detailed mesh during splat optimisation.
  - Code: [Anttwo/MILo](https://github.com/Anttwo/MILo), Inria/MPII 3DGS licence.
  - Source: [arXiv](https://arxiv.org/html/2506.24096v2)
- **Triangle Splatting** (arXiv 2505.19175) and **Triangle Splatting+** (arXiv 2509.25122). **Confirmed** (secondary summaries).
  - Opaque triangles with shared vertices; import into game engines with no post-processing; about 400 FPS on a laptop.
  - Code: [trianglesplatting/triangle-splatting](https://github.com/trianglesplatting/triangle-splatting) and [trianglesplatting2/triangle-splatting2](https://github.com/trianglesplatting2/triangle-splatting2), both Apache-2.0 (GitHub API).
  - Sources: [TS+ summary](https://www.emergentmind.com/papers/2509.25122); [TS arXiv](https://arxiv.org/pdf/2505.19175)
- **MeshSplatting** (arXiv 2512.06818, Dec 2025). **Confirmed** (secondary summaries).
  - Connected, opaque, coloured meshes via restricted Delaunay; per-vertex (SH) colour, no UV texture export found.
  - A later Triangle-Splatting-SLAM paper says its mesh quality is lower than other mesh-reconstruction methods and it is sensitive to initialisation.
  - Sources: [HF page](https://huggingface.co/papers/2512.06818); [TS-SLAM](https://arxiv.org/pdf/2605.31419)
- **Other hybrids found** (existence/abstract only). **Confirmed.**
  - MesoSplats (IEEE TVCG 2026): coarse base mesh plus embedded Gaussians with texture features sampled from the mesh surface; texture synthesis. — [DOI](https://doi.org/10.1109/tvcg.2026.3708491)
  - Hybrid Mesh-Gaussian indoor (IJCAI 2025): textured mesh for flat texture-rich areas, Gaussians elsewhere; aimed at efficiency. — [arXiv 2506.06988](https://arxiv.org/abs/2506.06988)
  - Texture-Guided Gaussian-Mesh Joint Optimization (arXiv 2511.03950): vertex–Gaussian binding for material and geometry editing of objects. — [arXiv](https://arxiv.org/html/2511.03950v2)
  - UniMGS (arXiv 2601.19233): mesh + 3DGS in a single rasterisation pass. — [arXiv](https://arxiv.org/pdf/2601.19233)

### Inferences
- **Inferred.** For a chair-in-context capture, a practical hybrid is a *paint proxy*, not a rendering replacement:
  1. Extract a MILo / 2DGS mesh offline.
  2. UV-unwrap it (xatlas).
  3. Bind each Gaussian to its nearest triangle and barycentric coordinate.
  4. Paint into the mesh UV texture with standard Flat/Tilt/Warp decal maths.
  5. Each Gaussian samples the paint texture at its bound UV. Small Gaussians get point-sampled detail; large ones get a texture-averaged value.

  This gives instant edits and correct decal wrapping, but resolution is still limited to Gaussian size unless new small Gaussians are spawned on the mesh under the decal.
- **Inferred.** Triangle-splatting meshes are an alternative if the user accepts mesh-like quality. The user prefers splat quality, so these are probably a fallback.

### Gaps
- No 2025–26 paper was found that binds Gaussians of a *real captured scene* to a mesh UV atlas for painting. Avatars and objects dominate.

---

## Q5. Feed-forward 3D editing (2025–26): near-instant local edits?

### Takeaway
Feed-forward editors are not yet near-instant for local paint on an existing real capture:
- FluSplat: about 20 s on an H200, text-driven, rebuilds from 2 views.
- SplatPainter: about 0.3 s per local edit, but trained on objects with no released code found.
- The palette method: tens of ms, but colour-grading-style edits only, not decals.

### Cited Findings
- **FluSplat: Sparse-View 3D Editing without Test-Time Optimization** (arXiv 2604.20038, 21 Apr 2026; venue not stated). **Confirmed.**
  - Input: two views plus a text instruction, pose-free; output: a new 3DGS in one forward pass.
  - About 20 s on one H200.
  - Does not start from an existing splat and is not a manual paint tool.
  - Limitations: reflections, inconsistent fine textures, two-view only, fine-tuned on RE10K.
  - No code mentioned.
  - Source: [arXiv HTML](https://arxiv.org/html/2604.20038)
- **SplatPainter** (see Q1): about 0.3 s per local edit on an existing 3DGS asset; objects only. **Confirmed.** — [arXiv](https://arxiv.org/html/2512.05354)
- **Reparametrised palette editing** (see Q1): tens of ms per edit after a one-off finetune. **Confirmed.** — [arXiv](https://arxiv.org/html/2609.03897)

### Inferences
- **Inferred.** For a class project, feed-forward editors are not the path to instant decals. They are relevant only as an optional "make it consistent" refine (SplatPainter-style) if code appears.

### Gaps
- Code/weights availability for SplatPainter and FluSplat is unconfirmed.

---

## Q6. Trade-offs and practical answer: fastest high-quality (a) brush colour, (b) sharp decal, (c) shading preservation

### Takeaway
Do the expensive parts once, offline:
- an intrinsic decomposition (albedo × shading per Gaussian, or albedo Gaussians plus separate shading Gaussians as in Lanvin et al.), and
- optionally a mesh/UV paint proxy.

At edit time in the browser, write albedo directly:
- **(a) Brush colour:** a per-Gaussian albedo write (brush volume + visibility), at ms speed.
- **(b) Decal / text:** spawn small flat Gaussians on the surface under the decal (closed-form, at most a few thousand) or use a texture proxy.
- **(c) Shading:** render = albedo × stored shading.

An optional GPU refine (a closed-form least-squares recolour in about 1 s, or a few hundred Adam iterations) is worth offering for decals, for blending seams and fixing bleed. It is not needed for brush colour.

### Cited Findings
- **Trade-off 1: Gaussian size vs decal detail.** Lanvin et al. add Gaussians because "user edits might contain details not present in the original albedo". SplatPainter doubles local Gaussians for finer detail. Textured Gaussians / GStex exist because a constant-colour primitive cannot hold sub-primitive detail. **Confirmed** — [Lanvin](https://arxiv.org/html/2606.31637v1); [SplatPainter](https://arxiv.org/html/2512.05354); [GStex](https://arxiv.org/abs/2409.12954)
- **Trade-off 2: many Gaussians blend per pixel.** Per-Gaussian edits "bleed into unintended regions" because alpha blending breaks per-Gaussian sparsity. The palette paper fixes this with a view-space decomposition. Instant Colorization reports wrong labels on boundary-straddling Gaussians. **Confirmed** — [palette](https://arxiv.org/html/2609.03897); [Instant Colorization](https://arxiv.org/html/2604.17155)
- **Trade-off 3: view-dependent SH.**
  - Splatshop drops SH entirely ("modest gains").
  - Instant Colorization solves all SH bands in closed form.
  - The palette method encodes view-dependent palette weights in SH.
  - Lanvin et al. give residual (view-dependent) Gaussians up to 3 SH bands, separate from albedo.
  - **Confirmed** — [Splatshop README](https://github.com/m-schuetz/Splatshop); [Instant Colorization](https://arxiv.org/html/2604.17155); [Lanvin](https://arxiv.org/html/2606.31637v1)
- **Trade-off 4: shading preservation.**
  - Direct paint (Splatshop) erases shading.
  - ReCoGS-style tint keeps shading and texture.
  - Intrinsic albedo editing removes the texture but keeps shading and cast shadows. On real scenes, errors in albedo prediction leave some detail behind.
  - Lanvin's limitations: albedo diffusion is blurry and can put texture into shading; renders at 96–128 FPS vs 420–832 FPS for 3DGS; training 28.5 min vs 6.2 min for 3DGS on Basement 1.
  - **Confirmed** — [Lanvin](https://arxiv.org/html/2606.31637v1)
- **Spark's SplatEdit MULTIPLY mode** multiplies existing RGBA by a colour. **Confirmed** — [Spark docs](https://sparkjs.dev/docs/splat-editing/)

### Inferences
- **Inferred.** MULTIPLY is a crude shading-preserving tint (it keeps luminance variation but cannot lighten dark albedo). It is a usable zero-precompute baseline in three.js.
- **Inferred. Recommended pipeline for the "3D Deep Brush":**
  1. **Offline (Colab A100/L4):**
     - Train the splat; prune floaters.
     - Compute per-Gaussian albedo a_i, either with Lanvin's code or by lifting a 2D intrinsic diffusion model's albedo maps with LUDVIG / Instant-Colorization least squares.
     - Store shading as s_i = c_i / a_i (DC term) and keep the higher SH bands as a view-dependent residual.
     - Also store per-Gaussian normals (from the shortest axis or a MILo/2DGS mesh), so normal and depth masks are cheap.
  2. **Live brush (browser):**
     - Select Gaussians by brush volume plus visibility (rendered-depth test), optionally masked by albedo colour, depth or normal.
     - Set a_i' = paint, render a_i'·s_i + residual SH.
     - Cost is a buffer update: milliseconds.
  3. **Live decal / text:**
     - Project the decal (Flat = planar projection, Tilt = projection along the surface normal, Warp = geodesic/UV mapping on a proxy mesh).
     - Spawn flat child Gaussians at decal-texel spacing (e.g. 2–5 mm) on the surface. Copy shading from the nearest parent and set albedo from the decal; hide or attenuate the parent under opaque decal pixels.
     - This is closed-form and gives sharp edges, but it increases the Gaussian count.
  4. **Optional refine (seconds, GPU):**
     - Run a few hundred iterations on only the new and nearby Gaussians against renders of the "intended" image, to fix bleed and seams.
     - Or one closed-form least-squares recolour (about 1 s on an RTX 4090 per Instant Colorization).
     - Worth it for decals near depth edges; not needed for brush colour.

### Gaps
- No published system combines intrinsic-preserving albedo writes, sub-Gaussian decals and a browser viewer. The pipeline above is unvalidated.
- Expected visual quality of spawned decal Gaussians against Lanvin's re-optimised edits has not been measured anywhere.
