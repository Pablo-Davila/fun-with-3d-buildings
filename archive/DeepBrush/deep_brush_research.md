# Assemble a 3D Deep Brush from 2026 parts

No shipping product, open-source tool or paper does what you want. Nothing lets you paint and stamp live on a Gaussian-splat reconstruction so that the paint keeps the captured shadows and wraps around folds. Adobe's Project Deep Brush is itself **2D only**. It is a research preview presented by Iliyan Georgiev at MAX Sneaks on 2026-11-11, with no paper and no commitment to ship ([Adobe Labs](https://labs.adobe.com/sneaks/deep-brush); [Adobe Blog](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks)). Existing splat tools are not enough on their own. SuperSplat 3.0 and Spark can only select and tint splats. Inkray and Deep Brush paint single photos. You therefore have to build it, but the build is mostly assembly. Offline, give every Gaussian an albedo and a shading value lifted from a multi-view-consistent intrinsic model. In the browser, rewrite the albedo of the brushed Gaussians and re-multiply by the stored shading, with Flat/Tilt/Warp mapping taken from known 3D geometry. Moving to 3D removes Deep Brush's hardest step, guessing geometry from one photo. What remains hard is getting **consistent albedo across views**, and the fact that **Gaussian size caps decal sharpness**. The closest prior work is Lanvin et al. (I3D 2026, Inria). Its code is released under a non-commercial licence, it runs only in a desktop viewer, it edits only planar surfaces, and each edit needs re-optimisation ([GitHub](https://github.com/graphdeco-inria/intr_decomp_3dgs)). On scale, the evidence points one way: **objects and small, densely captured scenes give clearly better results than whole rooms**. Build and demo at that scale, and treat a room as a stress test.

**Legend.** **(C)** means a cited primary source confirms the claim. **(I)** means it is inferred, either by the research team or by me. Where an earlier note conflicted with the later repo fact-check (2026-11-19), the fact-check wins.

## Compact comparison: nothing covers all five requirements

**Table 1. The closest existing systems, scored against the "3D Deep Brush" requirements.**

| System (date) | Live brush/stamp | Real captured splat/NeRF | Keeps shading & shadows | Curvature warp | Runs in browser | Code / licence |
|---|---|---|---|---|---|---|
| Adobe Deep Brush (Nov 2026) | Yes | No (single photo) | Yes | Yes (2.5D) | Yes (web preview) | Closed; Labs preview **(C)** |
| Inkray (Nov 2026) | Yes | No (single photo, 2.5D) | Yes (A·S+R) | Yes (geodesic on depth mesh) | Yes (three.js + Python server) | MIT; some models non-commercial **(C)** |
| Lanvin et al. (I3D 2026) | No (rectangle → texture plane → re-optimise) | Yes (real basements) | Yes (albedo/shading split) | No (planar only) | No (PyOpenGL desktop) | Inria non-commercial **(C)** |
| InstantSticker (AAAI 2025) | Stickers, ~80 FPS | No (meshes of single objects) | Yes (IBL + shadow factor) | Yes (ARAP UV) | No | No code found **(C)** |
| NVIDIA SplatPainting (SIGGRAPH 2025) | Yes (splat-chunk brushes) | Yes | No | Partial (planar proxies) | No (CUDA desktop) | Non-commercial **(C)** |
| ReCoGS (STAG 2025) | Region recolour | Yes | Mostly (tint by fine-tuning) | n/a | No (C++/CUDA/TensorRT) | MIT **(C)** |
| Splatshop (HPG 2025) | Yes | Yes | No (overwrites colour) | No | No (desktop/VR) | Open source **(C)** |
| SuperSplat 3.0 (Sep 2026) | Selection brush + colour grade | Yes | Tint only | No | Yes (WebGPU required) | MIT **(C)** |
| Spark 2.4.0 `SplatEdit` (Oct 2026) | SDF tint shapes | Yes | MULTIPLY tint only | No | Yes (WebGL2, three.js) | MIT **(C)** |
| CS 184 Splat Painter (2025) | Brush + image projection | Yes | No | No | Viser web UI | Apache-2.0 fork **(C)** |

**Table 2. The option ladder, from "just use tools" to "best regardless of compute".**

| Tier | What you get | Offline precompute | Live in browser | Licence exposure | Verdict |
|---|---|---|---|---|---|
| 0. Existing tools only | Deep Brush/Inkray on 2D stills; SuperSplat/Spark tint on splats | None | Tint only | MIT / Labs ToS | **Not enough:** no stamps, text, warp or dark-to-light recolour on splats (I) |
| 1. Cheapest build | Shading-preserving colour brush, Flat/Tilt stamps, 3D masks | Hours: single-image intrinsics → per-Gaussian albedo | Yes | Marigold OpenRAIL++-M, or CID academic-only | Good on walls, OK on objects (I) |
| 2. Recommended | Tier 1 + Warp stamps and text, crisp decals, cleaner albedo | ~1 day of GPU time: DiffusionRenderer/MVInverse + geometry-regularised splat + mesh | Yes | NVIDIA Open Model License; MVInverse non-commercial | Best live quality available today (I) |
| 3. Ambitious | Tier 2 + separate A/S/R Gaussian fields, "paint light" with shadows, offline "commit" pass | Lanvin training (~21–29 min on H100) + baked visibility | Yes, but needs a custom multi-pass renderer | Inria non-commercial | Most faithful; nobody has shipped the browser renderer (I) |

## What the demo video shows: per-image decomposition plus real-time compositing

The official video "Project Deep Brush | Adobe MAX Sneaks 2026" (9:08) was uploaded 2026-11-12 ([YouTube](https://www.youtube.com/watch?v=QBCukXJZGOY)). The auto-captions garble the presenter's name. The Adobe Labs page settles it: the presenter and team lead is **Iliyan Georgiev**, a Research Scientist at Adobe Research London. His team is Nathan Carr, Giorgio Gori, Tuanfeng Wang, Daichi Ito, Sam Sartor and Adria Navarro ([Adobe Labs](https://labs.adobe.com/sneaks/deep-brush)) **(C)**. The co-hosts were Terry Crews and Kelsey Slay, at MAX in Miami Beach ([Agile Brand Guide](https://agilebrandguide.com/adobe-max-2026-sneaks-preview-10-research-projects-across-video-audio-and-design/)). The app's title bar reads "Adobe Labs — Project Deep Brush (Preview)". It is a standalone web app, not Photoshop **(C, from the video)**.

The demo runs through its capabilities in order **(C, from the video)**:

- **1:09–1:40.** A normal Photoshop brush paints flat red X's across a concrete wall and a climber ("all it sees is pixels").
- **1:44.** The presenter says the tool "sees the geometry in the scene, the intrinsic color, the lighting".
- **1:46–1:52.** The cursor becomes a foreshortened ellipse lying on the slanted wall.
- **2:49–3:00.** Red "MAX" letters painted "on the surface color" come out darker under a pole's cast shadow, with the concrete texture still visible.
- **3:00–3:40.** A Masking panel has **Color, Distance and Orientation** sliders. With Orientation set to 52, paint stays on the wall and passes behind the climber's arm and shoe.
- **4:03–4:30.** On a crumpled cloth, **Shape: Flat / Tilt / Warp** ("Flat ignores the surface, Tilt leans with it, Warp wraps around it") and Fixed or Distance-scaled sizing make magenta paint follow the folds and keep the fold shading.
- **4:45–4:55.** A text tool bends "MAX" with the fabric.
- **5:21–5:50.** A stamp tool has scatter-style randomisation, layers and masks.
- **6:20–7:40.** Tattoo stamps follow the curvature of the presenter's face and neck, and a colour mask keeps paint off the eye.
- **7:47–8:35.** "We can paint not only color, we can paint light too." A Lights panel holds multiple lights (direction, colour, strength, specularity), each with a **painted grey-level mask**, plus a Tone panel with Brightness, Highlights, Shadows and Specular.

The video implies a set of ingredients that Adobe has not stated **(I)**:

- Single-image intrinsic decomposition into albedo, diffuse shading and probably a specular residual.
- Monocular depth and normals, used for the cursor, the masks and occlusion.
- A geodesic or exponential-map parameterisation for Warp.
- Relighting from normals and albedo.
- An expensive decomposition that runs once per image, after which strokes are composited in real time.

Adobe's own description agrees in substance. Deep Brush separates images into "physically decomposed layers", and "each stroke respects shadows, geometry, and lighting" ([Adobe Labs](https://labs.adobe.com/sneaks/deep-brush); [Adobe Research news](https://research.adobe.com/news/adobe-max-2026-adobe-research-puts-more-control-in-creators-hands-with-new-ai-tools/)) **(C)**.

## Adobe's research trail points to intrinsic diffusion, and its 3D pieces are unassembled

Deep Brush is **not shipping**. It is a research preview in the new Adobe Labs Playground at projectdeepbrush.adobelabs.com, and Adobe has not committed to shipping it ([Adobe Blog](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks); [MakeUseOf](https://www.makeuseof.com/saw-adobes-wildest-experiments-at-max-and-you-can-try-two-of-them-right-now/)) **(C)**. The Labs page contrasts it with Substance 3D Painter, which "needs a 3D model". Deep Brush instead infers geometry from a 2D photo ([Adobe Labs](https://labs.adobe.com/sneaks/deep-brush)) **(C)**. No paper, model card or backbone is published.

The team's publications make the lineage clear, although the link is **inferred**. Georgiev's intrinsic-diffusion line runs from **RGB↔X** (SIGGRAPH 2024) to **IntrinsicEdit** (SIGGRAPH 2025) to **V-RGBX** (CVPR 2026, with Tuanfeng Wang). Sam Sartor's **Teamwork** (SIGGRAPH Asia 2025) and **Overpainting** (2026) adapt diffusion models to multi-channel intrinsic tasks and trimap-masked edits ([Georgiev home page](http://xn--h1aaij3g.com/); [arXiv 2510.05532](https://arxiv.org/abs/2510.05532); [overpainting.github.io](https://overpainting.github.io)). IntrinsicEdit alone needs about **75 s of preprocessing plus about 5 s per edit at 512² on an H100** ([arXiv 2505.08889](https://arxiv.org/html/2505.08889v2)) **(C)**, which is far too slow for brush strokes. That supports the inference that Deep Brush runs a decomposition once and then composites live **(I)**. The face-tattoo demo also hints at newer models, because RGB↔X and IntrinsicEdit both report weakness on humans **(I)**.

**Table 3. Adobe sneaks and features related to Deep Brush.**

| Sneak / feature | Year | What it does | Status as of 2026-11-19 |
|---|---|---|---|
| Perfect Blend → **Harmonize** | MAX 2024 | Matches an inserted object's light, colour and shadows | Shipped in Photoshop **(C)** ([Adobe Research](https://research.adobe.com/news/the-research-behind-harmonize/)) |
| Light Touch → **Relight** | MAX 2025 | Up to 3 virtual lights on a dedicated layer, 30 credits | Moved from Photoshop beta to the main app 2026-11-10 **(C)** ([dpreview](https://www.dpreview.com/news/adobe-brings-new-lighting-and-editing-tools-to-photoshop-and-lightroom/)) |
| Surface Swap | MAX 2025 | Swaps materials while keeping lighting | No release found **(C, by absence)** ([Adobe Blog 2025](https://blog.adobe.com/en/publish/2025/10/30/adobe-max-2025-sneaks-where-ai-creativity-play-collide)) |
| New Depths | MAX 2025 | Radiance-field (Gaussian splat) photo editing | No release found; single niche source **(C)** ([radiancefields.com](https://radiancefields.com/adobe-s-project-new-depths-brings-radiance-field-editing-to-the-creative-mainstream)) |
| Trace Erase | MAX 2025 | Removes objects together with their shadows and reflections | Overlaps with the expanded Remove tool; link unconfirmed **(I)** |
| Sight Span | MAX 2026 | One image becomes a navigable 3D-like world | Sneak only **(C)** ([Adobe Blog](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks)) |
| Photoshop Rotate Object | Shipped 2026-04-28 | Uses SPZ Gaussian splats internally | Single niche source **(C)** ([radiancefields.com](https://radiancefields.com/platforms/adobe)) |

Adobe already has the separate pieces for "Deep Brush on splats" in research. Those pieces include splat ray tracing (EGSR 2025, CVPR 2026), material-aware 3D selection (SAMa, 3DV 2026) and the intrinsic models above ([Georgiev home page](http://xn--h1aaij3g.com/)) **(C)**. No source shows them combined, and Adobe has released no splat painting or splat relighting product **(C, by absence)**. Press reports say roughly half of past sneaks eventually ship ([DIYPhotography](https://www.diyphotography.net/adobe-max-2026-sneaks-preview/)). Even if Deep Brush ships, it will most likely land in Photoshop as a 2D feature **(I)**.

## 2D methods: decompose once, composite live

The 2D field already settles the architecture. Run a slow intrinsic model once, then do every stroke as analytic compositing: `out = paint_albedo × shading + residual`. Diffusion instruction editors make poor per-view priors. A June 2026 lighting benchmark found that even the best editors (Nano Banana Pro; Qwen-Image-Edit 2511 among the open models) produce shadows that are "visually pleasing" but "not physically correct", and leave ambient shadows and highlights unchanged ([arXiv 2606.26738](https://arxiv.org/html/2606.26738v1)) **(C)**. Real-time generators such as StreamDiffusion reach **91 fps** img2img on an RTX 4090, but they regenerate pixels instead of keeping the lighting ([ICCV 2025](https://openaccess.thecvf.com/content/ICCV2025/html/Kodaira_StreamDiffusion_A_Pipeline-level_Solution_for_Real-Time_Interactive_Generation_ICCV_2025_paper.html)) **(C)**.

**Table 4. 2D components that are useful as per-view priors.**

| Method | Venue / date | Input → output | Speed | Code / weights / licence | Limitations |
|---|---|---|---|---|---|
| RGB↔X (Adobe) | SIGGRAPH 2024 | RGB → albedo, normal, roughness, metallic, irradiance; X → RGB | ~6 s at 512² | [zheng95z/rgbx](https://github.com/zheng95z/rgbx), HF `zheng95z/rgb-to-x`; **Adobe Research License, non-commercial** **(C)** | Trained on indoor data; weak on outdoor scenes and humans; the paper's checkpoint was lost **(C)** |
| IntrinsicEdit | SIGGRAPH 2025 / TOG | Image + intrinsic edits → re-rendered RGB with global illumination | 75 s prep + 5 s/edit at 512² (H100); ~500 s at 1080p | [LinjieLyu/IntrisinEdit](http://xn--h1aaij3g.com/); licence not verified | Fabric, skin, hair and metals are hard; SD 2.1 VAE loses detail **(C)** ([arXiv](https://arxiv.org/html/2505.08889v2)) |
| V-RGBX | CVPR 2026 | Video → albedo/normal/material/irradiance; keyframe edits propagate | Not stated | Listed as Aleafy/V-RGBX ([arXiv 2512.11799](https://arxiv.org/abs/2512.11799)) | Not evaluated here |
| Careaga & Aksoy CID | TOG / SIGGRAPH Asia 2024 | RGB → albedo + **colourful** diffuse shading + specular residual | ~2 s at 512² together with MoGe | [compphoto/Intrinsic](https://github.com/compphoto/Intrinsic); **academic use only, patent pending** **(C)** | Per-view only; not multi-view consistent **(I)** |
| Careaga & Aksoy relighting | SIGGRAPH 2025 | Photo → MoGe mesh + CID → path trace → neural render | 2 s prep, 0.7 s per relight | No code found ([arXiv 2508.05626](https://arxiv.org/html/2508.05626v1)) | Diffuse only; light leaks; portraits are hard **(C)** |
| Marigold-IID-Lighting v1.1 | arXiv 2505.09358, 2025 | sRGB → linear A, S, R with I = A·S + R | ~768 px; 1–50 DDIM steps | [HF](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1); **OpenRAIL++-M** (use restrictions, commercial use allowed) **(C)** | Low resolution; per-view |
| Marigold V2 | TOG / SIGGRAPH Asia 2026 | Single-step DiT albedo and normals | ~17 GB VRAM at 1024² | [HF huawei-bayerlab/marigold-v2-0](https://huggingface.co/huawei-bayerlab/marigold-v2-0); licence not verified | Albedo only (no shading layer); albedo PSNR 20.78 vs 18.21 for v1.1 on HyperSim **(C)** ([arXiv 2609.08084](https://arxiv.org/pdf/2609.08084)) |
| MoGe-2 / MoGe-3 | CVPR 2025; MoGe-3 released Aug 2026 | Image → metric points, depth, normals, intrinsics | Fast feed-forward | [microsoft/MoGe](https://github.com/microsoft/MoGe), **MIT**; MoGe-3 does not run on macOS **(C)** | Normals derived from depth are less accurate than dedicated normal heads ([Dens3R](https://arxiv.org/html/2507.16290v1)) |
| StableNormal / Marigold V2 normals | SIGGRAPH Asia 2024 / 2026 | Image → normals (NYUv2 error 18.6° / 16.6°) | ~1.5 (units not stated) / single step | Apache-2.0 reported / see above **(C)** | No benchmark on cloth folds exists **(C, by absence)** |
| DMap garment UV / FabricDiffusion | SIGGRAPH 2025 / SIGGRAPH Asia 2024 | Garment pixels → pattern UV / photographed print → flat tileable texture | Offline | FabricDiffusion is X11 ([GitHub](https://github.com/humansensinglab/fabric-diffusion)) **(C)** | Garment-specific; FabricDiffusion solves the inverse problem **(I)** |
| Inkray | Nov 2026 | Photo → MoGe/Marigold layers → live Flat/Shading/Texture painting with geodesic wrap | Inference once per photo, then client-side painting | [IAMSebyi/inkray](https://github.com/IAMSebyi/inkray), **MIT** (some optional models non-commercial) **(C)** | Single photo only, not splats; 6 stars; created 2026-11-14 **(C)** |

The 3-layer split (A, S, R) is important for painting. With it, paint replaces A, gets multiplied by S, and the residual R puts highlights back on top. Albedo-only models force shading to be estimated as I/A, which blows up wherever the albedo is dark **(I)**. Classical luminance-preserving tricks (Photoshop "Color" blend, OKLab chroma swap, multiply) cost nothing and work on mid-tone surfaces. They fail in predictable ways: **black paint on a bright surface stays bright**, coloured light gets baked into the result, and highlights tint or clip ([PDF blend-mode spec](https://www.verypdf.com/document/pdf-format-reference/pg_0524.htm)) **(C for the formulas, I for the failure analysis)**. These tricks are your Tier-0/Tier-1 baselines.

## 3D splat painting and editing: brushes exist, shading-aware brushes do not

Brush tools for splats exist, but every one of them either overwrites the baked lighting or only tints it. **NVIDIA's "Painting with 3D Gaussian Splat Brushes"** (SIGGRAPH 2025) is the strongest interactive system. It paints with chunks cut from other captures, in Stroke and Clone modes, on the hovered surface or on invisible planar proxies. Brushes do not adapt to the target's lighting ([GitHub](https://github.com/nv-tlabs/SplatPainting); [SIGGRAPH blog](https://blog.siggraph.org/2026/02/painting-with-reality.html/)) **(C)**. Lanvin et al. report that **Splatshop**'s brush "erases" shading and texture, while **ReCoGS** keeps them only by fine-tuning a tint ([arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)) **(C)**. A UC Berkeley CS 184 project (Spring 2025) already did brush selection, HSV recolour and image projection onto splats in a Viser web UI ([GitHub](https://github.com/lionelvlv/cs184splatpainter)) **(C)**. Your novelty therefore cannot be "a brush on splats". It has to be shading preservation, warp and 3D masks **(I)**.

**Table 5. 3D splat/NeRF painting, editing, selection and surface methods.**

| Method | Venue / date | What it does (in → out) | Speed | Code / licence | Limitations |
|---|---|---|---|---|---|
| SplatPainting (NVIDIA) | SIGGRAPH 2025 | Any 3DGS PLY as canvas + splat brushes → painted splat | Interactive on a CUDA desktop | [nv-tlabs/SplatPainting](https://github.com/nv-tlabs/SplatPainting), **non-commercial**, 1 commit **(C)** | No relighting of the paint; planar proxies **(C)** |
| Splatshop | CGF / HPG 2025 | Select, paint and transform ~100M splats on desktop; ~10M at 90 Hz in VR | Real time | [m-schuetz/Splatshop](https://github.com/m-schuetz/Splatshop) **(C)** | Paint overwrites shading **(C)** |
| ReCoGS | STAG 2025 | 2D selection → lifted with depth → background fine-tune recolour | First launch >10 min (TensorRT build) | [loryruta/ReCoGS](https://github.com/loryruta/ReCoGS), **MIT** **(C)** | Needs the COLMAP training views; no albedo split **(C)** |
| Texture-GS | ECCV 2024 | UV-mapping MLP + 2D texture per object → texture swap | Real time (RTX 2080 Ti) | arXiv [2403.10050](https://arxiv.org/abs/2403.10050) | Objects only (DTU); texture discontinuities **(C)** |
| GStex / Textured Gaussians | arXiv 2409.12954 / CVPR 2025 | Per-Gaussian texture maps → sub-Gaussian detail | Real time with a custom renderer | Papers ([CVPR](https://openaccess.thecvf.com/content/CVPR2025/papers/Chao_Textured_Gaussians_for_Enhanced_3D_Scene_Appearance_Modeling_CVPR_2025_paper.pdf)) | Not supported by three.js splat viewers **(I)** |
| DGE | ECCV 2024 | Text instruction → multi-view-consistent edit | ~4 min per edit | [project](https://silent-chen.github.io/DGE) **(C)** | Offline only; generative, so lighting is not preserved by construction **(I)** |
| EditSplat / InterGSEdit / FluSplat | CVPR 2025 / ICCV 2025 / arXiv Apr 2026 | Instruction or key-view editing; FluSplat is feed-forward from sparse views | Minutes; FluSplat one pass | Papers ([FluSplat](https://arxiv.org/html/2604.20038)) **(C)** | Object or region scale; not live brushes **(I)** |
| TVCG 2026 single-image texture edit | IEEE TVCG 2026 | One user-modified view → propagated, masked, opacity-weighted splat edit | Not stated | [DOI](https://doi.org/10.1109/tvcg.2026.3684949) | Only abstract read; code unknown **(C)** |
| Seed2GS / B3-Seg / Click-Gaussian | 2026 / 2026 / ECCV 2024 | 3D masks from SAM2/SAM3 lifting or learned features | Click → mask in ms after precompute (Click-Gaussian) | [Seed2GS](https://arxiv.org/html/2608.11928) reports 91.14% mIoU **(C)** | Lifted indoor labels fragment ([OmniIndoor3D](https://arxiv.org/html/2505.20610)) **(C)** |
| MILo | SIGGRAPH Asia 2025 / TOG | Gaussians → mesh during training (4.36M vs 14.75M verts for RaDe-GS) | ~50 min (Tanks & Temples) | [Anttwo/MILo](https://github.com/Anttwo/MILo); **parts Inria non-commercial** **(C)** | Separate codebase from nerfstudio **(I)** |
| DN-Splatter | arXiv 2403.17822 (WACV 2025) | Depth/normal priors + Poisson mesh, indoor-oriented | Nerfstudio training time | [maturk/dn-splatter](https://github.com/maturk/dn-splatter), **Apache-2.0**, `ns-train dn-splatter` **(C)** | Last commit 2025-07-05 (low maintenance) **(C)** |
| 2DGS in gsplat | gsplat main | Surfel splats with exact normals | Standard training | [gsplat](https://github.com/nerfstudio-project/gsplat), **Apache-2.0**; PyPI still 1.5.3 **(C)** | Monocular priors may oversmooth fine folds **(I)** |

For a live brush, Deep Brush's three masks become cheap per-Gaussian tests **(I)**. The Color mask compares albedo distance. The Distance mask uses depth from the camera or distance from the hit point. The Orientation mask takes the dot product of the Gaussian normal with a reference normal. "Paint goes behind the arm" comes free: target only Gaussians near the front-most surface depth at each pixel.

## 3D intrinsic decomposition: diffusion-lifted albedo beats inverse rendering for rooms

On real rooms, full physically based inverse rendering is still too weak to provide paintable albedo. Lifting 2D diffusion albedo works far better. AEGIR (June 2026) is the strongest indoor method with explicit area emitters, and it still reaches only **18.55 dB on ScanNet++ and 24.98 dB on FIPT-Real** in novel-view PSNR. Environment-map methods collapse under local emitters: IRGS scores 11.26 dB on AEGIR's indoor-emitter test, against 28.98 dB under an environment map ([arXiv 2606.28635](https://arxiv.org/html/2606.28635)) **(C)**. Lanvin et al. lift DiffusionRenderer albedo into Gaussians and reach **29.4 dB albedo PSNR on a synthetic room, against 13.7 for GI-GS and 11.7 for R3DG**. They also show that albedo quality dominates: swapping in predicted instead of ground-truth albedo drops shading PSNR from 22.9 to 14.1 ([arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)) **(C)**. They chose DiffusionRenderer because single-image estimators showed "significant inter-frame inconsistencies". SViM3D reports the same inconsistency for RGB↔X and Intrinsic Image Diffusion ([arXiv 2510.08271](https://arxiv.org/html/2510.08271v2)) **(C)**.

**Table 6. 3D intrinsic, inverse-rendering and relighting methods.**

| Method | Venue / date | Input → output | Speed | Code / licence | Limitations |
|---|---|---|---|---|---|
| **Lanvin et al.**, "Intrinsic decomposition and editing of 3D Gaussian splats" | I3D 2026 / PACMCGIT; arXiv 2606.31637 (30 Jun 2026) | COLMAP + images + **user-supplied albedo maps** + inverse depth → albedo.ply, shading.ply, residual.safetensors (SH only on residual) | Training ~21–29 min on H100 (vs 5–6 min for 3DGS); rendering 96–128 FPS (3 passes) | [graphdeco-inria/intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs): **released**, 3 commits, PyOpenGL+imgui viewer, **Inria non-commercial**; repo does **not** run DiffusionRenderer for you **(C)** | Planar edits only; blurry albedo leaks texture into shading; colour shift; popping in dark areas; no relighting **(C)** |
| Intrinsic-GS | CIC 2024 | Albedo, shading and residual attributes per Gaussian | Not stated | [PDF](https://pure.uva.nl/ws/files/233416100/CIC_2024_12_Xiaoyan--Xing-2.pdf) | Details not read **(C)** |
| DiffusionRenderer (Cosmos) | CVPR 2025; Cosmos version Jun 2025 | Video (57 frames at 1280×704) → base colour, normal, depth, roughness, metallic | Runtime not stated; **≥16 GB VRAM, ≥48 GB recommended**, ~56 GB weights | [nv-tlabs/cosmos-transfer1-diffusion-renderer](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer): code **Apache-2.0**, weights **NVIDIA Open Model License** **(C)** | Blurry, slightly nonlinear albedo; 57-frame windows are independent **(C/I)**; the academic SVD version carries different, more restrictive terms (sources conflict) |
| MVInverse | CVPR 2026 | Folder of views → albedo, metallic, roughness, **diffuse shading**, normals | "Seconds", feed-forward | [Maddog241/mvinverse](https://github.com/Maddog241/mvinverse) + HF weights; **Pi3 non-commercial** **(C)** | Max views, resolution and VRAM not stated **(C)** |
| AEGIR | arXiv 2606.28635, Jun 2026 | 2DGS + GGX materials + area emitters + soft-shadow tracing | ~55 min on RTX 4090 | **No code link** **(C)** | One bounce only; noisy normals; no mirrors or glass **(C)** |
| GI-GS / IRGS / GS-ID | ICLR 2025 / CVPR 2025 / ICCV 2025 | PBR + indirect light (screen-space / ray-traced / light aggregation) | ~50–55 min | GI-GS [code](https://github.com/stopaimme/GI-GS); GS-ID code reported unavailable **(C)** | Built for distant light; weak in rooms **(C)** |
| LuxRemix | CVPR 2026 | Images → generative per-light (OLAT) layers → Gaussians with **real-time per-light remix** | Live remix after precompute | Code not determined ([arXiv](https://arxiv.org/html/2601.15283)) **(C)** | Closest 3D analogue to "paint light" **(I)** |
| LightBridge | arXiv 2609.02543, Sep 2026 | Feed-forward relighting of a 3DGS asset | One pass | Code not checked **(C)** | Asset scale **(I)** |
| PRTGS | ACM MM 2024 | Per-splat precomputed radiance transfer (SH) → real-time relighting with soft shadows | Real time after bake | [arXiv 2408.03538](https://arxiv.org/html/2408.03538v1) **(C)** | Low-frequency light only **(C)** |
| 3DGUT / 3DGRT | CVPR 2025 | Ray tracing through Gaussians (secondary rays, shadows) | 3DGRT needs RT hardware | 3DGUT is in gsplat (Apache-2.0) **(C)** ([radiancefields.com](https://radiancefields.com/nerfstudio-integrates-3dgut)) | Not a browser runtime; offline baking only **(I)** |
| Niantic Spatial relighting | Commercial beta, Sep 2026 | PRT shadows and AO baked on an aligned mesh → per-Gaussian SH | Live SH update | Commercial; secondary source **(C)** ([radiancefields.com](https://radiancefields.com/niantic-spatial-launches-gaussian-splat-relighting)) | Not open **(C)** |

You do not need explicit AO or shadow terms to *repaint*. The captured shading already contains the real shadows, AO and colour bleeding, so `albedo × shading` inherits them **(I)**. Visibility only matters when you *add* lights. For that, precompute per-Gaussian SH visibility offline (PRTGS-style, baked with 3DGRT or a mesh ray tracer) and evaluate it live **(I)**.

## Mesh decals: Flat, Tilt and Warp are well-understood geometry

Deep Brush's three shape modes correspond exactly to three classical decal families **(I, consistent with the sources)**:

- **Flat** is screen or camera projection.
- **Tilt** is a box or planar decal oriented in the tangent plane at the hit point. Examples are three.js `DecalGeometry`, which stretches across creases and right angles ([three.js forum](https://discourse.threejs.org/t/decalgeometry-stretching-over-right-angle-edge/44803)) **(C)**, and Babylon's `renderTexture(position, normal, size, angle)` decal maps ([Babylon docs](https://documentation-a5um7gq0g-babylonjs.vercel.app/features/featuresDeepDive/mesh/decals)) **(C)**.
- **Warp** is a geodesic polar parameterisation: the **discrete exponential map** (Schmidt, Grimm & Wyvill, SIGGRAPH 2006), which adds "a single additional step in Dijkstra's" algorithm and runs in O(N log N) ([PDF](https://cindygr.github.io/files/sig2006tm.pdf)) **(C)**, or the **Vector Heat Method log map** (SIGGRAPH 2019), which works directly on point clouds ([arXiv 1805.09170](https://arxiv.org/pdf/1805.09170)) **(C)**.

Substance 3D Painter exposes the same trio as Planar, Tri-planar and **Warp** projections ([Adobe docs](https://helpx.adobe.com/substance-3d-painter/painting/fill-projections/warp-projection.html)) **(C)**. Fabric is nearly inextensible, so geodesic distance on the folded surface roughly equals distance on the flat cloth. That makes Warp the physically right model for prints on captured folds **(I)**.

**Table 7. Decal, parameterisation and AI-texturing building blocks.**

| Method | Venue / date | What it does | Speed | Code / licence | Limitations |
|---|---|---|---|---|---|
| Discrete Exponential Map decals | TOG / SIGGRAPH 2006 | Geodesic polar UV around a click; real-time decal compositing | O(N log N) | Paper **(C)** | Distortion grows with stamp size on high curvature **(I)** |
| potpourri3d `PointCloudHeatSolver.compute_log_map` | v1.4.0, 2026-03-24 | Log map, geodesic distance and transport on raw N×3 points | "Fast after setup"; Python | [nmwsharp/potpourri3d](https://github.com/nmwsharp/potpourri3d), **MIT** **(C)** | Offline; untested on noisy splat centres **(C)** |
| InstantSticker | AAAI 2025 (arXiv 2504.06620) | 4 anchors → ARAP UV sticker on a NeuS-style mesh, with IBL + shadow factor; RVW warp metric | ~80 FPS after setup | **No code found** **(C)** | Single objects; "dependent on high-quality mesh input" **(C)** |
| GTAvatar | Eurographics 2026 | Splats bound to a mesh UV, relightable PBR; UV decal demo | Real time | [arXiv 2512.09162](https://arxiv.org/html/2512.09162v1) | Head avatars only **(C)** |
| Babylon decal maps | Current | UV-space decal painting "several times per frame" | Live | MIT engine **(C)** | UV seams; meshes only **(C)** |
| 3D Paintbrush / InTeX | CVPR 2024 / arXiv 2024 | Text → localised mesh texture / erase-and-inpaint | SDS optimisation / ~30 s | [3d-paintbrush](https://github.com/threedle/3d-paintbrush) **MIT** **(C)** | Offline; output is de-lit **(I)** |
| MV-Adapter, Hunyuan3D-2.1 Paint, TRELLIS.2 | ICCV 2025 / Jun 2025 / Dec 2025 | Reference or text → multi-view texture / PBR | Seconds to minutes | Apache-2.0 / **Tencent community licence (excludes EU, UK, KR)** / MIT (with nvdiffrast non-commercial deps) **(C)** | They **discard** captured lighting by design **(I)** |

AI texturers are useful only for generating *stamp content* (an image you then stamp). They should not touch the surface itself, because their de-lit output would replace the very shading you want to keep **(I)**.

## Products and AR: every pipeline piece ships, but never together

**Table 8. The shipping landscape.**

| Category | Representative products | What they do | Gap vs 3D Deep Brush |
|---|---|---|---|
| Paint visualisers | Sherwin-Williams ColorSnap "Instant Paint", Dulux Visualizer | AR wall segmentation + colour overlay ([Sherwin-Williams](https://www.sherwin-williams.com/home-builders/colorsnap-mobile)) **(C)** | Reviewers call the result flat; no intrinsic split disclosed; no 3D scans **(C/I)** |
| Hair and beauty try-on | Perfect Corp YouCam API | "Natural shading", "base-tone adaptive" recolour ([Perfect Corp](https://yce.perfectcorp.com/features/api-hair-color-changer)) **(C)** | 2D per frame **(I)** |
| AR SDKs | ARCore Environmental HDR; ARKit/visionOS scene mesh + classification; Quest Passthrough Camera + Depth API; Snap World Mesh | Mesh/depth + raycast normals; ARCore gives directional light + SH + HDR cubemap ([ARCore](https://developers.google.com/ar/develop/lighting-estimation?authuser=6)) **(C)** | Lighting estimates are global or per probe, not per-surface shading **(I)**; 8th Wall hosting shut down and its engine was open-sourced in 2026 ([Road to VR](https://roadtovr.com/niantic-webar-platform-8th-wall-open-source/)) **(C)** |
| Mockups and try-on | Photoshop displacement map + Multiply; FASHN.ai | Hand-made "warp + multiply shading" ([CreativePro](https://creativepro.com/add-realistic-artwork-wrinkled-surface-photoshops-displacement-map/)); diffusion try-on ([FASHN](https://fashn.ai/)) **(C)** | 2D; diffusion loses small text **(C)** |
| Gen-AI editors | Photoshop Harmonize/Relight, Nano Banana Pro, FLUX.1 Fill, Beeble SwitchLight 3.0 | Prompt or mask edits; Beeble outputs video PBR passes ([CG Channel](https://www.cgchannel.com/2025/11/beeble-launches-switchlight-3-0/)) **(C)** | Not view-consistent; seconds per edit **(I)** |
| Splat apps | SuperSplat 3.0, Spark, KIRI Blender add-on, Splat Dissolve v4.5 | Selection + colour grade; SDF tint; up to 4 lights "on top of the baked shading" ([radiancefields.com](https://radiancefields.com/tommy-oshimas-splat-dissolve-v4-5-adds-up-to-four-lights)) **(C)** | No albedo, no stamps, no warp **(C, by absence)** |
| VR painting | Kingspray, Open Brush | Virtual walls / free-floating strokes ([Open Brush](https://docs.openbrush.app/release-history/v2.0-xr-update)) **(C)** | Strokes ignore real surfaces and lighting **(C)** |

The commercial gap matches the research gap. The paint visualiser's luminance-preserving overlay is the Tier-0 trick. Deep Brush's albedo × shading is the step up, and nobody ships that step up on 3D captures **(I)**.

## The gap is narrow but real: the combination is unclaimed

Each ingredient has been published, but never all of them together. **Lanvin et al.** cover a real captured scene with shading preservation, but their edit is a texture pasted on a RANSAC plane and re-optimised. It is not a live brush and does not warp. **InstantSticker** covers instant, shading-aware, curvature-following stickers, but only on meshes of single objects, with no code. **SplatPainting**, **Splatshop**, **SuperSplat** and the **CS 184 project** cover live brushes on splats, but without preserving shading ([arXiv 2606.31637](https://arxiv.org/html/2606.31637v1); [arXiv 2504.06620](https://arxiv.org/html/2504.06620v1)) **(C)**.

The defensible novel claim combines four things **(I)**:

- interactive, live-in-browser stamps, text and brushes on a real-scene splat;
- writes to a per-Gaussian albedo layer, so captured shadows survive;
- **Warp** placement through a geodesic exponential map on the splat or its mesh;
- Deep-Brush-style Color/Distance/Orientation masks.

No paper in this space evaluates edits against **physical ground truth**. Lanvin et al. compare qualitatively, and InstantSticker uses an 18-person user study ([arXiv 2504.06620](https://arxiv.org/html/2504.06620v1)) **(C)**. A cheap, strong evaluation therefore exists **(I)**:

- Capture a wall, a cloth and a curved object before and after applying a real printed sticker under fixed lighting.
- Paint the same decal virtually on the "before" splat.
- Compare against the "after" capture: masked PSNR/LPIPS inside the decal, the ratio of shadowed to lit decal brightness, and InstantSticker's RVW warp metric.

The research notes judge three contributions plus this benchmark a credible 3–4 week scope with existing code **(I)**. Those contributions are shading-preserving paint, Warp decals, and 3D masks. "Paint light" is a stretch goal.

## Objects and small dense scenes beat whole rooms: the verdict

**Verdict.** Get the best output on **individual objects and fabric, or a small, densely captured scene**: a wall section with a cast shadow, plus a draped cloth, plus a curved object, filling a few metres. Do not use a whole room. Use a full room only as a stress test, with an explicit failure analysis. No controlled study compares the same method at object and room scale, so this verdict rests on converging indirect evidence (see Open questions) **(I)**. The evidence:

- **Every curvature-following decal method is object- or avatar-only.** InstantSticker was evaluated only on NeRF-Synthetic, Shiny Blender and DTU, and needs a high-quality mesh. Texture-GS uses DTU objects. GTAvatar works on heads ([arXiv 2504.06620](https://arxiv.org/html/2504.06620v1); [ORCA](https://orca.cardiff.ac.uk/170667); [arXiv 2512.09162](https://arxiv.org/html/2512.09162v1)) **(C)**.
- **The one room-scale intrinsic splat editor degrades on real rooms.** Lanvin et al. report blurry albedo leaking into shading, floaters, popping in dark regions and planar-only edits ([arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)) **(C)**.
- **Room inverse rendering is still low-fidelity.** Real-room novel-view PSNR is about 18–25 dB even for AEGIR. Distant-light methods fail under indoor emitters ([AEGIR](https://arxiv.org/html/2606.28635)) **(C)**.
- **Room reconstruction has its own failure modes.** Textureless indoor regions reconstruct incompletely and noisily ([GaussianRoom](https://arxiv.org/html/2405.19671)), and lifted indoor instance masks fragment ([OmniIndoor3D](https://arxiv.org/html/2505.20610)) **(C)**.
- **Decal sharpness scales with Gaussian size.** Large, sparse Gaussians on walls and floors (often centimetres) blur decal edges, while a closely captured object has far smaller Gaussians. Noisy normals on shiny or sparse floors also break Tilt and Warp **(I)**.
- **Deep Brush's own hero shots are small-scene scale:** a wall section with one cast shadow, a cloth, a face (video 2:49–7:40) **(C)**.

Rooms do have one advantage. Their baked shading includes colour bleeding, so painted walls look locally right. But painting a whole wall red should also tint the bounce light on neighbouring surfaces, and no method models that **(I)**. This is a limitation to state, not to solve.

## Recommended pipeline: precompute intrinsics offline, write albedo live

The core design is a **single Gaussian set with per-Gaussian side attributes** **(I)**. Each Gaussian stores linear `albedo` (RGB), `shading` (RGB, or scalar luminance to avoid colour casts) and a normal. The higher SH bands (1–3) stay untouched as the view-dependent residual. Fit albedo offline with geometry frozen, then define `shading = DC_colour / albedo`. The unpainted render then **reproduces the original exactly by construction**, and only albedo quality affects the paint. A stroke rewrites `albedo` for the brushed Gaussians and recomputes `DC = albedo′ × shading` in linear space. Splatfacto stores the DC colour in a display-like space (`rgb = 0.5 + C0·f_dc`), so convert to linear first. The cost is O(painted Gaussians) per stroke. One known approximation: a per-Gaussian product is not the per-pixel product of alpha-blended layers (Σαᵢ·Aᵢ·Sᵢ ≠ ΣαᵢAᵢ·ΣαᵢSᵢ). Lanvin's separate fields avoid this at the price of three render passes **(I)**.

### Tier 1: the cheapest feasible version (about a week of work)

The offline steps are **(I unless marked)**:

- Train with splatfacto as usual and clean floaters, for example with SuperSplat (MIT; 3.0 requires WebGPU) ([GitHub](https://github.com/playcanvas/supersplat)) **(C)**.
- Run **Marigold-IID-Lighting v1.1** (OpenRAIL++-M) on the training views, or **Careaga & Aksoy CID** (academic-only, patent pending) for colourful shading and higher resolution.
- Distil per-Gaussian albedo with **gsplat** (Apache-2.0) by rendering a feature channel with frozen geometry. Multi-view fusion averages out part of the per-view inconsistency.
- Take normals from each Gaussian's shortest axis or from a PCA plane fit.
- Ship albedo, shading and normals as a side binary. Spark documents no custom PLY attributes ([ext-splats.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/ext-splats.md)) **(C)**.

In the browser, use **Spark 2.4.0** (MIT, three.js, **WebGL2**) ([GitHub](https://github.com/sparkjsdev/spark)) **(C)**:

- Write colours through `SplatMesh.splatRgba` ("useful for baking RGB and opacity edits") or `packedSplats.setSplat`. Updating thousands to tens of thousands of splats per call is reasonable ([Spark docs](https://sparkjs.dev/docs/splat-mesh/)) **(C)**.
- Do not raycast every frame. Spark's splat raycast is synchronous WASM over all splats ([splat-mesh.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/splat-mesh.md)) **(C)**. Raycast once per stroke sample, or read back depth.
- Brushes: Flat is screen-space, and Tilt projects into the tangent plane at the hit normal. Masks are colour/depth/normal thresholds plus a front-surface depth test.

Tier 1 gives Deep Brush's wall demo (paint darkening under a cast shadow) on any splat. It gives weak Warp and soft decal edges **(I)**.

### Tier 2: the recommended best-practical version (2–4 weeks)

The offline steps are **(I unless marked)**:

- **Capture** a small scene densely and close up.
- **Train with a geometry-regularised method** so normals are trustworthy. Options are **DN-Splatter** (Apache-2.0, a nerfstudio method) ([maturk/dn-splatter](https://github.com/maturk/dn-splatter)) **(C)** or **2DGS in gsplat**.
- **Extract a mesh** with DN-Splatter Poisson meshing, or with **MILo** for detail (parts under Inria non-commercial terms) ([Anttwo/MILo](https://github.com/Anttwo/MILo)) **(C)**. Decimate it to roughly 100k–500k triangles for the cursor, normals and Warp.
- **Densify (split) Gaussians** on paintable surfaces so decal edges stay crisp. Lanvin's editor spawns new Gaussians on edited pixels for the same reason ([arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)) **(C)**.
- Replace the single-image prior with a **multi-view-consistent albedo prior**. Use **DiffusionRenderer Cosmos** (code Apache-2.0, weights NVIDIA Open Model License; ≥16 GB, 48 GB+ recommended; 57-frame 1280×704 clips), or **MVInverse** (feed-forward, Pi3 non-commercial), which also outputs diffuse shading you can use as a cross-check ([DiffusionRenderer](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer); [MVInverse](https://github.com/Maddog241/mvinverse)) **(C)**.

In the browser **(I)**:

- Raycast the mesh with three-mesh-bvh, giving a stable hit point and normal and the foreshortened-ellipse cursor.
- For **Warp**, run a JS port of the discrete exponential map over the mesh vertices, or over a shipped kNN graph of Gaussian centres inside the stamp footprint (a few thousand points). Use **potpourri3d**'s `compute_log_map` (MIT) offline to validate the JS port and to measure distortion ([potpourri3d](https://github.com/nmwsharp/potpourri3d)) **(C)**.
- Text, layers and undo live as albedo layers in JS arrays.
- [Inkray](https://github.com/IAMSebyi/inkray) (MIT) is the closest reference for the shading-preserving composite shaders and the planar/geodesic switch, though it would need porting from a 2.5D depth mesh to splats.

### Tier 3: the ambitious version, best quality regardless of compute

- **Lanvin's full three-field model.** Train separate albedo, shading and residual Gaussian sets on your capture with the [Inria code](https://github.com/graphdeco-inria/intr_decomp_3dgs) (**non-commercial**), supplying DiffusionRenderer albedo yourself **(C)**. In the browser, composite `A × S + R` per pixel with a custom multi-pass renderer. That renderer is unverified in Spark and is real engineering work **(I)**.
- **"Paint light"** **(I)**. Without shadows, run `S′ = S + Σₖ mₖ · max(0, n·Lₖ) · cₖ` live, with per-light painted masks mₖ. With shadows, bake per-Gaussian SH visibility offline (PRTGS-style, using 3DGRT or a mesh ray tracer, 9–16 floats per Gaussian) and evaluate it live. LuxRemix's OLAT-per-Gaussian design is the template for remixing the scene's *existing* lights.
- **An optional offline "commit" pass** **(I)**. After a live session, re-optimise the albedo Gaussians against the edited renders, as in Lanvin's edit stage or the TVCG 2026 single-image lift. This sharpens edges past the Gaussian-size limit.
- **Generative stamps** **(I)**. FLUX.1 Fill or similar models create stamp *images*, which are then placed analytically and never painted into the surface by diffusion.

**Repos to start from, with licence flags.** Non-commercial is acceptable for a class project but blocks any later product use.

| Component | Repo | Licence | Commercial use? |
|---|---|---|---|
| Browser renderer | [sparkjsdev/spark](https://github.com/sparkjsdev/spark) 2.4.0 | MIT | Yes |
| Frozen-geometry distillation, 2DGS | [nerfstudio-project/gsplat](https://github.com/nerfstudio-project/gsplat) | Apache-2.0 | Yes |
| Normal-regularised splat + mesh | [maturk/dn-splatter](https://github.com/maturk/dn-splatter) | Apache-2.0 | Yes |
| High-detail mesh | [Anttwo/MILo](https://github.com/Anttwo/MILo) | Parts Inria non-commercial | **No** |
| Multi-view albedo | [nv-tlabs/cosmos-transfer1-diffusion-renderer](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer) | Apache-2.0 code / NVIDIA Open Model License weights | Check the weights licence |
| Multi-view albedo + shading | [Maddog241/mvinverse](https://github.com/Maddog241/mvinverse) | Pi3 non-commercial | **No** |
| Per-view A/S/R (permissive) | [prs-eth/marigold-iid-lighting-v1-1](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1) | OpenRAIL++-M | Yes, with use restrictions |
| Per-view A/S/R (best colour) | [compphoto/Intrinsic](https://github.com/compphoto/Intrinsic) | Academic only, patent pending | **No** |
| Geometry priors | [microsoft/MoGe](https://github.com/microsoft/MoGe) | MIT | Yes |
| Three-field intrinsic splats | [graphdeco-inria/intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs) | Inria non-commercial | **No** |
| Geodesic log map | [nmwsharp/potpourri3d](https://github.com/nmwsharp/potpourri3d) | MIT | Yes |
| 2D Deep Brush reference | [IAMSebyi/inkray](https://github.com/IAMSebyi/inkray) | MIT (+ model licences) | Yes (code) |
| Baselines | [nv-tlabs/SplatPainting](https://github.com/nv-tlabs/SplatPainting), [loryruta/ReCoGS](https://github.com/loryruta/ReCoGS), [m-schuetz/Splatshop](https://github.com/m-schuetz/Splatshop) | Non-commercial / MIT / not checked | Mixed |
| Intrinsic diffusion (Adobe) | [zheng95z/rgbx](https://github.com/zheng95z/rgbx) | Adobe Research License | **No** |

## Conclusion

Moving Deep Brush into 3D changes which problem is hard. Adobe's main achievement is hallucinating geometry and intrinsics from a single photo. A splat already supplies geometry, consistent across views, so the cursor, masks and occlusion become simple bookkeeping. The quality bottleneck moves to **albedo consistency across views**, which today's video and multi-view inverse renderers have only just made usable, and to **representation resolution**, because a Gaussian is a pixel you cannot subdivide at paint time. Both bottlenecks shrink as the subject gets smaller and the capture gets denser. That is why the evidence favours objects and small scenes. Tier 2 sits where those trends meet: offline multi-view albedo plus live per-Gaussian albedo writes on a densely captured small scene.

The research opening is real but time-limited. Adobe holds every piece in-house, and the Inria group named mesh proxies for non-planar edits as their next step. A project that ships first and adds physical before/after ground truth, which no paper in this space has, would own a defensible niche.

## Open questions

1. **Is the per-Gaussian A×S product good enough at decal and shadow edges,** or does the alpha-blending mismatch force Lanvin-style separate fields and a multi-pass browser renderer?
2. **Can 3D fusion of single-image intrinsics (Marigold-IID, CID) match DiffusionRenderer or MVInverse** when geometry is frozen? Lanvin et al. found single-image priors harmed *reconstruction*, but did not test frozen-geometry albedo distillation.
3. **Which normals hold up on fabric folds:** shortest Gaussian axis, 2DGS, a MILo mesh, or monocular normal priors? No benchmark of normals on cloth folds was found.
4. **Do kNN-graph geodesics short-circuit across pinched or self-touching folds,** and is a mesh therefore mandatory for Warp on cloth?
5. **How much does Gaussian splitting cost in browser frame rate** compared with decal sharpness, and how many splats can Spark rewrite per stroke before latency becomes visible?
6. **Do nerfstudio splatfacto PLYs load unchanged in Spark 2.4.0?** The docs claim support for the "original gsplat format" but this was not tested. Is a Spark Dyno modifier reading a side buffer faster than CPU `splatRgba` baking?
7. **Is anyone's browser renderer for three-field intrinsic splats public?** None was found.
8. **What are the code and licence status of LuxRemix, LightBridge and AEGIR,** the main routes to "paint light" with real shadows?
9. **What are the licences of the Marigold V2 weights and the academic (SVD) DiffusionRenderer,** where sources conflict?
10. **What backbone and runtime does Deep Brush actually use, and what are the Labs preview's terms?** Adobe has published nothing.
11. **How should painting a large surface update bounce light on its neighbours?** No surveyed method models interreflection changes.
12. **Is the novelty claim still clear of unindexed late-2026 preprints?** The CVPR, ICCV and SIGGRAPH Asia 2026 accepted-paper lists were not exhaustively checked.
