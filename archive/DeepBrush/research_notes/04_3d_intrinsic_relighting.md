# 3D intrinsic decomposition, inverse rendering and relighting for Gaussian splats / NeRFs (for a "3D Deep Brush")

Researched 2026-11-19, using 15 web searches and fetches. Labels:
- **Confirmed**: read this session in a primary source (paper, project page, repo or model card).
- **Confirmed (snippet)**: seen only in a search-result summary of a primary source.
- **Prior knowledge, not re-verified**: from the researcher's background knowledge (cutoff mid-2026). The arXiv link is given but was not fetched this session. Treat these details as likely, not certain.
- **Inferred**: the researcher's own reasoning.

---

## Q1. Inverse rendering / relightable Gaussians: which handle full indoor rooms with interreflections and emitters?

### Takeaway
Most relightable-Gaussian methods (GS-IR, R3DG, GaussianShader, GIR, 3DGS-DR, DeferredGS, GI-GS, IRGS, SVG-IR, GlossyGS) were built and benchmarked on **single objects or bounded/unbounded object-centric scenes** under one distant environment map. Methods that explicitly model **indoor rooms with local emitters** are:
- older NeRF/SDF/mesh methods: FIPT, I²-SDF, NeILF++, TexIR, IRIS;
- 2025–26 Gaussian methods: AEGIR (June 2026), GS-ID (ICCV 2025), LuxRemix (CVPR 2026) and SGS-Intrinsic.

On real rooms the scores are still low: novel-view PSNR is about 18–25 dB on ScanNet++, Replica and FIPT-Real, even for the best method. Full PBR inverse rendering of a real room is not yet reliable enough to be the "albedo" source for repainting.

