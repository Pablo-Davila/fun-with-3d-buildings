# Prior art: child Gaussians for sharp stamps/decals/text with inherited shading (2023 to Nov 2026)

Claim under test: "child Gaussians at decal resolution + albedo from the stamp + shading copied from the parent + parent attenuated, done live (training-free, in a browser)."
Criteria: (a) local spawn without full retrain; (b) on-surface placement; (c) inherited or separate shading; (d) parent attenuated/hidden; (e) live/interactive.
Tags: **Confirmed** = read in the paper, project page or code. **Inferred** = my reasoning, or not verified in a primary source.

## Q1. Which works come closest, and how exactly?

### Takeaway
The nearest is Lanvin et al. (I3D 2026 / PACMCGIT). It spawns new albedo Gaussians on a RANSAC proxy plane under an edit and leaves a **separate shading Gaussian set** untouched, which covers (a), (b) and (c). But it **re-optimises** the whole albedo set for N iterations (default 1000) instead of working live, and it never explicitly attenuates parents (d). No other work found spawns surface children for a decal and copies the parent's shading.

### Cited Findings

**1. Lanvin, Hu, Lucas, Bousseau, Drettakis: "Intrinsic decomposition and editing of 3D Gaussian splats". PACMCGIT 9(1) Art. 10, May 2026 (I3D 2026). arXiv 2606.31637, submitted 30 Jun 2026. DOI 10.1145/3804495.**
- Represents albedo, shading and view-dependent residual as **independent Gaussian sets** (Confirmed) — [arXiv abs](https://arxiv.org/abs/2606.31637)
- Edit flow from the paper (Confirmed): the user edits a planar surface in one view. The method will "spawn additional albedo Gaussians on the textured proxy plane by randomly sampling 20% of the pixels covered by the edit", "placed in 3d space using the proxy depth". It then "re-optimize[s] the albedo Gaussians" on several synthesised edited views, "while keeping the shading and residual Gaussians untouched" — [arXiv HTML](https://arxiv.org/html/2606.31637v1)
- Code details (Confirmed by reading `gaussian_viewer.py` and `gs_viewer/widgets/complex_edit.py` via `gh api`) — [repo](https://github.com/graphdeco-inria/intr_decomp_3dgs):
  - The proxy plane comes from `fit_plane_ransac(points, n_iterations=100, threshold=0.01)` on world positions sampled under the selection. It is oriented toward the camera, and the user can rescale or rotate it with sliders.
  - `init_edition_gaussians(alpha_mask, frac_pixels=0.4, ...)` samples `int(alpha_mask.sum()*frac_pixels)` edit pixels at random and unprojects them through the proxy plane's position buffer.
    - The children are **isotropic**: scale = sqrt of nearest-neighbour distance (`distCUDA2`), identity rotation, SH degree 0, colour initialised to **grey 0.5** (not the stamp colour), opacity logit 1.
    - They are appended to the albedo set with `add_pretrained_gaussians`.
    - Note that the code default is 40%, while the paper says 20%.
  - Ground truth per sampled view = `alpha_edit * rgb_edit + (1-alpha_edit) * rendered_albedo`.
  - `reoptimize_merge_multiview` then calls `albedo_gaussians.enable_params()` and runs Adam over the **whole albedo set**. The loss is L1 + 0.2·DSSIM + 0.1·mean scale, with an optional depth loss. It runs for `optimization_iterations` (slider default 1000, range 1 to 10000) in a background thread.
  - Parents are not explicitly attenuated or pruned. Any fade comes implicitly from the optimisation.
- Timing: the paper gives no edit-specific timing. The only figures are about 6 min for albedo training, on an H100 (Confirmed) — [arXiv HTML](https://arxiv.org/html/2606.31637v1)
- Stated limitation: "a practical solution for edits on planar surfaces, requiring some user interaction". Non-planar proxies are left as future work (Confirmed) — [arXiv HTML](https://arxiv.org/html/2606.31637v1)
- Licence: Inria non-commercial research licence (`LICENSE.md`; GitHub reports NOASSERTION), plus the original 3DGS licence (Confirmed) — [repo](https://github.com/graphdeco-inria/intr_decomp_3dgs)
- The paper contrasts itself with SplatShop: painting there "does not involve any optimization" and a red brush "erases both" shading and texture (Confirmed via search snippet of the paper) — [arXiv HTML](https://arxiv.org/html/2606.31637)
- Scorecard: (a) yes but with optimisation; (b) yes, RANSAC plane; (c) yes, through a separate shading field rather than copied per parent; (d) no; (e) interactive UI but offline optimisation, not live.

**2. Zheng, Tan, Zhang, Wang, Guibas, Wetzstein, Wang Yifan: "SplatPainter: Interactive Authoring of 3D Gaussians from 2D Edits via Test-Time Training". ECCV 2026. arXiv 2512.05354 (v1 Dec 2025, v2 Jun 2026).**
- Feed-forward model plus test-time training (TTT) that predicts attribute updates on a compact Gaussian representation (Confirmed) — [arXiv](https://arxiv.org/abs/2512.05354), [project](https://y-zheng18.github.io/SplatPainter/)
- Local refinement: it updates GS tokens in the edited region "by adding an extra TTT layer, then merge the two token sets", "effectively doubling the number of Gaussians to introduce additional fine-grained structures" (Confirmed) — [arXiv HTML v2](https://arxiv.org/html/2512.05354v2)
- Timing: about 0.3 s per local edit, about 0.06 s per relighting update, and about 1.5 s preprocessing per asset, on an A100 (Confirmed) — [arXiv HTML v2](https://arxiv.org/html/2512.05354v2)
- Limitation: "does not introduce new geometry". It is evaluated on TexVerse object assets, not captured scenes. No shading/albedo split for paint-over, and no code link found (Confirmed) — [arXiv HTML v2](https://arxiv.org/html/2512.05354v2)
- Scorecard: (a) yes, local doubling with learned weights, no per-scene optimisation; (b) not surface-constrained (Inferred); (c) no; (d) not described; (e) yes, sub-second.

**3. Pandey, Hu, Fuji Tsang, Perel, Singh, Shugrina: "Painting with 3D Gaussian Splat Brushes". SIGGRAPH 2025 (Conference Papers, DOI 10.1145/3721238.3730724) plus a Real-Time Live! demo.**
- Brushes are subsets of captured Gaussians. Stamps are placed rigidly along a 3D spline built from surface hits, then non-rigidly deformed to the curvature. "A background process fixes seams between stamps using diffusion inpainting" (Confirmed) — [project](https://splatpainting.github.io), [SIGGRAPH history](https://history.siggraph.org/?p=217393)
- The project page does not mention relighting or harmonising brush shading to the canvas, nor hiding canvas Gaussians (Confirmed absence on the page; the full PDF, 32 MB, could not be parsed). The brush therefore most likely carries its baked capture lighting (Inferred).
- Code: [nv-tlabs/SplatPainting](https://github.com/nv-tlabs/SplatPainting). Apache-2.0, except `deps/gsplats` under the Inria/MPII non-commercial licence (Confirmed from the README).
- Scorecard: (a) yes, adds Gaussians live; (b) yes, on the surface along the spline; (c) no inherited shading; (d) unknown; (e) yes, real time.

**4. Schütz et al.: "Splatshop: Efficiently Editing Large Gaussian Splat Models". CGF 2025 (HPG 2025).**
- VR/desktop toolbox for selection, deletion, painting, duplication and asset libraries on up to 100M splats (10M at 90 Hz in VR) (Confirmed) — [TU Wien](https://www.cg.tuwien.ac.at/research/publications/2025/schuetz-2025-splatshop/)
- Painting recolours existing splats without optimisation and, per Lanvin et al., "erases" shading (Confirmed via Lanvin) — [arXiv HTML](https://arxiv.org/html/2606.31637)
- Code at github.com/m-schuetz/Splatshop, per the TU Wien record (not opened).
- Scorecard: (e) only; (a)–(d) no.

**5. Baert et al.: GTAvatar. Computer Graphics Forum (Eurographics 2026), arXiv 2512.09162.**
- Each Gaussian's tangent frame is embedded in the UV space of a FLAME template. Albedo, roughness, specular and normal maps are shared textures sampled per pixel. Shading is deferred Cook-Torrance under a learned env map. Edits, including "overlay of sharp decals", are texture edits "without additional optimization". Rendering runs at more than 170 FPS (static) on an A5000 (Confirmed) — [arXiv HTML](https://arxiv.org/html/2512.09162v1), [CGF](https://onlinelibrary.wiley.com/doi/10.1111/cgf.70351)
- No new Gaussians are spawned. It is avatar- and template-mesh-specific (Confirmed). Decals inherit lighting through the BRDF (Inferred, consistent with the paper's edit-and-relight results).
- Scorecard: (a) no spawning (texture instead); (b) yes, via a mesh template; (c) yes, through a separate shading model; (d) not applicable; (e) yes. It solves the same problem with textures instead of children, but needs a template mesh.

**6. Per-Gaussian texture methods (an alternative to spawning children).**
- GStex (Rong et al., arXiv 2409.12954): a texture map per 2D Gaussian encodes spatially varying albedo, and the paper shows "texture painting and procedural re-texturing" (Confirmed) — [arXiv](https://arxiv.org/abs/2409.12954)
- Textured Gaussians (Chao et al., Stanford/Meta, arXiv 2411.18625; CVPR 2025 per my recollection, Inferred): alpha/RGB/RGBA texture per 3D Gaussian. No editing results found (Confirmed) — [arXiv](https://arxiv.org/pdf/2411.18625)
- BBSplat (arXiv 2411.08508): learnable textured billboard primitives (Confirmed) — [arXiv](https://arxiv.org/pdf/2411.08508)
- Texture-GS (Xu et al., arXiv 2403.10050; ECCV 2024 per my recollection, Inferred): a UV-mapping MLP plus Taylor expansion plus a learnable texture. Its main editing demo is texture swapping, in real time on a 2080 Ti (Confirmed) — [arXiv](https://arxiv.org/abs/2403.10050)
  - Its texture holds the full appearance rather than albedo, so swapping also replaces the shading (Inferred).
- Scorecard for the group: these give sharp detail without new primitives, but they need training with textures from the start. None separates shading for decals except GTAvatar.

**7. Mesh-based decals.**
- InstantSticker (Zhang et al., AAAI 2025, 39(10):10311–10319): a mesh pipeline with ARAP UV unfolding, a neural texture, an IBL/Disney BRDF, and an optimised **shadow factor**. It argues that 3DGS "often perform[s] poorly" for decals (Confirmed) — [AAAI](https://ojs.aaai.org/index.php/AAAI/article/view/33119), [arXiv](https://arxiv.org/abs/2504.06620v1)
- Scorecard: (b) and (c) in spirit, but it is not Gaussian-based and needs reconstruction training.

**8. Text-driven editors that densify edited regions.**
- GaussianEditor (Chen et al., arXiv 2311.14521, CVPR 2024): semantic tracing plus hierarchical densification. Older generations are constrained, and an edit takes 5–10 min (Confirmed) — [arXiv](https://arxiv.org/html/2311.14521v4)
- GaussianEditor (Wang et al., Huawei, arXiv 2311.16037): optimises only Gaussians inside a text-derived RoI (Confirmed) — [arXiv](https://arxiv.org/html/2311.16037v1)
- DGE (Chen, Laina, Vedaldi, ECCV 2024): built on GaussianEditor and TokenFlow, with masked local edits (Confirmed) — [GitHub](https://github.com/silent-chen/DGE)
- Scorecard: (a) only with optimisation over minutes; (b)–(e) no.

**9. Object insertion with lighting transfer (which deals with the shading of new content).**
- GraftRay (arXiv 2610.37036, Oct 2026): path-traces inserted **meshes** together with the 2DGS/3DGS scene for shading and shadows (Confirmed) — [arXiv](https://arxiv.org/abs/2610.37036)
- LightHarmony3D (arXiv 2603.29209): illumination/shadow harmonisation for mesh insertion into 3DGS (Confirmed) — [arXiv](https://arxiv.org/html/2603.29209)
- D3DR (arXiv 2503.06740): diffusion-based adjustment of an inserted object's Gaussians (Confirmed) — [arXiv](https://arxiv.org/abs/2503.06740)
- TranSplat (arXiv 2503.22676): training-free SH radiance transfer to relight transferred objects (Confirmed) — [arXiv](https://arxiv.org/html/2503.22676v5)
- Scorecard: (c) for whole objects only. They do not use per-parent shading copies or decal-scale children.

**10. Browser and consumer tools.**
- SuperSplat 3.0 (PlayCanvas, Sep 2026, WebGPU): brush and sphere selection painting on surfaces (Confirmed) — [CG Channel](https://www.cgchannel.com/2026/09/playcanvas-releases-supersplat-editor-3-0/)
- Quick GS Editor on Spark (Tijerín): "Project maps images or viewport snapshots onto a splat cloud from the camera" and has a clone stamp (Confirmed) — [radiancefields.com](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)
  - It recolours existing splats, with no new children and no shading separation (Inferred from the description).

**11. Other 2026 items found that do not match.**
- PaveSplat (arXiv 2611.26045, Nov 2026, ACCV 2026): feed-forward, surface-aligned covariances; no editing (Confirmed) — [arXiv](https://arxiv.org/abs/2611.26045)
- Palette-based colour/luminance reparametrisation (arXiv 2609.03897): recolouring only (Confirmed from title) — [arXiv](https://arxiv.org/pdf/2609.03897)

### Inferences
- **Verdict for the exact combination: not found.** Each part is partially done:
  - (a) and (b): Lanvin et al. spawn on a proxy plane; NVIDIA stamps onto the surface.
  - (c): Lanvin et al. and GTAvatar use a separate shading field; neither copies the parent Gaussian's shading into children.
  - (e): SplatPainter, NVIDIA and Splatshop are live, but none preserves shading.
  - (d): no work explicitly attenuates parent Gaussians under a decal.
- Overall rating: **partially done.** The nearest work is Lanvin et al. 2026, followed by GTAvatar, SplatPainter and NVIDIA Splat Brushes.
- Defensible novelty deltas versus Lanvin et al.:
  - Training-free and live in a browser, with no 1000-iteration re-fit.
  - Children initialised with the stamp albedo rather than grey 0.5 plus optimisation.
  - Children oriented flat on the parent's tangent plane, not isotropic.
  - Per-child shading copied from the parent, with no separately trained shading Gaussian set; shading = colour ÷ albedo stored per Gaussian.
  - Explicit attenuation of the parent.
  - Works on non-planar captured surfaces without a RANSAC plane.
- Risks to the claim:
  - Lanvin's separate shading set already gives the "decal keeps the scene's lighting" effect. A reviewer may call per-parent shading copying an engineering variant of it.
  - GTAvatar already does sharp decals with preserved lighting, through textures.
  - The novelty is best framed as "training-free, live, per-parent shading inheritance for surface children on generic captured splats".

### Gaps
- The NVIDIA Splat Brushes PDF (32 MB) could not be parsed, so its handling of lighting mismatch and canvas occlusion is unverified beyond the project page.
- The DGE paper's densification behaviour was not checked. SIGGRAPH Asia 2026 proceedings were not specifically searched. Extended web searches for "Gaussian decal", "sticker Gaussians", "text on Gaussian splats" and "logo insertion 3DGS" returned no matching paper.
- The venue years for Textured Gaussians and Texture-GS are not verified from primary sources.
- The SplatPainter code licence was not found, as no repo is linked.
- Lanvin et al. have a paper/code discrepancy on spawn fraction: 20% in the paper versus a 0.4 default in the code.
