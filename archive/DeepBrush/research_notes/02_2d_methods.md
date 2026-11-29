# 2D image methods for a Deep-Brush-style painter (intrinsic recolour, geometry-following decals, relighting), as per-view priors for 3DGS

Research date: 2026-11-19. Labels: **Confirmed** = a cited source states it. **Inferred** = my reasoning, or background knowledge I did not re-verify this session.

## Context: what Deep Brush is and what is already public

### Takeaway
Adobe has published no paper or method details for Deep Brush. An MIT-licensed open-source clone, **Inkray** (2026), already wires today's best open 2D models into a Deep-Brush-like tool. It is the most concrete "what works today" reference.

### Cited Findings
- **Confirmed.** The Deep Brush team is Iliyan Georgiev (lead), Nathan Carr, Giorgio Gori, Tuanfeng Wang, Daichi Ito, Sam Sartor and Adria Navarro. The Labs page lists no papers and does not say how the decomposition is done. "Try now" links to projectdeepbrush.adobelabs.com. — [Adobe Labs: Project Deep Brush](https://labs.adobe.com/sneaks/deep-brush)
- **Confirmed.** Press coverage: Deep Brush "uses AI to infer properties such as shape, color and lighting from a single image". It has flat/tilt/warp modes, and Adobe's examples include logos on curved bottles. It is getting an initial public release on Adobe Labs, with no guarantee of a product. — [DPReview](https://www.dpreview.com/news/adobes-showing-off-experimental-features-that-may-shape-the-future-of-photoshop/); [Adobe blog, MAX 2026 Sneaks](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks)
- **Confirmed.** Inkray ("open-source, geometry- and lighting-aware photo editor", inspired by Deep Brush; MIT licence, © 2026) uses:
  - Geometry: **MoGe-3** for depth, points, normals and intrinsics (CUDA only, not macOS), with Apple **Depth Pro** as fallback.
  - Normals: **Marigold Normals v1.1** (cross-platform) or **Marigold V2 Normals** (Linux/CUDA) for refinement.
  - Intrinsics: **Marigold IID-Lighting v1.1** (albedo, shading, residual) or **IID-in-the-Wild** (Careaga & Aksoy; non-commercial). Albedo-only models (**Marigold V2 Albedo**, **Latent Intrinsics**, CC BY-NC-SA) also work: shading = photo / albedo, and the remainder becomes the residual.
  - Projection: planar (local plane fit) or curved (geodesic distances on a 2.5D mesh), with a 2D fallback.
  - Lighting modes: Flat / Shading / Texture. Painting composites on the GPU in real time.
  - Marigold uses 4 LCM steps by default. Marigold V2 needs about 17 GB VRAM at 1024² and a 43 GB first download. The default geometry input edge is 1024 px.
  - — [GitHub IAMSebyi/inkray](https://github.com/IAMSebyi/inkray)

### Inferences
- **Inferred.** Deep Brush's Warp mode is probably the same idea as Inkray's "geodesic on a 2.5D mesh": a parameterization (exponential map or geodesic polar coordinates) built on the depth-derived mesh. In 3DGS this transfers directly, because the splat already supplies the surface.
- **Inferred.** Adobe's in-house RGB↔X / IntrinsicEdit line and Careaga-style colourful-shading decompositions are the likely internal ingredients, but nothing confirms it.

### Gaps
- No Adobe paper or technical report for Deep Brush was found, so the internal models are unknown.

---

## 1. Intrinsic decomposition (albedo / diffuse shading / specular or residual)

### Takeaway
For editing that keeps the lighting, the best open single-image decomposers with a **3-layer output (albedo × shading + residual)** are:
- **Careaga & Aksoy "Colorful Diffuse" / IID-in-the-Wild** (TOG/SIGGRAPH Asia 2024): fast, high resolution, colourful shading, academic-only licence.
- **Marigold-IID-Lighting v1.1** (2025): OpenRAIL++-M, about 768 px effective resolution.
- **Marigold V2 albedo** (SIGGRAPH Asia 2026) is newer and more accurate on HyperSim, but albedo only.

No single-image method is multi-view consistent. The one 2026 3DGS intrinsic-editing paper explicitly rejected single-image estimators and used **DiffusionRenderer** (video diffusion) for consistent per-frame albedo.

### Cited Findings
**Careaga & Aksoy (SFU)**
- **Confirmed.** "Intrinsic Image Decomposition via Ordinal Shading": ACM TOG 43(1), 2023. "Colorful Diffuse Intrinsic Image Decomposition in the Wild": ACM TOG 43(6), Art. 178, 19 Nov 2024 (SIGGRAPH Asia 2024). — [ACM DL 2023](https://dl.acm.org/doi/10.1145/3630750); [ACM DL 2024](https://dl.acm.org/doi/10.1145/3687984)
- **Confirmed.** The Colorful method outputs diffuse albedo, **colourful diffuse shading** (several coloured illuminants and interreflections) and a **specular residual** ("models the specularities and visible light sources"). It works by removing first the single-colour-illumination assumption, then the Lambertian one. Stated applications: specularity removal and per-pixel white balance. — [Project page](https://yaksoy.github.io/ColorfulShading/)
- **Confirmed.** Code is at github.com/compphoto/Intrinsic, loaded with `load_models('v2')`. Outputs: `hr_alb`, `dif_shd`, and `residual` (split into `neg_res`/`pos_res`).
  - Licence: academic use only, **patent pending**, commercial licensing via the SFU TLO.
  - A Colab notebook and an HF Space exist.
  - No 2025/26 model updates.
  - — [GitHub compphoto/Intrinsic](https://github.com/compphoto/Intrinsic)
- **Confirmed.** Follow-up: **"Physically Controllable Relighting of Photographs"** (Careaga & Aksoy, SIGGRAPH 2025, arXiv 2508.05626).
  - Pipeline: CID (Colorful) intrinsics, then a MoGe point cloud triangulated into a mesh with CID albedo as its texture, then a path trace in Blender/Mitsuba, then a neural renderer that turns the render into a realistic relit image.
  - Speed: preprocessing (MoGe + CID) takes about **2 s at 512²**, then each relight about **0.7 s**. The authors measured RGB↔X at about 6 s per 512² image.
  - Limitations: geometry covers only visible surfaces, so light leaks; rendering is diffuse only; portraits (skin/hair) are hard.
  - I found no code link.
  - — [arXiv 2508.05626](https://arxiv.org/html/2508.05626v1); [project page](https://yaksoy.github.io/PhysicalRelighting)
- **Confirmed.** I found no new 2025–26 *decomposition* paper by Careaga & Aksoy. — [search summary; project page](https://yaksoy.github.io/intrinsic/)

**Marigold IID (ETH, PRS)**
- **Confirmed.** Paper: "Marigold: Affordable Adaptation of Diffusion-Based Image Generators for Image Analysis", arXiv 2505.09358 (2025).
  - The **Appearance** model gives albedo + roughness + metallicity (InteriorVerse).
  - The **Lighting** model gives albedo + diffuse shading + non-diffuse residual (HyperSim).
  - — [arXiv 2505.09358](https://arxiv.org/pdf/2505.09358); [HF appearance card](https://huggingface.co/prs-eth/marigold-iid-appearance-v1-1)
- **Confirmed.** The Lighting v1.1 model card:
  - Model: I = A·S + R. Input sRGB, outputs **linear**. Fine-tuned from SD2.
  - Scheduler: DDIM, 1–50 steps.
  - Effective resolution about **768 px** (resize the long side to 768).
  - Uncertainty maps need an ensemble of more than 2.
  - Licence **CreativeML Open RAIL++-M**.
  - In diffusers as `MarigoldIntrinsicsPipeline`.
  - — [HF model card](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1); [diffusers docs](https://huggingface.co/docs/diffusers/v0.33.0/api/pipelines/marigold)
- **Confirmed.** **Marigold V2** (arXiv 2609.08084, 8 Sep 2026, accepted to TOG / SIGGRAPH Asia 2026):
  - Built by fine-tuning **Qwen-Image-Edit-2509** (a DiT) into a **single-step** predictor.
  - The albedo model on HyperSim scores PSNR 20.78 / SSIM 0.811 / LPIPS 0.195, versus Marigold IID-Lighting v1.1 at PSNR 18.21.
  - Weights: HF `huawei-bayerlab/marigold-v2-0`. ComfyUI has native support.
  - — [arXiv 2609.08084](https://arxiv.org/pdf/2609.08084); [HF](https://huggingface.co/huawei-bayerlab/marigold-v2-0)

**RGB↔X (Adobe, SIGGRAPH 2024)**
- **Confirmed.** Zeng et al., Adobe Research + UCSB.
  - Unified diffusion for RGB→X (albedo, normal, roughness, metallic, irradiance) and X→RGB.
  - Code: github.com/zheng95z/rgbx. Weights: HF `zheng95z/rgb-to-x` and `zheng95z/x-to-rgb`.
  - Licence: **Adobe Research License** (non-commercial research, revocable).
  - — [GitHub](https://github.com/zheng95z/rgbx); [HF LICENSE](https://huggingface.co/zheng95z/rgb-to-x/raw/main/LICENSE); [project](https://zheng95z.github.io/publications/rgbx24)
- **Confirmed.** Speed: about 6 s per 512² image (as measured by Careaga & Aksoy). — [arXiv 2508.05626](https://arxiv.org/html/2508.05626v1)

**Kocsis et al. "Intrinsic Image Diffusion" (CVPR 2024) and IntrinsiX**
- **Confirmed.**
  - Generative indoor material estimation. It samples several albedo/roughness/metallic explanations per image.
  - SD2 fine-tuned on InteriorVerse. It uses OmniData for geometry and then optimizes the lighting.
  - Code: GitHub Peter-Kocsis/IntrinsicImageDiffusion. Tested on RTX 3090/A4000.
  - — [CVPR paper](https://openaccess.thecvf.com/content/CVPR2024/papers/Kocsis_Intrinsic_Image_Diffusion_for_Indoor_Single-view_Material_Estimation_CVPR_2024_paper.pdf); [project](https://peter-kocsis.github.io/IntrinsicImageDiffusion)
- **Confirmed.** IntrinsiX (Kocsis et al., arXiv 2025) is text-to-PBR *generation*, not image decomposition. The paper promised code and weights. Release status was not verified. — [project](https://peter-kocsis.github.io/IntrinsiX)

**Others**
- **Confirmed.** IntrinsicAnything (ZJU3DV, ECCV 2024): diffusion priors for inverse rendering of **objects** under unknown illumination. Apache-2.0, with single-view inference code released. — [ECCV](https://www.ecva.net/papers/eccv_2024/papers_ECCV/html/7782_ECCV_2024_paper.php); [repo summary](https://awesome.ecosyste.ms/projects/zju3dv.github.io%2FIntrinsicAnything%2F)
- **Confirmed.** LumiNet (arXiv 2412.00177, rev. Sep 2025) is indoor relighting via latent intrinsics. Code status unconfirmed. LumiX (arXiv 2512.02781) is text-to-intrinsic generation. — [LumiNet arXiv](https://arxiv.org/abs/2412.00177v3); [LumiX](https://arxiv.org/pdf/2512.02781)
- **Confirmed.** FlowIID (arXiv 2601.12329, Jan 2026, IIT Gandhinagar) is single-step albedo/shading via latent flow matching with a compact model. A third-party summary reports MIT-Intrinsic albedo MSE 0.0040 (not verified against the paper). Code status unknown. — [arXiv](https://arxiv.org/html/2601.12329v1)
- **Confirmed.** "Albedo Estimation via Latent Bridge Matching" (Corbi et al., arXiv 2609.09884, Sep 2026, CIC 2026) is a low-cost-inference albedo estimator conditioned on shading. No code or comparisons are listed on the abstract page. — [arXiv](https://arxiv.org/abs/2609.09884)
- **Confirmed.** Materialist (arXiv 2501.03717) is physically based editing using single-image inverse rendering. — [arXiv](https://arxiv.org/pdf/2501.03717)

**Multi-view consistency and the 3DGS link**
- **Confirmed.** Lanvin, Hu, Lucas, Bousseau, Drettakis, **"Intrinsic decomposition and editing of 3D Gaussian splats"** (arXiv 2606.31637, 30 Jun 2026, PACMCGIT):
  - Albedo prior: per-frame albedo from **DiffusionRenderer** (video diffusion), because single-image methods showed "significant inter-frame inconsistencies that degrade 3D reconstruction quality".
  - Representation: separate albedo, shading and residual Gaussians (the residual uses SH ≤3), I = A×S + residual. Depth Anything V2 regularizes the geometry.
  - Editing: recolouring removes the texture "without altering the shading and cast shadows". Compared against ReCoGS and SplatShop.
  - Speed: training 20–28 min on H100 (versus 5–6 min for 3DGS). Rendering 96–128 FPS.
  - Limitations: edits shown only on planar proxies; the albedo prior is blurry; texture leaks into shading; slight colour shift because the video model's output is not perfectly linear.
  - Code: "will release on publication".
  - — [arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)
- **Confirmed.** DiffusionRenderer (NVIDIA, CVPR 2025):
  - Code released 11 Jun 2025. A Cosmos-based version followed 12 Jun 2025: a 7B inverse model producing G-buffers from image or video.
  - Hardware: A100 / Linux.
  - Licence: NVIDIA Source Code License, with the forward model "non-commercial". Press claims of Apache/Open Model License conflict with this.
  - — [GitHub nv-tlabs/diffusion-renderer](https://github.com/nv-tlabs/diffusion-renderer); [HF inverse Cosmos 7B](https://huggingface.co/zianw/Diffusion_Renderer_Inverse_Cosmos_7B); [project](https://research.nvidia.com/labs/toronto-ai/DiffusionRenderer)

### Inferences
- **Inferred: which method fits which subject.**
  - **Indoor scenes:** Marigold-IID-Lighting and RGB↔X were trained on HyperSim/InteriorVerse indoor synthetic data, which fits Grimes-type interiors. Careaga's CID handles coloured multi-illuminant light and keeps high-resolution detail.
  - **Objects:** IntrinsicAnything was built for objects.
  - **People/fabric:** No method here is portrait-specialized. Careaga's own relighting paper flags skin and hair as a weakness. Diffusion models (Marigold) tend to bake fabric fold shading into albedo less than older methods do, but this is not benchmarked.
- **Inferred.** The 3-layer (A, S, R) output matters for Deep-Brush painting. Paint should replace A, then be multiplied by S, with R (highlights) added back so that specular highlights survive on top of the paint. Albedo-only models force a shading estimate of I/A, which blows up for dark albedo.
- **Inferred.** For a splat, distil per-view A/S/R into Gaussians (as in Lanvin et al.). The multi-view fusion averages away per-view inconsistency, so a fast single-image model (CID, Marigold-IID) plus 3D fusion may be acceptable even if it is not consistent per view. Lanvin et al. found otherwise for *reconstruction quality*, so a video model (DiffusionRenderer) is the safer prior when GPU memory allows.

### Gaps
- I found no benchmark (IIW/MAW/ARAP) table directly comparing CID, Marigold-IID, Marigold V2 and RGB↔X in one place.
- No runtime figures for Marigold-IID or CID alone. CID+MoGe together take about 2 s at 512².
- Code release of IntrinsiX, LumiNet, FlowIID and Careaga relighting is unverified. Stable-Intrinsics and MAGIC were not covered.

---

## 2. Depth and normals

### Takeaway
For sharp, fold-level normals, the 2025–26 candidates are:
- **MoGe-2/MoGe-3** (MIT; points + normals + intrinsics; MoGe-3 adds fine-detail 3D refinement, released Aug 2026).
- **Marigold V2 normals** (single-step DiT, NYUv2 mean angular error 16.6°).
- **StableNormal** (Apache-2.0, 18.6°).

For a splat system, depth matters less, because the splat has geometry. 2D normals mainly serve as per-view regularizers and as cursor/mask priors.

### Cited Findings
- **Confirmed.** MoGe (CVPR'25 oral): code MIT (the DINOv2 part Apache-2.0).
  - MoGe-2 emphasizes "significant improvement of visual sharpness". `Ruicheng/moge-2-vitl-normal` (about 331M) outputs normals.
  - Caution: Meta's "HyDen MoGe v2 surface-normal" checkpoint is a different model under the FAIR Noncommercial licence.
  - — [GitHub microsoft/MoGe](https://github.com/microsoft/moge); [arXiv 2507.02546](https://arxiv.org/abs/2507.02546v1); [HF HyDen](https://huggingface.co/facebook/hyden-mogev2-surface-normal)
- **Confirmed.** **MoGe-3** (arXiv 2607.17967, Tsinghua + MSR) keeps the MoGe-2 architecture and adds "self-guided sparse volumetric refinement" for fine-detail metric point maps. It outputs normals.
  - Checkpoints: 370M and 1.25B.
  - Release: the README says 2026-08-18; an earlier snapshot said "coming soon".
  - — [arXiv 2607.17967](https://arxiv.org/html/2607.17967v2); [ComfyUI MoGe docs](https://docs.comfy.org/tutorials/utility/moge)
- **Confirmed.** Depth Anything 3 (arXiv 2511.10647, ByteDance Seed): any-view geometry.
  - Licences: DA3-Small (0.08B) and Base (0.12B) are Apache-2.0. Mono/Metric-Large (0.35B) are reported Apache-2.0, but some sources conflict. Any-view Large (0.35B), Giant (1.15B) and Nested (1.40B) are **CC BY-NC 4.0**.
  - One benchmark reports a metric-depth average δ1 of 0.918.
  - — [DA3 README](https://raw.githubusercontent.com/ByteDance-Seed/Depth-Anything-3/main/README.md); [HF DA3-GIANT](https://huggingface.co/depth-anything/da3-giant); [arXiv](https://arxiv.org/html/2511.10647v1)
- **Confirmed.** Marigold V2 normals: NYUv2 mean angular error **16.6°** (61.2% < 11.25°), versus **StableNormal 18.6°** in the same table. — [arXiv 2609.08084](https://arxiv.org/html/2609.08084v1)
- **Confirmed.** Marigold Normals v1.1 is CreativeML OpenRAIL++-M (v0.1 was Apache-2.0). — [HF card](https://huggingface.co/prs-eth/marigold-normals-v1-1)
- **Confirmed.** StableNormal (SIGGRAPH Asia 2024) is coarse-to-fine: a one-step estimator (YOSO) followed by semantic-guided refinement. It is robust to extreme lighting and blur. Licence reported as Apache-2.0. — [arXiv 2409.18124 / 2406.16864](https://arxiv.org/pdf/2409.18124); [SourcePulse](https://www.sourcepulse.org/projects/2178836)
- **Confirmed.** DSINE (Bae & Davison, CVPR 2024 oral) uses per-pixel ray-direction input and models normals as relative rotations between neighbours. It generalizes well despite small training data. Code: github.com/baegwangbin/DSINE. Licence not determined. — [CVPR](https://openaccess.thecvf.com/content/CVPR2024/papers/Bae_Rethinking_Inductive_Biases_for_Surface_Normal_Estimation_CVPR_2024_paper.pdf); [GitHub](https://github.com/baegwangbin/DSINE)
- **Confirmed.** Speed table (ICLR 2026 supplement; units not given in the snippet): DSINE 0.83, StableNormal 1.52, Lotus-G 0.61. Lotus adds an image-reconstruction objective for detail. Lotus-2 is state of the art in depth and "highly competitive" in normals. — [ICLR 2026 supp.](https://proceedings.iclr.cc/paper_files/paper/2026/file/ce9c51b6cb850e42c78b04f1b3a90b7d-Supplemental-Conference.pdf); [HF Lotus](https://huggingface.co/jingheya/lotus-normal-g-v1-1)
- **Confirmed.** Dens3R (arXiv 2507.16290) reports that normals derived from MoGe depth "are not accurate enough" and that its own normals beat StableNormal. — [arXiv 2507.16290](https://arxiv.org/html/2507.16290v1)
- **Confirmed.** Marigold V2 needs about 17 GB VRAM at 1024² (per Inkray, citing upstream). — [Inkray](https://github.com/IAMSebyi/inkray)

### Inferences
- **Inferred.** For fabric folds, dedicated normal heads (Marigold V2 normals, StableNormal, MoGe-2/3 normal head) beat normals differentiated from depth, as Dens3R's result suggests. Fold-scale detail is exactly where depth-derived normals are noisiest.
- **Inferred.** For splats, the rendered splat depth/normals are multi-view consistent but noisy on low-texture fabric. Monocular normals (e.g. as in DN-Splatter / 2DGS-style normal priors) are the standard fix and give the "Tilt/Warp" brush its local frame.

### Gaps
- No cloth-wrinkle-specific normal benchmark was found. A local test is needed.
- DSINE and Lotus licences were not verified. Normal benchmark numbers for DA3 and MoGe-3 were not found.
- VGGT / π3 / GeoWizard were not researched this session.

---

## 3. Geometry-following texture, decal and logo placement on images (incl. garments)

### Takeaway
The classical route still defines the problem:
- **Textureshop** (Fang & Hart 2004): shape-from-shading normals, clustered into patches, with texture synthesized per patch.
- Its known weakness is inaccurate normals, which modern monocular normal/point-map models now fix.

Diffusion insertion methods (AnyDoor, IMPRINT, LogoSticker) preserve identity but give no explicit UV control. Garment-specific **pixel→UV** predictors (normal-guided UV, 2023; DMap pattern coordinates, SIGGRAPH 2025) are the closest learned "texture coordinate" priors. I found **no 2025–26 paper doing shading-aware decal wrapping on a single image**.

### Cited Findings
- **Confirmed.** Textureshop (Fang & Hart, SIGGRAPH 2004 / TOG):
  - It retextures an object in a single photo. Shape-from-shading normals are clustered into patches, and texture is synthesized on each patch. No full 3D mesh is needed.
  - It also transfers embossed normals.
  - A later paper says its normal recovery "is highly inaccurate for all but uniformly coloured, diffuse surfaces".
  - — [SIGGRAPH history](https://history.siggraph.org/?p=116167); [Illinois](https://experts.illinois.edu/en/publications/textureshop-texture-synthesis-as-a-photograph-editing-tool/); [Interactive Material Replacement, GI 2005](https://mgarland.org/files/papers/rtts_gi2005.pdf)
- **Confirmed.** "Retexturing Single Views Using Texture and Shading" (2000s) separates irradiance and albedo, then reapplies the shading to the new texture. — [ResearchGate](https://www.researchgate.net/publication/221304245_Retexturing_Single_Views_Using_Texture_and_Shading)
- **Confirmed.** Normal-guided Garment UV Prediction (Jafarian et al., CVPR 2023) predicts per-pixel garment UV with an isometry constraint from 3D normals, for human re-texturing. — [CVPR](https://openaccess.thecvf.com/content/CVPR2023/papers/Jafarian_Normal-Guided_Garment_UV_Prediction_for_Human_Re-Texturing_CVPR_2023_paper.pdf)
- **Confirmed.** **DMap / "Single View Garment Reconstruction Using Diffusion Mapping via Pattern Coordinates"** (SIGGRAPH 2025; TPAMI 2026 spatio-temporal extension, arXiv 2602.24043):
  - Diffusion maps pixels to UV pattern coordinates to 3D, starting from estimated normals.
  - Patterns drawn on the recovered 2D panels edit the texture.
  - Trained on simulated cloth only, but generalizes to real images.
  - — [ACM DL](https://dl.acm.org/doi/10.1145/3721238.3730651); [arXiv 2602.24043](https://arxiv.org/html/2602.24043); [arXiv 2504.08353](https://arxiv.org/html/2504.08353)
- **Confirmed.** FabricDiffusion (SIGGRAPH Asia 2024) is the inverse direction: it un-warps a photographed fabric into a flat tileable texture. Dress-1-to-3 (2025) reuses it. OmniFabric (arXiv 2609.30234) is a DiT texture normalizer in UV space. — [arXiv 2410.01801](https://arxiv.org/pdf/2410.01801); [Dress-1-to-3](https://arxiv.org/pdf/2502.03449); [OmniFabric](https://arxiv.org/pdf/2609.30234)
- **Confirmed.** Diffusion try-on (PLTON, GarDiff, WarpDiffusion, Wp-VTON) works on logo legibility and wrinkle realism separately. A survey notes that diffusion "may fail to capture text or logos from a conditional image". — [PLTON arXiv 2401.11239](https://arxiv.org/abs/2401.11239); [WarpDiffusion](https://arxiv.org/pdf/2312.03667); [Wp-VTON](https://www.sciencedirect.com/science/article/abs/pii/S0893608025004253); [VTON survey](https://www.researchgate.net/publication/378377923_Deep_Learning_in_Virtual_Try-On_A_Comprehensive_Survey)
- **Confirmed.** IMPRINT (Song et al., CVPR 2024) is two-stage identity-preserving compositing. AnyDoor (CVPR 2024) is zero-shot object customization; IMPRINT's authors say both have "limited spatial correction". LogoSticker (arXiv 2407.13752) teaches a T2I model a logo token. — [IMPRINT](https://arxiv.org/html/2403.10701v1); [LogoSticker](https://arxiv.org/html/2407.13752v1)
- **Confirmed.** Rendering-engine decals rebuild position and normal from depth and project, so they "wrap over curves"; colour is written while lighting stays intact. — [rusty issue](https://github.com/MatthewLacerda2/rusty/issues/638); [UE5 decals](https://www.versluis.com/2026/09/how-to-project-an-image-onto-a-surface-with-decals-in-unreal-engine-5/)
- **Confirmed.** Inkray's artwork placement uses planar projection, "bounded intrinsic surface wrapping" (geodesics on a 2.5D mesh) or a 2D fallback. — [Inkray](https://github.com/IAMSebyi/inkray)

### Inferences
- **Inferred.** The practical recipe for Flat/Tilt/Warp stamps is geometric, not generative:
  - **Flat:** screen-space dab.
  - **Tilt:** the dab is projected onto the local tangent plane from the normal (an ellipse).
  - **Warp:** the stamp is mapped through an exponential map / geodesic polar coordinates on the depth mesh, then written into albedo and multiplied by the shading.
  - In 3DGS the exp-map runs on the splat surface (or a mesh extracted from it), which avoids single-view occlusion problems.
- **Inferred.** Diffusion insertion (AnyDoor/IMPRINT/Paint-by-Example) is useful only as an optional "harmonize" pass. It is not view-consistent and does not keep exact logo geometry.

### Gaps
- No 2025–26 single-image shading-aware decal/text-wrap paper was found.
- Not researched: RepoSurf, TextureDreamer (CVPR 2024, texture transfer to 3D), DreamPaint, ObjectStitch, Paint-by-Example, Neural Texture Warping. Licences for AnyDoor/IMPRINT were not checked.

---

## 4. Diffusion material/texture/recolour editing and relighting that preserves shading

### Takeaway
- **Intrinsic-space editing (IntrinsicEdit, SIGGRAPH 2025, on top of RGB↔X)** is the closest published analogue to Deep Brush's "edit albedo, keep the lighting", but it is research-licensed and slow.
- General instruction editors (Qwen-Image-Edit, FLUX, Nano Banana) are measurably unreliable on physical lighting. A 2026 benchmark found plausible but physically wrong shadows, and failures on ambient shadows and highlights.
- For "painting light", the deployable options are physically based relighting (Careaga & Aksoy 2025, about 0.7 s per relight) and LightLab (Google, no weights).

### Cited Findings
- **Confirmed.** IntrinsicEdit (Lyu et al., SIGGRAPH 2025 / TOG 44(4), arXiv 2505.08889):
  - Edits in RGB↔X intrinsic latent space, with exact inversion and channel-disentangled manipulation.
  - Covers material edits, relighting and insertion/removal, with "automatic resolution of global illumination", training-free.
  - A later paper reports colour shifts in some indoor cases, inherited from RGB↔X.
  - — [arXiv](https://arxiv.org/abs/2505.08889); [PBR-Inspired Controllable Diffusion, CGF](https://onlinelibrary.wiley.com/doi/10.1111/cgf.70329)
- **Confirmed.** ZeST (Cheng et al., ECCV 2024) is zero-shot, training-free material transfer from an exemplar image onto an object. Project page: ttchengab.github.io/zest. — [ECCV](https://www.ecva.net/papers/eccv_2024/papers_ECCV/html/144_ECCV_2024_paper.php); [arXiv 2404.06425](https://www.arxiv.org/abs/2404.06425)
- **Confirmed.** MaterialFusion (Garifullin et al., arXiv 2502.06606, 2025) combines IP-Adapter with Guide-and-Rescale for controllable material transfer. Code at github.com/ControlGenAI/MaterialFusion (or kzGarifullin/MaterialFusion). — [arXiv](https://arxiv.org/html/2502.06606v1)
- **Confirmed.** Alchemist (Sharma et al., CVPR 2024) is SD fine-tuned for parametric material attributes (roughness, metallic, albedo, transparency). MARBLE (arXiv 2506.05313) does material blending in CLIP space. — [MARBLE](https://arxiv.org/html/2506.05313v1)
- **Confirmed.** "Do Image Editing Models Understand Lighting?" (Küchler, Feiden, Nießner, Rother; arXiv 2606.26738, Jun 2026):
  - 3DLP benchmark: about 1K real HDR indoor light on/off pairs.
  - Ranking: **Nano Banana Pro** first, Nano Banana 2 second; **Qwen-Image-Edit (2511)** is the best open model, well ahead of Flux 2 Dev; GPT Image 1.5 is last.
  - Failure modes:
    - Ambient shadows and highlights are left unchanged.
    - "Visually pleasing" shadows "are not physically correct".
    - Errors are larger in dim regions.
    - Mirrors, transparent objects and higher-order bounces defeat all models.
  - VLM judges are unreliable for lighting.
  - — [arXiv 2606.26738](https://arxiv.org/html/2606.26738v1)
- **Confirmed.** PICABench (arXiv 2510.17681) scores Qwen-Image-Edit and FLUX.1 Kontext close to each other on physical realism. — [PICABench](https://arxiv.org/pdf/2510.17681); [FLUX.1 Kontext](https://arxiv.org/pdf/2506.15742)
- **Confirmed.** LightLab (Google, SIGGRAPH 2025, arXiv 2505.09608): fine-tuned diffusion for explicit light-source intensity and colour control, trained on raw photo pairs plus synthetic renders. It beat IC-Light, RGB↔X, OmniGen and ScribbleLight in user preference. No code or weights were found. — [arXiv](https://arxiv.org/abs/2505.09608); [Google Research](https://research.google/pubs/lightlab-controlling-light-sources-in-images-with-diffusion-models/)
- **Confirmed.** IC-Light performs well on portraits but has limited physical modelling for complex scenes. — [arXiv 2603.15555](https://arxiv.org/html/2603.15555v1)
- **Confirmed.** Careaga & Aksoy relighting (SIGGRAPH 2025) uses physically based light placement in Blender/Mitsuba on a MoGe+CID mesh, then a neural renderer: about 2 s preprocessing and about 0.7 s per relight at 512². — [arXiv 2508.05626](https://arxiv.org/html/2508.05626v1)
- **Confirmed.** LuxRemix (arXiv 2601.15283) decomposes and remixes indoor lighting, and compares against FLUX.1 Kontext, Qwen-Image and Gemini. — [arXiv](https://arxiv.org/pdf/2601.15283)

### Inferences
- **Inferred.** Instruction editors are poor per-view priors for a 3D painter. They are stochastic, not pixel-aligned, and (per 3DLP) physically unreliable, so their errors would not average out across views.
- **Inferred.** A splat painter should do recolour analytically: new albedo × lifted shading + residual. Diffusion should be reserved for *material* changes (roughness, texture replacement) as an optional per-view target, distilled with a multi-view loss.
- **Inferred.** Deep Brush's "paint light with per-light masks" matches a shading-layer edit: S' = S + Σ mask_i · (N·L_i) · colour_i, plus a specular term. This needs normals and albedo, not a diffusion relighter. In 3D it maps onto per-Gaussian normals.

### Gaps
- No benchmark measures *recolour* shading-preservation (as opposed to light on/off) for Kontext, Qwen or Nano Banana.
- Licences and weights for IC-Light, Neural Gaffer, DiLightNet and SwitchLight were not verified this session. MaterialPicker and Material Palette were not covered.

---

## 5. Brush- or stroke-based interactive neural editing

### Takeaway
Real-time diffusion pipelines exist (StreamDiffusion, ICCV 2025, up to 91 fps img2img on an RTX 4090), but they regenerate pixels and do not keep lighting or geometry. Deep Brush's interactivity is almost certainly a **precompute-once decomposition plus real-time compositing**, which is how Inkray works.

### Cited Findings
- **Confirmed.** StreamDiffusion (Kodaira et al., ICCV 2025): a pipeline-level real-time generator, up to **91.07 fps** img2img on one RTX 4090. — [ICCV 2025](https://openaccess.thecvf.com/content/ICCV2025/html/Kodaira_StreamDiffusion_A_Pipeline-level_Solution_for_Real-Time_Interactive_Generation_ICCV_2025_paper.html); [arXiv 2312.12491](https://arxiv.org/abs/2312.12491v2)
- **Confirmed.** StreamMultiDiffusion gives real-time region-based "semantic palette" generation from hand-drawn regions. — [arXiv 2403.09055](https://arxiv.org/abs/2403.09055v2)
- **Confirmed.** A 2025 JAIST thesis combines StreamDiffusion, LoRA and sketch extraction for real-time drawing assistance. — [JAIST](https://dspace.jaist.ac.jp/dspace/bitstream/10119/20046/4/paper.pdf)
- **Confirmed.** Inkray claims real-time GPU painting after a one-off model inference. — [Inkray](https://github.com/IAMSebyi/inkray)

### Inferences
- **Inferred.** For a 3D Deep Brush, strokes should edit per-Gaussian albedo, or a texture atlas on the splat, directly, which is real-time. Neural networks run once per scene (decomposition) and optionally afterwards (harmonization).

### Gaps
- Not researched: SketchEdit, DragDiffusion/DragGAN-style editing, Krea real-time, Paint-with-words. No facts were gathered on them.

---

## 6. Classical luminance-preserving recolour baselines

### Takeaway
- **Photoshop "Color" blend** (keep the base luminosity, take hue and saturation from the paint) and **multiply** are the zero-cost baselines.
- They work for mid-tone, low-saturation surfaces.
- They fail predictably in four cases:
  - on specular highlights (tinting white highlights, or clipping);
  - with saturated paint over dark or saturated albedo (the luma is wrong for the new hue);
  - under coloured illumination (the light colour is baked into the "luminance");
  - with dark albedo (multiply crushes it).
- An intrinsic A·S + R model fixes most of these.

### Cited Findings
- **Confirmed.** PDF/ISO blend-mode definitions:
  - Lum(C) = 0.3R + 0.59G + 0.11B.
  - SetLum shifts all channels by the same offset, then ClipColor.
  - **Color** = SetLum(Cs, Lum(Cb)): the source's hue and saturation with the backdrop's luminosity.
  - **Luminosity** = SetLum(Cb, Lum(Cs)).
  - Photoshop reportedly matches these luma weights (forum claim).
  - — [PDF reference](https://www.verypdf.com/document/pdf-format-reference/pg_0524.htm); [Adobe blending modes](https://helpx.adobe.com/photoshop/using/blending-modes.html); [Unity forum](https://discussions.unity.com/t/hue-saturation-color-and-luminosity-blend-modes/688397)
- **Confirmed.** CID's motivation: most prior intrinsic work assumes single-colour illumination and a Lambertian world, which "limits their use in illumination-aware image editing". — [arXiv 2409.13690](https://arxiv.org/abs/2409.13690)
- **Confirmed.** Inkray's albedo-only path estimates shading as linear photo / albedo and calls it an "image-space approximation". — [Inkray](https://github.com/IAMSebyi/inkray)

### Inferences
- **Inferred.** Where each baseline fails:
  - **Color blend:** A highlight on a red wall has high luminance, so painting dark blue gives a bright blue (correct-ish). But ClipColor desaturates near white, so highlights lose the paint (acceptable). Dark paint over a bright surface stays bright, so "black paint" is impossible. That is the key failure: luminance comes from the old albedo × shading, not from shading alone.
  - **Multiply-by-shading in linear space:** this is what intrinsic methods do. It needs S. A crude S (blurred luminance, Retinex, or a guided/joint-bilateral filter of luminance) mistakes texture for shading. It also bakes cast-shadow edges in correctly only if the filter is edge-aware.
  - **LAB/OKLab:** replacing a* b* (chroma) while keeping L is the perceptual version of Color blend, with the same dark/bright-paint limitation. OKLab gives more hue-uniform results than CIELAB.
- **Inferred.** Simple Retinex (large-scale luminance = shading) breaks on large uniform-albedo regions under smooth light gradients, and on coloured light.
- **Inferred.** For a 3D splat, a reasonable classical baseline is: S_per_view = luminance(I) / luminance(A_est), fused across views; paint = new_albedo × S + specular residual. The 3D fusion gives a more stable shading estimate than any single 2D filter.

### Gaps
- I found no quantitative study of how far Color blend gets versus intrinsic recolouring. Retinex and guided-filter facts were not re-sourced this session.

---

## Recommendation: the best 2D components today as per-view priors for a 3DGS "3D Deep Brush"

### Takeaway
Use the 2D models once per training view to produce **A, S, R + normals**, lift them into separate Gaussian attributes (the Lanvin et al. 2026 design), and do all painting analytically in 3D:
- paint → albedo;
- × lifted shading;
- + residual (highlights);
- Tilt/Warp from splat normals with a geodesic/exp-map.

### Cited Findings
- **Confirmed.** Separate albedo, shading and residual Gaussians lifted from video-diffusion albedo recolour without disturbing cast shadows. Single-image priors were inconsistent across frames. — [arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)
- **Confirmed.** Model and licence facts used below: MoGe-2/3 (MIT), Marigold-IID-Lighting v1.1 (OpenRAIL++-M, ~768 px), Marigold V2 (single-step, best HyperSim albedo, ~17 GB VRAM at 1024²), CID (academic-only, patent pending, ~2 s with MoGe at 512²), RGB↔X (Adobe research licence, ~6 s at 512²), DiffusionRenderer (7B, A100, NVIDIA licence). — sources in sections 1–2 above.

### Inferences
- **Inferred.** Ranked choices for the user's project (academic, CS 280A):
  1. **Albedo / shading / residual per view:**
     - **Careaga & Aksoy CID** (`compphoto/Intrinsic`): fast, full resolution, colourful shading, specular residual; academic licence is fine.
     - **Marigold-IID-Lighting v1.1** as the permissively licensed alternative.
     - **Marigold V2 albedo** if a ≥24 GB GPU is available.
     - **DiffusionRenderer** if multi-view consistency matters most and an A100-class GPU exists.
     - Lift with a multi-view loss into per-Gaussian albedo/shading/residual.
  2. **Normals:**
     - **MoGe-2/MoGe-3 normals** (MIT, also give intrinsics and points); MoGe-2 runs on modest GPUs, MoGe-3 has the finer detail. Use them as a normal-consistency prior for the splat's normals.
     - **Marigold V2 normals** or **StableNormal** for fabric close-ups.
  3. **Decals/stamps/text:** use no generative model. Use the splat surface with a geodesic exp-map (Warp), a tangent-plane projection (Tilt) or screen-space (Flat). Composite into albedo.
  4. **Paint light:** evaluate per-Gaussian normals × user lights × painted masks, added to the lifted shading. Careaga-style physically based relighting is the 2D reference.
  5. **Baselines to report:** Photoshop Color blend / OKLab chroma swap per view, and 2D Inkray-style compositing per view, against 3D-lifted intrinsic painting.
  6. **Avoid as priors:** instruction editors (Qwen-Image-Edit, FLUX Kontext, Nano Banana), because they are stochastic, not pixel-aligned, and physically unreliable (3DLP benchmark). They are acceptable only for optional per-view "harmonize" passes distilled in 3D.

### Gaps
- No direct test exists of these 2D priors on Grimes/Gateway splat renders. Albedo quality on shiny institutional floors and on fabric is unknown until tried.
- Licences for DSINE, Lotus, IC-Light and Neural Gaffer remain unverified.