### Cited Findings
**2025–26 indoor-capable Gaussian methods**
- **AEGIR** ("Modeling Area Emitters for Indoor Inverse Rendering using Gaussian Splatting"), Sabae, Langsteiner, Dihlmann, Lensch (Univ. Tübingen). arXiv 2606.28635v2, June 2026 preprint. **Confirmed** — [arXiv HTML](https://arxiv.org/html/2606.28635)
  - **Representation (Confirmed):** 2DGS geometry initialised from DN-Splatter, plus a GGX PBR material (diffuse albedo, roughness, metallic).
  - **Emitters (Confirmed):** explicit local area emitters, modelled as anisotropic ellipsoids with a learnable Super-Gaussian angular falloff. They are initialised from bright pixels (DBSCAN + PCA).
  - **Rendering (Confirmed):** deferred shading with multiple importance sampling and **differentiable soft-shadow tracing through the Gaussians**.
  - **Light paths (Confirmed):** direct light plus **one** secondary bounce only. Training uses an SH proxy for the bounce; it is not full multi-bounce GI.
  - **Priors (Confirmed):** uses DiffusionRenderer pseudo-labels as a material prior.
  - **Datasets (Confirmed):** Hypersim, FIPT-Synthetic, Replica, ScanNet++ and FIPT-Real.
  - **Novel-view PSNR on real data (Confirmed):**

    | Method | ScanNet++ | Replica | FIPT-Real |
    |---|---|---|---|
    | AEGIR | 18.55 | 21.34 | 24.98 |
    | GS-ID | 18.02 | — | — |
    | NeILF++ | 17.54 | — | — |
    | IRGS | 17.48 | 13.64 | 21.23 |
    | IRIS | 15.22 | — | 21.96 |

  - **Hypersim albedo PSNR (Confirmed):** AEGIR 20.55 vs GS-ID 17.67.
  - **Training time (Confirmed):** about 55 min on an RTX 4090. Reported baselines: IRGS 50 min, GS-ID 55, IRIS 60, NeILF++ 180.
  - **Not provided (Confirmed):** render speed is not reported, and there is no code link, only the project page darkgeekms.github.io/projects/aegir.
  - **Stated limitations (Confirmed):** noisy normals cause shading artefacts; shadow cost scales with emitter count; no mirror or transparent materials.
- **GS-ID** ("Illumination Decomposition on Gaussian Splatting via Adaptive Light Aggregation"), ICCV 2025. **Confirmed (snippet)** — [CVF PDF](https://openaccess.thecvf.com/content/ICCV2025/papers/Du_GS-ID_Illumination_Decomposition_on_Gaussian_Splatting_via_Adaptive_Light_Aggregation_ICCV_2025_paper.pdf)
  - It uses diffusion-guided material priors and adaptive light aggregation. **Confirmed (snippet)**
  - The AEGIR authors reported that GS-ID's official code was unavailable and re-implemented it. **Confirmed** — [AEGIR](https://arxiv.org/html/2606.28635)
- **GI-GS** ("Global Illumination Decomposition on Gaussian Splatting for Inverse Rendering"), Chen, Lin, Zhang, ICLR 2025. **Confirmed** — [GitHub stopaimme/GI-GS](https://github.com/stopaimme/GI-GS), [ICLR paper](https://proceedings.iclr.cc/paper_files/paper/2025/file/bc97207e3979d1cc23109db0be0e8ed2-Paper-Conference.pdf)
  - Uses deferred shading. PBR is applied to direct light only; indirect light comes from efficient screen-space path tracing with occlusion. **Confirmed**
  - The code has `--indirect`, `--gamma` and `--metallic` flags. The README notes that gamma improves relighting but hurts novel-view synthesis. **Confirmed**
- **IRGS** ("Inter-Reflective Gaussian Splatting with 2D Gaussian Ray Tracing"), CVPR 2025. **Confirmed (snippet)** as cited in AEGIR and PTIR-GS — [AEGIR](https://arxiv.org/html/2606.28635), [PTIR-GS](https://arxiv.org/pdf/2606.09606)
  - It scored only 11.26 dB on AEGIR's *indoor-emitter* lighting test (vs 28.98 dB under an environment map). This shows that environment-map methods break when the light comes from local emitters. **Confirmed** — [AEGIR](https://arxiv.org/html/2606.28635)
- **LuxRemix** ("Lighting Decomposition and Remixing for Indoor Scenes"), CVPR 2026, arXiv 2601.15283. Authors: Liang, Müller, Weber, Zauss, Vijaykumar, Kontschieder, Richardt. **Confirmed (snippet)** — [arXiv](https://arxiv.org/html/2601.15283), [project](https://luxremix.github.io/)
  - A generative model splits each image into **one-light-at-a-time (OLAT)** components. These are harmonised across views and encoded into 3D Gaussians, allowing **real-time** per-light intensity and colour remixing from any viewpoint. **Confirmed (snippet)**
  - This is the closest 3D analogue to Deep Brush's "paint light" feature. **Inferred**
  - Code availability was not determined.
- **Other recent work** found only in reference lists or snippets:
  - PTIR-GS ("Path-Traced Inverse Rendering with Global Illumination in 3D Gaussian Fields", arXiv 2606.09606) — [arXiv](https://arxiv.org/pdf/2606.09606)
  - TRON ("Tracing Rays to Orchestrate a Neural Renderer for 3D Gaussian Reconstructions", arXiv 2606.11314) — [arXiv](https://arxiv.org/pdf/2606.11314)
  - GeoSplatting (arXiv 2410.24204) — [arXiv](https://arxiv.org/pdf/2410.24204)
  - GAINS (sparse-view Gaussian inverse rendering, arXiv 2512.09925) — [arXiv](https://arxiv.org/pdf/2512.09925)
  - InvSplat (feed-forward inverse scene splatting, arXiv 2607.02301) — [arXiv](https://arxiv.org/pdf/2607.02301)
  - "Casual Flash Lighting for Gaussian Splat Inverse Rendering" (arXiv 2610.06035) — [arXiv](https://arxiv.org/pdf/2610.06035)
  - "Decoupled Illumination Priors for Spatially Controllable Multi-View Indoor Scene Relighting" (arXiv 2607.08879) — [arXiv](https://arxiv.org/pdf/2607.08879)
  - LightFuse ("Relightable Interactive Gaussian Scene Reconstruction via Multi-Scan Fusion and 2D Gaussian Ray Tracing", arXiv 2608.29269) — [arXiv](https://arxiv.org/pdf/2608.29269)
  - MaterialClusterGS (palette-based materials with 2DGS, arXiv 2606.09018) — [arXiv](https://arxiv.org/pdf/2606.09018)
  - **Confirmed** only that these titles exist; their contents were not read.
- **RTR-GS** (ACM MM 2025) bakes visibility into **3D voxels** and adds indirect-lighting parameters. It combines radiance transfer with deferred reflections. **Confirmed (snippet)** — [arXiv](https://arxiv.org/html/2507.07733v2)

**Foundational Gaussian inverse-rendering methods (Prior knowledge, not re-verified; mostly objects or Mip-NeRF 360-style scenes with one environment map)**
- **GS-IR** (CVPR 2024), Liang et al.
  - Normals from depth, plus **baked occlusion/indirect light stored as SH in a volume**.
  - Has code (lzhnb/GS-IR). Tested on TensoIR synthetic and Mip-NeRF 360.
  - [arXiv 2311.16473](https://arxiv.org/abs/2311.16473)
- **Relightable 3D Gaussians / R3DG** (ECCV 2024), Gao et al.
  - Per-Gaussian normal and BRDF, plus point-based ray tracing on a BVH to **bake per-Gaussian visibility**.
  - Has code (NJU-3DV/Relightable3DGaussian).
  - The Lanvin et al. paper reports it "fails" on their room-scale synthetic scene (**Confirmed** — [arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)).
  - [arXiv 2311.16043](https://arxiv.org/abs/2311.16043)
- **GaussianShader** (CVPR 2024): simplified shading for reflective surfaces; objects. [arXiv 2311.17977](https://arxiv.org/abs/2311.17977)
- **GIR** (Gaussian Inverse Rendering, 2023/24): objects and environment-map lighting. [arXiv 2312.05133](https://arxiv.org/abs/2312.05133)
- **3DGS-DR** (SIGGRAPH 2024): deferred reflection for specular surfaces. [arXiv 2404.18454](https://arxiv.org/abs/2404.18454)
- **Physically-based / DeferredGS / GS-ROR / RNG / GlossyGS / SVG-IR / BiGS / Progressive Radiance Distillation:** all are object or object-centric, relit under distant light. Details not re-verified this session.
  - SVG-IR and GeoSplatting are listed as related work in AEGIR — **Confirmed** — [AEGIR](https://arxiv.org/html/2606.28635)
  - BiGS arXiv 2408.13370 (appeared in search results) — [arXiv](https://arxiv.org/pdf/2408.13370)

**Foundational indoor (non-Gaussian) methods (Prior knowledge, not re-verified)**
- **FIPT** (Factorized Inverse Path Tracing), SIGGRAPH 2023.
  - Indoor rooms with emitters; precomputes "shading" via path tracing.
  - Its synthetic and real datasets are now standard benchmarks: AEGIR uses FIPT-Synthetic and FIPT-Real (**Confirmed**, [AEGIR](https://arxiv.org/html/2606.28635)).
  - [arXiv 2304.05669](https://arxiv.org/abs/2304.05669)
- **IRIS** (Inverse Rendering of Indoor Scenes from LDR images): listed as CVPR 2025 (**Confirmed (snippet)**, [AEGIR refs](https://arxiv.org/pdf/2606.28635)). [arXiv 2401.12977](https://arxiv.org/abs/2401.12977)
- **I²-SDF** (CVPR 2023): SDF-based indoor intrinsic decomposition with emitters. [arXiv 2303.07634](https://arxiv.org/abs/2303.07634)
- **NeILF++** (ICCV 2023): incident light field plus interreflection. [arXiv 2303.17147](https://arxiv.org/abs/2303.17147)
- **TexIR** (CVPR 2023): large real indoor scenes on a textured mesh. [arXiv 2211.10206](https://arxiv.org/abs/2211.10206)

### Inferences
- For the target (a splatfacto capture of a real L1/lecture-room space), full PBR inverse rendering is costly (about 1 h per scene, research code, no nerfstudio export path) and still noisy (about 18–25 dB on real rooms). For **repainting only**, a "diffuse intrinsic" factorisation (albedo × shading + residual; see Q4) is simpler and more robust. **Inferred**
- Methods that use an environment map (GS-IR, R3DG, GI-GS, IRGS) assume distant light. In rooms lit by ceiling panels and windows they push local lighting into albedo or roughness, as shown by IRGS's 11 dB on the indoor-emitter test. **Inferred**, supported by the AEGIR numbers.

### Gaps
- Code and licence status for AEGIR, LuxRemix, IRGS and GS-ID could not be confirmed. AEGIR's paper gives no code link, and GS-ID's code was reported unavailable.
- "IndoorGS" and "Room-scale inverse rendering with Gaussians" were not found as specific named papers in this session's searches.
- No browser or real-time render speeds were found for any PBR indoor Gaussian method.

---

## Q2. Lifting 2D intrinsic predictions into a consistent 3D field

### Takeaway
The most directly relevant 2026 result is **Lanvin et al.** (Inria, published in PACMCGIT and presented at I3D 2026):
- They tried several per-view 2D intrinsic models and chose **DiffusionRenderer's video albedo** as the most multi-view-consistent, "even if quite blurry".
- They distil it into an **albedo Gaussian field**, then fit **shading** and **residual** Gaussian fields.

Multi-view and video models are more consistent than per-image models (RGB↔X, Intrinsic Image Diffusion). The video/multi-view models are DiffusionRenderer, MVInverse, IDArb and SViM3D. The per-image models give inconsistent albedo that needs heavy 3D fusion.

### Cited Findings
- **Lanvin, Hu, Lucas, Bousseau, Drettakis: "Intrinsic decomposition and editing of 3D Gaussian splats"** — [arXiv 2606.31637](https://arxiv.org/html/2606.31637v1), [project](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/), [ACM DL 10.1145/3804495](https://dl.acm.org/doi/10.1145/3804495)
  - **Venue and date (Confirmed):** arXiv 30 June 2026. The DOI is in PACMCGIT, and the project page lists I3D 2026.
  - **Albedo (Confirmed):** per-frame albedo comes from DiffusionRenderer. Its 57-frame clips are stitched with staggered 64-frame "Brick Diffusion" chunks. Depth comes from Depth Anything V2.
  - **Training order (Confirmed):** albedo Gaussians are trained with L1 + D-SSIM + depth + flatness losses. Then shading Gaussians are trained with albedo frozen, using I = A×S, an HDR-friendly loss in the 1/(1+I) domain, and a grey-shading regulariser. Finally residual Gaussians are spawned where error is high. The image model is **I = A×S + R**.
  - **Benchmark (Confirmed):** on a synthetic room, albedo PSNR is 29.4, against GI-GS 13.7 and R3GS 11.7. GI-GS still has better full-render PSNR (35.3 vs 31.0).
  - **Albedo quality matters (Confirmed):** using predicted instead of ground-truth albedo drops shading PSNR from 22.9 to 14.1.
  - **Known weaknesses (Confirmed):**
    - DiffusionRenderer albedo is blurry, so texture leaks into shading.
    - Albedo colours shift because DiffusionRenderer outputs are nonlinear and gamma only approximates the fix.
- **DiffusionRenderer** (NVIDIA, CVPR 2025, arXiv 2501.18590) — [project](https://research.nvidia.com/labs/toronto-ai/DiffusionRenderer/), [GitHub nv-tlabs/diffusion-renderer](https://github.com/nv-tlabs/diffusion-renderer), [HF Cosmos inverse 7B](https://huggingface.co/zianw/Diffusion_Renderer_Inverse_Cosmos_7B)
  - Video diffusion for both directions: inverse (G-buffers: albedo, normal, depth, roughness, metallic) and forward (G-buffer + environment map → video). **Confirmed (snippet)**
  - Cosmos-Transfer1-DiffusionRenderer was released 12 June 2025 as a major quality upgrade. **Confirmed (snippet)**
  - Hardware: the README recommends an A100 80 GB or RTX 4090 24 GB. **Confirmed (snippet)**
- **MVInverse** (CVPR 2026, arXiv 2512.21003) — [GitHub Maddog241/mvinverse](https://github.com/Maddog241/mvinverse), [HF weights](https://huggingface.co/maddog241/mvinverse), [project](https://maddog241.github.io/mvinverse-page/)
  - **Feed-forward multi-view** inverse rendering "in seconds". It predicts albedo, metallic, roughness, **diffuse shading** and normals from an image sequence. **Confirmed (snippet)**
  - Architecture: DINOv2 tokens with alternating global/frame attention and DPT heads. **Confirmed (snippet)**
  - Inference code released 2025-12-24; training code 2026-04-01. **Confirmed (snippet)**
  - Its licence was not checked.
- **SViM3D** (arXiv 2510.08271) reports that albedo from RGB↔X, StableMaterial and Intrinsic Image Diffusion is inconsistent across views compared with ground truth. **Confirmed (snippet)** — [arXiv](https://arxiv.org/html/2510.08271v2)
- **Intrinsic Image Fusion** (arXiv 2512.13157) uses RGB↔X as a per-view estimator, noting that it gives "multiple, but often inconsistent" candidate decompositions. It fuses them through inverse-rendering optimisation into albedo, roughness, metallic and emission **textures** (not Gaussians). **Confirmed (snippet)** — [arXiv](https://arxiv.org/html/2512.13157v1)
- **Intrinsic-GS** (Xing et al., CIC 2024) adds albedo, shading and residual attributes to each Gaussian and shows recolouring and material editing. **Confirmed (snippet)** — [PDF](https://pure.uva.nl/ws/files/233416100/CIC_2024_12_Xiaoyan--Xing-2.pdf)
- AEGIR lists related lifting/prior methods: IDArb, MatSpray (fusing 2D material knowledge into 3D), IntrinsicDiffusion, RGB↔X, MVInverse and DiffusionRenderer. **Confirmed** — [AEGIR](https://arxiv.org/html/2606.28635)
- **Foundational methods (Prior knowledge, not re-verified):**
  - IntrinsicNeRF (ICCV 2023): reflectance/shading/residual NeRF using unsupervised priors. [arXiv 2210.00647](https://arxiv.org/abs/2210.00647)
  - RGB↔X (Adobe, SIGGRAPH 2024). [arXiv 2405.00666](https://arxiv.org/abs/2405.00666)
  - Intrinsic Image Diffusion (CVPR 2024, indoor). [arXiv 2312.12274](https://arxiv.org/abs/2312.12274)
  - IDArb (ICLR 2025, arbitrary views and illuminations). [arXiv 2412.12083](https://arxiv.org/abs/2412.12083)
  - Colorful Diffuse Intrinsic (Careaga & Aksoy, SIGGRAPH Asia 2024).
  - Marigold-IID.

### Inferences
- The best practical recipe for the target follows Lanvin et al. **Inferred**
  1. Run DiffusionRenderer (Cosmos) or MVInverse on the capture frames.
  2. Distil albedo into the **existing** splat geometry: freeze positions, scales and opacities, and optimise a new per-Gaussian albedo RGB.
  3. Solve shading = (captured colour − residual) / albedo per Gaussian.
- The project uses 360° panoramas. These must first be cut into perspective views or a video-like sequence for DiffusionRenderer or MVInverse, both of which assume perspective frames. **Inferred**
- Ordering by expected multi-view albedo consistency: video/multi-view models (DiffusionRenderer, MVInverse, IDArb) > per-image diffusion (RGB↔X, IID) > optimisation-only priors (IntrinsicNeRF-style). **Inferred**, supported by the SViM3D, Lanvin and Intrinsic Image Fusion statements.

### Gaps
- No head-to-head study of DiffusionRenderer vs MVInverse albedo consistency on real indoor rooms was found.
- IID-NeRF, Intrinsic3D-GS, GaussianIntrinsic, MAIR/MAIR++, Factored-NeuS, PBR-NeRF and Uni-Renderer were not looked up this session.

---

## Q3. Diffusion relighting and neural rendering: usable offline to produce relit or repainted splats?

### Takeaway
Yes, offline. The standard pattern is:
1. Relight or re-render the captured or rendered views with a 2D/video diffusion model.
2. Distil the results back into the splat by freezing geometry and fine-tuning colour/SH. LightBridge does this with SH for 5k iterations; IllumiNeRF does the same for NeRF.

Feed-forward 3DGS relighting is emerging (LightBridge, September 2026). For **repainting**, DiffusionRenderer's forward renderer could in principle re-render edited-albedo G-buffers, but distilling per edit is not live. The interactive path is A×S factorisation (Q4).

### Cited Findings
- **DiffusionRenderer** (Q2): its forward model turns G-buffers + an environment map into photoreal video. **Confirmed (snippet)** — [HF forward Cosmos 7B](https://huggingface.co/zianw/Diffusion_Renderer_Inverse_Cosmos_7B), [GitHub](https://github.com/nv-tlabs/diffusion-renderer)
  - **Licences (sources conflict):**
    - The HF model card says NVIDIA Open Model License, commercial use allowed.
    - The GitHub README says NVIDIA Source Code License, and the SVD-based base model falls under the Stability AI Community License.
    - **Confirmed (snippet)** that the conflict exists; check the licence files before use.
- **LightBridge** ("Feed-Forward Generative Relighting for 3D Gaussian Splatting", arXiv 2609.02543, 2 September 2026) — [arXiv](https://arxiv.org/html/2609.02543)
  - A one-step latent-bridge relighting diffusion model plus a Gaussian Propagation Transformer relight a full 3DGS asset in one pass. **Confirmed (snippet)**
  - Its baseline protocol distils video-relighting outputs into 3DGS by **fixing geometry parameters and fine-tuning SH for 5,000 iterations**. **Confirmed (snippet)**
- Other relighting-to-3DGS titles appeared in reference lists only (**Confirmed** titles only):
  - Relit-LiVE (arXiv 2605.06658)
  - GR3EN (arXiv 2601.16272)
  - Light-a-Video
  - SSD-GS (scattering and shadow decomposition, arXiv 2604.13333) — [arXiv](https://arxiv.org/pdf/2604.13333)
  - LumiMotion (arXiv 2604.10994) — [arXiv](https://arxiv.org/pdf/2604.10994)
- **LuxRemix** (Q1) is the indoor-specific generative example: OLAT decomposition → 3D Gaussians → real-time per-light remixing. **Confirmed (snippet)** — [arXiv](https://arxiv.org/html/2601.15283)
- **Niantic Spatial** (September 2026, commercial beta, trade-press report) — [radiancefields.com](https://radiancefields.com/niantic-spatial-launches-gaussian-splat-relighting)
  - Uses PRT to bake shadows and AO onto an aligned mesh, then transfers the result to the splat.
  - Only the per-Gaussian SH coefficients are recomputed when lighting changes.
  - **Confirmed (snippet)**; secondary source.
- **Foundational methods (Prior knowledge, not re-verified):**
  - IllumiNeRF (NeurIPS 2024): relights each view with a diffusion model conditioned on radiance cues, then distils into a NeRF per target light; objects. [arXiv 2406.06527](https://arxiv.org/abs/2406.06527)
  - Neural Gaffer (NeurIPS 2024): object relighting diffusion with a 3D distillation demo. [arXiv 2406.07520](https://arxiv.org/abs/2406.07520)
  - DiLightNet, LightIt, RelitLRM, LuxDiT, UniRelight, Lumina, LightLab and GenLit were not re-verified. LuxDiT is cited in AEGIR as diffusion lighting estimation (**Confirmed**, [AEGIR](https://arxiv.org/html/2606.28635)).

### Inferences
- For "paint light" in 3D, two options look feasible. **Inferred**
  - **(a) LuxRemix-style:** precompute a per-light (OLAT) shading basis per Gaussian. Live relighting is then a weighted sum of basis colours, which is trivial in a shader.
  - **(b) PRT-style:** precompute per-Gaussian SH transfer vectors (PRTGS) and drive them with a painted SH light.
- Both can be precomputed offline and evaluated live in three.js. A per-light painted mask, as in Deep Brush, maps naturally onto per-Gaussian weights for each OLAT basis.
- Diffusion relighting distilled into SH costs minutes per edit, so it suits "bake a new lighting preset", not live brush strokes. **Inferred**

### Gaps
- Not determined: whether Cosmos-DiffusionRenderer has been used to re-render *edited-albedo* G-buffers of a whole room and distil them back into 3DGS. No such paper was found.
- Code and licences for LuxRemix and LightBridge were not checked.

---

## Q4. "New albedo × existing shading" repainting of splats; handling view-dependent SH

### Takeaway
Yes, this has now been published. Lanvin et al. (2026):
- factor a 3DGS room into **albedo Gaussians × shading Gaussians + residual Gaussians (SH only on the residual)**;
- recolour or retexture by **re-optimising only the albedo field while shading and residual stay frozen**;
- show that shadows and lighting are kept, where ReCoGS (tint keeps old texture and shading) and Splatshop (paint overwrites texture and shadows) fail.

Earlier, Intrinsic-GS (2024) stored albedo, shading and residual per Gaussian. Their editing has limits:
- It is limited to **planar proxies**.
- It re-optimises (it is not a live brush).
- It needs three render passes (about 100 fps on an H100).
- There is no code yet; the authors say "will release on publication".

### Cited Findings
- **Lanvin et al.** — [arXiv](https://arxiv.org/html/2606.31637v1), [project](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/)
  - **SH handling (Confirmed):** albedo and shading Gaussians use plain RGB (no SH). **Only the residual Gaussians use SH (up to 3 bands)**, which captures view-dependent effects. Each layer has its own Gaussian density and size.
  - **Editing workflow (Confirmed):**
    1. The user drags a window over a planar surface.
    2. A RANSAC proxy plane is fitted and can be adjusted with 3D widgets.
    3. The new texture is rendered onto the plane, and edited albedo images are synthesised from hemisphere viewpoints with a depth-occlusion test.
    4. The albedo Gaussians are re-optimised, with new Gaussians added on the plane. Shading and residual stay fixed.
    5. Relighting is not supported.
  - **Speed on an H100 (Confirmed):**
    - Training takes about 21–28 min, vs about 5–6 min for vanilla 3DGS.
    - Rendering runs at about 96–128 fps, vs 420–832 fps for vanilla, because each layer needs a separate render call.
    - Primitive count is about 0.76–1.40× that of 3DGS.
  - **Data (Confirmed):** three real "Basement" scenes captured with a Canon R6, plus one synthetic room. These are full indoor spaces.
  - **Stated limitations (Confirmed):**
    - planar-only editing (mesh proxies via SuGaR/MILo were suggested but not solved);
    - popping in dark regions;
    - blurry albedo, so texture leaks into shading;
    - albedo colour shift;
    - some old albedo detail still visible after an edit.
- **ReCoGS** (Rutayisire, Capodieci, Pellacini; STAG 2025; arXiv 2511.18441) — [arXiv](https://arxiv.org/abs/2511.18441), [GitHub loryruta/recogs](https://github.com/loryruta/recogs)
  - Real-time selection and recolouring of a pretrained 3DGS scene by unprojection and fine-tuning, with an interactive tool and code. **Confirmed (snippet)**
  - A tint keeps the old texture/shading but does not separate lighting from colour. **Confirmed (snippet)**, per Lanvin.
- **Splatshop** (Schütz et al., CGF / HPG 2025) — [GitHub m-schuetz/Splatshop](https://github.com/m-schuetz/Splatshop), [TU-BS](https://graphics.tu-bs.de/publications/schutz2025splatshop)
  - An editor for large splats (selection, painting, transforms; VR) handling about 100M splats on desktop and about 10M at 90 Hz in VR; VR is Windows-only. **Confirmed (snippet)**
  - Its red brush erases both texture and shadows. **Confirmed (snippet)**, per Lanvin.
- **"Reparametrizing 3D Gaussian Splatting for Real-Time Palette-based Color and Luminance Editing"** (arXiv 2609.03897) appeared in results; contents not read. **Confirmed** title only — [arXiv](https://arxiv.org/pdf/2609.03897)
- PaletteNeRF and "recolourable posterization of volumetric radiance fields" (Tojo & Umetani) are cited by Lanvin as related recolouring work. **Confirmed** — [arXiv](https://arxiv.org/html/2606.31637v1)

### Inferences
**A simpler single-set variant for a live three.js brush (Inferred)**
- Keep one Gaussian set and add per-Gaussian attributes `albedo_rgb` and `shading_rgb`, in linear space, with shading greyish.
- Keep the splatfacto **SH bands 1–3 unchanged as the residual** (view-dependent specular).
- Set `DC_colour = albedo ⊙ shading + residual_dc`.
- To paint: change `albedo_rgb` for the selected Gaussians, recompute the DC on the CPU or GPU, and re-upload the colour buffer. This is O(#painted Gaussians) per stroke, so it runs live.
- Painting a pure colour therefore produces `paint × shading`, which keeps baked shadows, AO and fabric folds, plus the original highlights from the higher SH bands.

**Caveats (Inferred)**
- **Per-Gaussian vs per-pixel product.** Multiplying per Gaussian approximates the per-pixel A×S. With alpha blending, Σ(αᵢAᵢSᵢ) ≠ (ΣαᵢAᵢ)(ΣαᵢSᵢ). Lanvin's separate-field design avoids this at the cost of 3 passes. In a browser the per-Gaussian product is probably good enough for large Gaussians on walls, but shadow edges are limited by Gaussian size.
- **Getting albedo onto existing Gaussians.** Freeze geometry and fit per-Gaussian albedo to DiffusionRenderer or MVInverse albedo images by rasterising the same splat; gsplat supports arbitrary per-Gaussian feature channels. Then set shading = (DC colour − residual_dc) / albedo, clamped and regularised to grey. Alternatively fit shading as a second feature channel with a photometric loss, as Lanvin does.
- **Colour space.** Splatfacto's DC is stored as an SH coefficient (`rgb = 0.5 + C0·f_dc`) in display (sRGB-like) space. The product should be computed in linear space. Lanvin note colour shifts from DiffusionRenderer's nonlinear output.
- **Painting light.** Store K per-light shading channels (OLAT / LuxRemix-style). Then `shading = Σ wₖ(painted mask) · Sₖ`, which a shader can evaluate live.

### Gaps
- Not determined: whether ReCoGS code is MIT/Apache, or whether Lanvin's code has been released since 30 June 2026.
- No published browser/three.js implementation of albedo×shading splat painting was found.
- Intrinsic-GS details (code, scenes) were not read beyond the snippet.

---

## Q5. Shadows and AO: ray-traced Gaussians and precomputing per-Gaussian visibility

### Takeaway
- **3DGRT and 3DGUT (NVIDIA, both in the nv-tlabs/3dgrut repo)** can trace secondary rays through Gaussians.
  - 3DGUT is now native in gsplat/nerfstudio for rasterisation; 3DGRT needs RT hardware and is not yet in nerfstudio.
  - Either could be used **offline** to bake per-Gaussian AO, visibility or shadow terms.
- **PRTGS** already stores per-splat transfer vectors in SH (diffuse) and supports soft shadows and interreflection under low-frequency light. It is the closest "precompute → live" design.
- **R3DG and GS-IR** bake visibility (per point or volume) in SH.

### Cited Findings
- **3DGUT** (CVPR 2025 oral, arXiv 2412.12507) — [project](https://research.nvidia.com/labs/toronto-ai/3DGUT/), [arXiv](https://arxiv.org/pdf/2412.12507)
  - Hybrid rendering: primary rays are rasterised with 3DGUT and secondary rays are traced with 3DGRT, enabling reflections and refractions. **Confirmed (snippet)**
  - 3DGUT is natively integrated into **gsplat** (by Ruilong Li); 3DGRT in nerfstudio was expected to take longer. gsplat and nerfstudio are Apache-2.0. **Confirmed (snippet)** — [radiancefields.com](https://radiancefields.com/nerfstudio-integrates-3dgut)
  - The 3DGRUT repo notes that 3DGRT needs RT hardware and is slower than 3DGS. **Confirmed (snippet)**
  - 3dgrut's own licence was seen only on a Gitee mirror (Apache-2.0); unverified. — [mirror](https://gitee.com/huanghone/3dgrut)
- **3DGRT** names shadows as a ray-tracing-enabled secondary effect. **Confirmed (snippet)** — [NVIDIA blog](https://developer.nvidia.com/blog/?p=99680)
- **PRTGS** (ACM MM 2024, arXiv 2408.03538) — [arXiv](https://arxiv.org/html/2408.03538v1)
  - Precomputes per-splat radiance transfer as SH vectors (diffuse) or matrices (glossy), giving real-time relighting with soft shadows and interreflections under low-frequency light. **Confirmed (snippet)**
  - Argues that plain AO cannot reproduce realistic indirect light. **Confirmed (snippet)**
- **RTR-GS** (MM 2025) bakes visibility into voxels. **Confirmed (snippet)** — [arXiv](https://arxiv.org/html/2507.07733v2)
- **AEGIR** uses differentiable soft-shadow tracing through Gaussians from area emitters; shadow cost scales with the number of emitters. **Confirmed** — [AEGIR](https://arxiv.org/html/2606.28635)
- **Niantic Spatial** bakes shadows and AO via PRT on an aligned mesh and transfers them to splat SH. **Confirmed (snippet)**; secondary source — [radiancefields.com](https://radiancefields.com/niantic-spatial-launches-gaussian-splat-relighting)
- **EVER** (exact volumetric ellipsoid rendering): prior knowledge, not re-verified. [arXiv 2410.01804](https://arxiv.org/abs/2410.01804)

### Inferences
- **For repainting, separate AO and shadow terms are unnecessary.** The captured shading (Q4) already contains the real shadows, AO and interreflection at capture time; the product albedo × shading inherits them. **Inferred**
- **Explicit visibility is only needed for:**
  - painting new lights (shadows from new light directions);
  - changing geometry.
- **For new lights, the recommended precompute is Inferred:**
  - **Per-Gaussian SH visibility or transfer** (PRTGS/R3DG-style). It can be computed offline with 3DGRT, or with a mesh proxy plus a ray tracer as Niantic does.
  - Store it as 9–16 extra floats per Gaussian. The viewer evaluates dot(transfer, light_SH) per Gaussian, which is cheap in three.js.

### Gaps
- No public code was found that bakes per-Gaussian AO from a gsplat/splatfacto PLY.
- Not determined: whether gsplat's 3DGUT path supports secondary rays (the snippets suggest not).

---

## Q6. Practical: nerfstudio/gsplat compatibility and PLY export of extra attributes for three.js

### Takeaway
None of the surveyed intrinsic or inverse-rendering methods confirmed a nerfstudio splatfacto plugin or a standard-PLY export with albedo, roughness or normal attributes. Most are forks of the original Inria 3DGS or 2DGS codebases. The practical path:
- Use gsplat or 3DGUT-in-gsplat to fit extra per-Gaussian channels on top of the existing splatfacto PLY (geometry frozen).
- Write those channels as extra PLY vertex properties.
- Load them in a custom three.js splat shader.

### Cited Findings
- Code repos confirmed to exist:
  - GI-GS: [stopaimme/GI-GS](https://github.com/stopaimme/GI-GS). **Confirmed**
  - MVInverse: [Maddog241/mvinverse](https://github.com/Maddog241/mvinverse) and [HF](https://huggingface.co/maddog241/mvinverse). **Confirmed (snippet)**
  - DiffusionRenderer: [nv-tlabs/diffusion-renderer](https://github.com/nv-tlabs/diffusion-renderer). **Confirmed (snippet)**
  - ReCoGS: [loryruta/recogs](https://github.com/loryruta/recogs). **Confirmed (snippet)**
  - Splatshop: [m-schuetz/Splatshop](https://github.com/m-schuetz/Splatshop). **Confirmed (snippet)**
  - 3DGRUT: nv-tlabs/3dgrut. **Confirmed (snippet)**
- Code not available:
  - Lanvin et al.: "will release … on publication". **Confirmed**
  - AEGIR: no code link. **Confirmed**
- gsplat (Apache-2.0) now includes 3DGUT natively. **Confirmed (snippet)** — [radiancefields.com](https://radiancefields.com/nerfstudio-integrates-3dgut)

### Inferences
- A PLY with extra float properties (e.g. `albedo_r/g/b`, `shade_r/g/b`, optional `nx/ny/nz`) stays a valid PLY. Standard loaders ignore unknown properties, but a three.js viewer such as gaussian-splats-3d would need a custom loader and shader to use them. **Inferred**
- Simplest deployment that needs no viewer shader change (**Inferred**):
  - Bake `albedo × shading` into `f_dc` and keep `f_rest`.
  - Ship albedo and shading as a side binary.
  - On each brush stroke, rewrite `f_dc` for the affected Gaussians in the viewer's splat buffer.
- Normals for a surface-aware cursor and Tilt/Warp brush mapping (as in Deep Brush) can come from three sources. **Inferred**
  - the shortest Gaussian axis;
  - 2DGS / DN-Splatter normals;
  - DiffusionRenderer or MVInverse normal maps fused into the splat.
- **Benchmarks: rooms vs objects (Inferred from the cited numbers).**
  - Object benchmarks (Stanford-ORB, TensoIR synthetic) give the GS-IR/R3DG/GI-GS family high scores.
  - Room benchmarks (Hypersim, FIPT, Replica, ScanNet++) show albedo PSNR of about 20 dB and real novel-view PSNR of about 18–25 dB, even for the 2026 state of the art (AEGIR).
  - On a synthetic room, Lanvin's diffusion-lifted albedo (29.4 dB) beats GI-GS and R3DG (14 and 12 dB) by a wide margin.
  - For rooms, diffusion-lifted intrinsic layers currently beat physically based inverse rendering for albedo.

### Gaps
- Per-repo licences were not checked, except the DiffusionRenderer conflict and gsplat/nerfstudio Apache-2.0.
- No repository was found that exports relightable or intrinsic Gaussians to a three.js-ready format.
- Stanford-ORB and InteriorVerse leaderboard numbers were not collected this session.
