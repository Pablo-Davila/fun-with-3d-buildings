# Paint the albedo, not the pixels: a 3D Deep Brush plan

You do not need to re-optimise the splat after each stroke. You also should not choose between "an imperfect mesh" and "a good splat". The plan has two halves. Once, offline, split every Gaussian's colour into **albedo** (the surface's own paint colour, with lighting removed) and **shading** (how much light reaches that spot: shadows, contact darkening, room tint). Then, live in the browser, a stroke overwrites the albedo of the Gaussians under the brush and the renderer multiplies the stored shading back in. That takes milliseconds and keeps the captured shadows, which is Deep Brush's trick carried into 3D. A **Gaussian splat** (a 3D scene made of millions of small, soft, coloured ellipsoids called Gaussians, fitted to photos) is the right thing to display. A *plain* splat, though, has worse geometry than photogrammetry: 1.96 mm mean error on the DTU benchmark against roughly 0.5–0.8 mm for geometry-regularised splats ([2DGS](https://arxiv.org/html/2403.17888); [TopoSurfel](https://arxiv.org/html/2608.20687)). So train a **geometry-regularised** splat and take a smoothed proxy surface from that same splat to place and wrap stamps. On Colab, an L4 does most of the work and an A100 handles the heavy albedo model. Skip the G4 and the TPUs. Run the painter locally, not through a Colab tunnel. No product or paper does all of this today. Substance 3D Painter needs a UV-mapped mesh, assumes de-lit colour and cannot load splats. The closest research, Lanvin et al. (I3D 2026), re-optimises after every edit and only edits flat surfaces. The closest products are browser splat editors that swap hue or project images without separating albedo from shading. A chair with its floor and a little room is also the right scale: big enough to contain the real contact shadow you want to keep, and small enough for clean geometry.

**Legend.** **(C)** means a cited source states the claim. **(I)** means it is inferred from cited facts. Research cut-off is 2026-11-19/20.

Two more terms appear below. A **UV map** flattens a 3D surface onto a 2D image so a texture can be painted on it; "U" and "V" are the image's two axes. A **decal** is an image (a logo, a sticker, text) stamped onto a surface. **Re-optimisation** means running the splat's training loop again (hundreds to thousands of gradient steps on a GPU) so the Gaussians agree with edited target images.

## Five direct answers

### 1. Re-optimisation: no per stroke; "predict the colour and paint over it" works if you paint the albedo

Plain answer: you can set the colour directly. The catch is *which* colour you set. If you overwrite the final colour of the Gaussians, you erase the shadows. Lanvin et al. show this for Splatshop, whose brush "erases both the shading and the texture" ([arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)) **(C)**. If you overwrite only the albedo and multiply by stored shading, the shadow stays where it was. No optimisation loop is needed for that, because it is just arithmetic on numbers already stored per Gaussian **(I)**.

Lanvin et al. re-optimise for a different reason. They paint in one 2D view, and "edits made from one view often degrade from other angles". They therefore render the edited albedo from a hemisphere of virtual views and re-fit only the albedo Gaussians, leaving shading untouched ([arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)) **(C)**. The coordinator read their released editor source on 2026-11-19 and found the numbers ([graphdeco-inria/intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs)) **(C)**:

| Viewer widget | What it does | Default re-optimisation | Slider range |
|---|---|---|---|
| `gs_viewer/widgets/complex_edit.py` | Texture image on a RANSAC proxy plane | `optimization_iterations = 1000` | 1–10000 |
| `gs_viewer/widgets/drawing.py` | 2D "Drawing" brush: colour, size, "Fit gaussians" button, "Optimize color only" checkbox | `optimization_iterations = 221` | 1–1000 |

These are viewer defaults, not numbers from the paper, and no timing is stated. The code hard-codes CUDA, so the editor cannot run on a Mac **(C)**. This corrects the earlier research notes, which said the numbers were "not found". A brush in 3D avoids Lanvin's problem altogether. If the stroke selects Gaussians by a 3D brush volume plus a visibility test, every view sees the same edit automatically **(I)**.

Direct painting has three hard limits **(C, from the sources cited)**:

- **Resolution.** Paint cannot be sharper than the Gaussians it recolours. Lanvin et al. spawn new Gaussians at 20% of edited pixels for this reason, and SplatPainter "effectively doubles the Gaussians" locally ([Lanvin](https://arxiv.org/html/2606.31637v1); [SplatPainter](https://arxiv.org/html/2512.05354)).
- **Bleeding.** Alpha blending mixes several Gaussians into each pixel, so per-Gaussian edits "bleed into unintended regions" ([Chao & Gingold, SIGGRAPH Asia 2026](https://arxiv.org/html/2609.03897)).
- **Shading.** Overwriting final colour erases shading, as above.

The answers are closed-form, not iterative. For resolution, spawn small flat child Gaussians under a decal. For bleeding, add a visibility threshold. For shading, use the albedo × shading split **(I)**.

If you want a "commit" pass later, fast closed-form tools now exist. **Instant Colorization** (April 2026) solves each Gaussian's colour by visibility-weighted least squares in **about 1 s on an RTX 4090, against 40–50 s for Adam-style optimisers** ([arXiv 2604.17155](https://arxiv.org/html/2604.17155)) **(C)**. **LUDVIG** (ICCV 2025) lifts 2D values onto Gaussians at "about 2 ms per image and feature dimension" ([arXiv](https://arxiv.org/html/2410.14462v5)) **(C)**. The SIGGRAPH Asia 2026 palette method recolours real splats in **5–15 ms on one CPU thread**, after a one-off fine-tune of 40 s to 3 min ([arXiv 2609.03897](https://arxiv.org/html/2609.03897)) **(C)**. The same paper measures the naive baseline, "2D edit then fine-tune", at 5.2 s per edit with novel-view artefacts **(C)**. Re-optimisation is worth offering only as an optional button that cleans decal seams near depth edges. Brush colour does not need it **(I)**.

### 2. Mesh vs splat: a plain splat is worse; a geometry-regularised splat plus a proxy from it is best

Your instinct is half right. An imperfect mesh does distort decals on curves. A *plain* Gaussian splat, however, is the worst geometry of the options. On the DTU object benchmark, vanilla 3DGS has a mean Chamfer error of **1.96 mm** and a Tanks-and-Temples F1 of **0.09**. 2DGS, a geometry-regularised splat, scores 0.80 mm and 0.32 ([2DGS, Tables 1–2](https://arxiv.org/html/2403.17888)) **(C)**. The 2026 geometry-regularised methods match photogrammetry:

| Method | Type | DTU Chamfer (mm, lower is better) | TnT F1 (higher is better) | Source |
|---|---|---|---|---|
| Vanilla 3DGS / splatfacto | Plain splat | 1.96 | 0.09 | [2DGS](https://arxiv.org/html/2403.17888) |
| 2DGS | Regularised splat | 0.76–0.80 | 0.32 | [2DGS](https://arxiv.org/html/2403.17888); [TopoSurfel](https://arxiv.org/html/2608.20687) |
| MILo | Regularised splat + mesh | 0.68 | 0.49 | [TopoSurfel](https://arxiv.org/html/2608.20687) |
| PGSR / QGS | Regularised splat | 0.53 / 0.54 | 0.50 / 0.50 | [TopoSurfel](https://arxiv.org/html/2608.20687) |
| TopoSurfel / PCAsplat | Regularised splat | 0.51 / 0.471 | 0.52 / 0.50 | [TopoSurfel](https://arxiv.org/html/2608.20687); [PCAsplat](https://arxiv.org/html/2610.11011) |
| COLMAP dense MVS | Photogrammetry | 0.519 | 0.515 (PCAsplat's run) / 0.21 (Neuralangelo's run) | [PCAsplat](https://arxiv.org/html/2610.11011); [Neuralangelo](https://arxiv.org/html/2306.03092) |
| Neuralangelo | Neural SDF (>24 h) | 0.61–0.62 | 0.50 | [TopoSurfel](https://arxiv.org/html/2608.20687) |

All values are **(C)**. Two caveats apply. First, the COLMAP baseline conflicts between papers (0.515 vs 0.21 on TnT), probably because of settings and meshing **(I)**. Second, PCAsplat's own re-runs put PGSR at 0.712 / 0.158 and MILo at 0.821 / 0.321, far below their published numbers ([PCAsplat](https://arxiv.org/html/2610.11011)) **(C)**. No peer-reviewed study benchmarks RealityScan or Metashape against these splats on geometry. The one 2025 Metashape-vs-3DGS study measured image sharpness: splats resolved **0.707 line pairs/mm against 0.561** for the photogrammetry texture ([Chougule 2025](https://arxiv.org/html/2508.07483)) **(C)**. That is the useful split. Splats win on *appearance detail*, and regularised splats tie photogrammetry on *shape* **(I)**.

The two fail differently. Photogrammetry gives holes and lumps. Splats give semi-transparent shells, floaters, and fake geometry behind shiny surfaces: 3DGS "often misinterprets reflections as physical geometry" ([Ref-Unlock](https://arxiv.org/pdf/2507.06103)) **(C)**. A glossy floor under your chair will hold a mirrored ghost of it. The brush must therefore hit the first opaque surface (median depth), not the averaged depth **(I)**, which 2DGS's ablation supports: expected depth gives 0.94 mm against 0.83 mm for median depth on DTU ([2DGS](https://arxiv.org/html/2403.17888)) **(C)**.

Decals need much less accuracy than these benchmarks measure. Projecting along a normal that is off by θ stretches the decal by 1/cos θ: **5° gives 0.4%, 10° gives 1.5%, 20° gives 6.4%** **(I, geometry)**. Raw monocular normal predictors are 15–20° off on average ([Vision Banana](https://arxiv.org/pdf/2604.20329)) **(C)**, so do not use them directly. High-frequency bumps are the real enemy of Warp. 1 mm noise every 1 cm inflates path length by about 10%, unevenly, so text wobbles **(I)**. The fix is to smooth geometry at the decal's scale (a plane or quadric fit over the brush radius), not to chase sub-millimetre accuracy **(I)**.

**The hybrid is now the standard pattern.** Lanvin et al. fit a RANSAC proxy plane to Gaussian centres. SplatMesh (CVPRW 2025) paints textures on a mesh and transfers them to Gaussians. MILo outputs a mesh and Gaussians from one optimisation ([Lanvin](https://arxiv.org/html/2606.31637v1); [SplatMesh](https://openaccess.thecvf.com/content/CVPR2025W/CV4Metaverse/papers/Zhou_SplatMesh_Interactive_3D_Segmentation_and_Editing_Using_Mesh-Based_Gaussian_Splatting_CVPRW_2025_paper.pdf); [MILo](https://github.com/Anttwo/MILo)) **(C)**. Take the proxy from the *same* splat, so alignment comes free, rather than registering a separate photogrammetry mesh **(I)**. Write the paint into the splat's own Gaussians and use the proxy only to compute where the stamp lands and how it wraps. A decal drawn on a separate mesh floating over a splat z-fights or looks like a floating sticker at a few millimetres of offset **(I)**.

### 3. Colab: the L4 is the workhorse, the A100 handles the albedo model, and the G4 and TPUs are traps

| Runtime | Hardware | VRAM | Units/hr (user-measured) | Use it for |
|---|---|---|---|---|
| T4 | Turing, sm_75 | 16 GB (15 usable) | ~1.2–1.3 | Per-image models: Marigold, CID, MoGe |
| **L4** | Ada, sm_89 | 24 GB (22.5 usable) | ~1.5 → **1.94 since late Oct** | **Default:** gsplat 3DGS/2DGS training, MVInverse, lifting albedo, PGSR |
| **A100 40/80** | Ampere, sm_80 | 40 or 80 GB ("High RAM") | 5.4–7 / 6.8 → **~8.9** | **DiffusionRenderer, MILo**, Lanvin's three-field training |
| G4 | RTX PRO 6000 Blackwell, **sm_120** | 96 GB | 8.7 → **>10** | Only if the A100 is unavailable and you accept rebuilding every CUDA extension |
| H100 | Hopper | 80 GB | ~18 | Greyed out: Pro+ only since Aug 2026, "likely permanent" |
| v5e-1 / v6e-1 TPU | TPU | n/a | ~2.9 / ~4.1 | **Nothing.** Every component uses custom CUDA kernels |

Sources: hardware ([Colab on X](https://x.com/GoogleColab/status/2029331896409464974); [GCP](https://docs.cloud.google.com/compute/docs/accelerator-optimized-machines); [NVIDIA compute capabilities](https://developer.nvidia.com/cuda-gpus)); measured specs and rates ([note.com](https://note.com/high_u/n/n59e05525fef7?hl=en); [McCormick](http://mccormickml.com/2024/04/23/colab-gpus-features-and-pricing/); [fastero](https://fastero.com/blog/google-colab-gpu)); the late-October rate increase ([colabtools #6194](https://github.com/googlecolab/colabtools/issues/6194)); and the H100 restriction ([#6076](https://github.com/googlecolab/colabtools/issues/6076)) **(C)**. Units cost **$10 per 100**, and Google publishes no official rates **(C)**. A full pipeline uses about 3–6 h of L4 (5–12 units) plus 2–4 h of A100-80 (15–36 units), so it fits in one 100-unit Pro month, roughly $2–5 of compute **(I)**.

The pitfalls, in order of how much time they cost:

- **Blackwell builds.** The G4 is sm_120. That needs CUDA ≥12.8 and every extension built from source. simple-knn also needs an `#include <cfloat>` patch ([gaussian-splatting #1295](https://github.com/graphdeco-inria/gaussian-splatting/issues/1295), [#1296](https://github.com/graphdeco-inria/gaussian-splatting/issues/1296)) **(C)**. gsplat ships no wheel past `pt24cu124`/cp310, and a full build of its main branch took **~66 min**. On a Colab T4, `BUILD_2DGS=0 BUILD_3DGUT=0 NUM_CHANNELS=3 TORCH_CUDA_ARCH_LIST=7.5` cut it to **313 s**, but you need 2DGS, which adds about 4 min ([gsplat #1001](https://github.com/nerfstudio-project/gsplat/issues/1001)) **(C)**. DiffusionRenderer on Blackwell needs CUDA 13, Transformer Engine built from source and code patches ([#13](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer/issues/13)) **(C)**. Nothing on the A100, L4 or T4 has these problems **(I)**.
- **Default runtime drift.** Colab's newest image is Python 3.13 with torch 2.14.1+cu130 ([backend-info](https://github.com/googlecolab/backend-info)) **(C)**. Old repos pin Python 3.9–3.10 and cu118 (MILo, PGSR, MVInverse). Either pin the **2026.07 runtime** (Python 3.12) ([runtime FAQ](https://research.google.com/colaboratory/runtime-version-faq.html)) **(C)**, or build a separate Python 3.10 environment with uv or micromamba, at 5–15 min per session **(I)**.
- **The nerfstudio Colab is broken.** The official `colab/demo.ipynb` pins `torch==2.0.1+cu118` and a cp310 tiny-cuda-nn wheel, and was last changed 2024-08-19. nerfstudio's last commit was 2025-07-29, and a September 2026 commenter asks whether it "has been abandoned" ([notebook](https://github.com/nerfstudio-project/nerfstudio/blob/main/colab/demo.ipynb); [#3732](https://github.com/nerfstudio-project/nerfstudio/issues/3732)) **(C)**. DN-Splatter pins nerfstudio 1.1.3 and gsplat 1.0.0 ([pyproject](https://github.com/maturk/dn-splatter/blob/main/pyproject.toml)) **(C)**. Run gsplat's `simple_trainer_2dgs.py` directly instead **(I)**.
- **Tunnels and policy.** Colab's FAQ bans "file hosting, media serving, or other web service offerings not related to interactive compute" and "connecting to remote proxies" on *all* runtimes ([Colab FAQ](https://research.google.com/colaboratory/faq.html)) **(C)**. Paying Pro+ users have had runtimes blocked for "suspected abusive activity" ([#6248](https://github.com/googlecolab/colabtools/issues/6248)) **(C)**. An ngrok or cloudflared tunnel serving a painting app plausibly falls under both bans **(I)**. Run everything heavy as batch jobs, download the outputs and serve the painter locally.
- **Availability.** Units do not guarantee a GPU. On 2026-11-19 a Pro user's G4 fell back to an A100 and then an L4 ([#6281](https://github.com/googlecolab/colabtools/issues/6281)) **(C)**. Save checkpoints to Drive as archives, and cache built wheels per GPU architecture **(I)**.

### 4. Substance 3D Painter: it handles meshes, not captures

Painter is not literally limited to one object. It takes several meshes, gives each material its own Texture Set, supports UDIM tiles (several UV images treated as one surface), and "under 10 million polys should be handled fine" ([Adobe performance guide](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/technical-support/performance-guidelines/mesh-and-uv-setup)) **(C)**. It imports .ply, but only as a mesh. No Adobe source says it imports Gaussian splats or point clouds ([Painter FAQ](https://www.adobe.com/cc-shared/fragments/products/substance3d/painter-faq)) **(C)**.

What it does well is the authoring layer. It offers layer stacks with masks, smart materials, baking, and automatic UV unwrapping on import ([Adobe](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/features/automatic-uv-unwrapping)) **(C)**. Its Warp projection deforms a texture on a grid snapped to the surface. Since **Painter 12.0 (March 2026) it also has "Warp to Geometry"**, a projection grid that "can dynamically wrap itself onto the underlying surface", aimed at decals on curves and "meshes with holes" and built with Adobe Research ([Adobe Blog](https://blog.adobe.com/en/publish/2026/03/09/more-control-less-friction-texturing-workflows-latest-substance-3d-innovations)) **(C)**. That is the closest commercial cousin of Deep Brush's Warp brush **(I)**.

What it cannot do for a captured chair in its room:

- **Keep the captured lighting.** New projects default to an OpenPBR shader that re-lights the base colour under an environment map ([12.1 notes](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/release-notes/version-12-1)) **(C)**. A photogrammetry texture loaded as base colour is lit twice, and paint is shaded by the virtual light, not the real one **(I)**. Adobe's own de-lighting lives in Sampler as a 2D material filter, and **Sampler removed 3D Capture in v5.1** ([Sampler 5.1](https://experienceleague.adobe.com/en/docs/substance-3d-sampler/using/release-notes/version-5-1-substance-3d-sampler)) **(C)**.
- **Load the splat.** You would have to mesh, decimate and unwrap first, and auto-unwrap "may fail" on degenerate scan faces ([Adobe](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/features/automatic-uv-unwrapping)) **(C)**.
- **Run in a browser.** It is a Windows/macOS desktop app. MAX 2026 added only an Arm Windows beta ([MAX 2026 release](https://news.adobe.com/news/downloads/pdfs/2026/11/umbrella-release-max-2026.pdf)) **(C)**.
- **Generate anything with AI.** The 12.x releases add no AI features to Painter ([12.2 notes](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/release-notes/version-12-2)) **(C)**.

It is free for enrolled students under a 12-month non-commercial licence ([Adobe EDU FAQ](https://helpx.adobe.com/enterprise/kb/substance-for-edu-faq.html)) **(C)**, so it is a cheap reference for "what good decal tools feel like", not a base to build on **(I)**.

### 5. Closest work today: no "Substance Painter for captures" exists, and these eight come nearest

| Rank | System | Kind | What it shares with your goal | What it lacks |
|---|---|---|---|---|
| 1 | **Lanvin et al.**, I3D 2026 ([arXiv](https://arxiv.org/html/2606.31637v1); [code](https://github.com/graphdeco-inria/intr_decomp_3dgs), Inria non-commercial) | Research + released editor | Real captured splats, separate albedo/shading/residual Gaussians, texture-plane and drawing-brush edits that keep shadows | Re-optimises per edit (1000 / 221 iterations by default); planar edits only; CUDA desktop viewer; rooms, not objects |
| 2 | **SplatPainter**, Stanford + Adobe ([arXiv 2512.05354](https://arxiv.org/html/2512.05354); [project](https://y-zheng18.github.io/SplatPainter/)) | Research | Paint-overs, graffiti and relighting on existing 3DGS at **~0.3 s per local edit** (A100) | Trained and shown on objects only; no code found |
| 3 | **Quick Gaussian Splat Editor**, rebuilt on Spark ([itch.io](https://tijerinart.itch.io/quick-gs-editor); [RadianceFields](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)) | Browser product | Brush/lasso selection, HSV, clone stamp, and camera **projection of images onto splats** | No lighting separation; no text; closed source |
| 4 | **SplatPaint 1.0** ([splatpaint.app](https://splatpaint.app/)) | Browser product (gated alpha) | Claims "paint, sculpt, relight and animate" | Nothing verifiable; the main novelty risk |
| 5 | **NVIDIA "Painting with 3D Gaussian Splat Brushes"**, SIGGRAPH 2025 ([project](https://splatpainting.github.io); [code](https://github.com/nv-tlabs/SplatPainting), non-commercial) | Research + code | Live stamping along surface splines on captured splats | Stamps captured splat chunks; does not adapt to target lighting |
| 6 | **InstantSticker**, AAAI 2025 ([arXiv](https://arxiv.org/html/2504.06620)) | Research | Shading-aware, ARAP-warped stickers at ~80 FPS | Meshes of single objects; "dependent on high-quality mesh input"; no code |
| 7 | **KIRI 3DGS Render** for Blender ([GitHub](https://github.com/Kiri-Innovation/3dgs-render-blender-addon), GPL-2.0) and **Splatshop** ([GitHub](https://github.com/m-schuetz/Splatshop), MIT) | Desktop tools | Real brush painting on splats (Blender vertex-paint brushes; hue-brushing on 100M splats) | Overwrite colour, so shading is lost |
| 8 | **Spark "Splat Painter" example** ([source](https://raw.githubusercontent.com/sparkjsdev/spark/main/examples/splat-painter/index.html)) | Browser example, MIT | Live brush in three.js that keeps per-splat luminance while replacing hue | Hue swap, not an albedo edit; fails dark-to-light; drops view-dependent colour on export |

All rows are **(C)** for the facts and **(I)** for the ranking. GTAvatar (Eurographics 2026) proves the "Gaussians sample a shared UV texture, edit with no re-optimisation" design, but only for heads ([arXiv](https://arxiv.org/html/2512.09162)) **(C)**. On the mesh side, **3DCoat 2026.11** comes closest to "paint a raw scan now". Its vertex painting and Ptex need no UVs, and its new node materials preview "before retopology or UV mapping" ([3DCoat](https://3dcoat.com/release_note/v202611/)) **(C)**. Even so, it re-lights rather than keeping captured light **(I)**.

## Survey 1: scan and mesh painters all assume de-lit colour and UVs

The mesh-painting world splits into two families by how colour is stored. **UV-texture painters** need a cleaned, unwrapped mesh first: Painter 12.2, Mari 7.5, Marmoset Toolbag 5.03, InstaMAT 2026, ArmorPaint 1.0, Unreal's Texture Color mode, and browser painters such as Mixos and Aphene. **Per-vertex or per-face painters** work on raw dense scans: 3DCoat vertex paint and Ptex, ZBrush Polypaint, and Blender's sculpt-mode colour attributes, which "keeps the smooth performance of sculpting, up to dozens of millions of faces" ([Blender](https://code.blender.org/2022/02/sculpt-development-update/)) **(C)**. With per-vertex colour, sharpness is capped by vertex density, the mesh analogue of the Gaussian-size cap **(I)**.

The notable 2026 releases are these **(C)**:

- **Mari 7.5** (stable 2025-12-03) adds Multi-Paint and Texture Transfer, and the free Non-commercial edition has "all the functionality" apart from some export formats ([Foundry](https://learn.foundry.com/mari/7.5/Content/release_notes/7.x/Mari_7.5v1_ReleaseNotes.html); [Non-commercial](https://learn.foundry.com/mari/Content/getting_started_guide/installation_licensing/mari_non_commercial.html)).
- **ArmorPaint 1.0** (September 2026) was rewritten in C, sells for $19, has zlib-licensed source and targets WebGPU. That makes it the most hackable reference for a custom painter ([Digital Production](https://digitalproduction.com/2026/09/12/armorpaint-1-0-swaps-haxe-for-c/)).
- **ZBrush 2027.0** adds a UV editor and Selection Sets that store polypaint ([Maxon](https://support.maxon.net/hc/en-us/articles/15780513877788)).
- **Blender 5.3** (2026-11-10) brings **native Gaussian splats**. It imports PLY/SPZ/glTF into a point-cloud data-block, renders them emissively by default, and gives only "rudimentary" relighting with a BSDF ([Digital Production](https://digitalproduction.com/2026/11/11/blender-5-3-splat-happens-and-everything-else-gets-better/)). There is no splat paint mode.
- **Unity's Polybrush** is deprecated from Unity 6.3 ([Unity](https://docs.unity3d.com/Packages/com.unity.polybrush@1.2/manual/faq.html)).

De-lighting tools for scans are old and semi-manual. Metashape Pro's Remove Lighting states that "delighting in strong shadows is not supported" ([Agisoft](https://agisoft.freshdesk.com/support/solutions/articles/31000158885)) **(C)**. The free Agisoft Texture De-Lighter (2019) works from rough lit/shadow brush hints ([CG Channel](https://www.cgchannel.com/2019/07/download-free-texture-de-lighting-tool-agisoft-de-lighter)) **(C)**. The one 2026 AI scan de-lighter found, vdmrcll's, has had its **weights removed "due to potential legal complications"** ([GitHub](https://github.com/vdmrcll/ai-texture-delighter)) **(C)**. No tool packages "paint on albedo, re-apply the original shading". You can still fake it in UV space by computing S = T / A per texel (T = scan texture, A = de-lit texture), painting A, and displaying A′·S **(I)**. That is exactly Deep Brush's layer idea, and it is the mesh route to the same result.

Making a chair-and-floor scan paintable in these tools follows a known chain: decimate, unwrap, then reproject colour from the dense scan. RealityScan's Simplify and Texture Reprojection automate part of it ([RealityScan help](https://rshelp.capturingreality.com/en-US/tools/reprojection.htm)) **(C)**, and xatlas (MIT) is the scriptable open-source unwrapper ([xatlas](https://www.github.com/jpcy/xatlas/releases)) **(C)**. Studios such as Embark built in-house "one-click" tools for this, which shows it is not trivial ([Embark](https://medium.com/embarkstudios/one-click-photogrammetry-17e24f63f4f4)) **(C)**. No source quantifies the hours involved. Expect one to a few hours of cleanup, most of it on thin chair legs and the chair–floor contact **(I)**.

## Survey 2: splat editors can select, tint and relight, but none paints albedo

The 2026 splat-editing market is busy but stops short of your goal. **SuperSplat 3.x** (latest 3.9.2, 19 Nov 2026; MIT) was rebuilt on WebGPU and grades colour per selection (tint, temperature, saturation, brightness). Its Sphere Brush paints a *selection*, not colour ([PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/); [releases](https://github.com/playcanvas/supersplat/releases)) **(C)**. **Spark 2.4.0** (19 Oct 2026; MIT; three.js, WebGL2) offers SDF-shaped `SplatEdit` volumes with MULTIPLY, SET_RGB and ADD_RGBA modes, plus Dyno per-splat modifiers ([Spark docs](https://sparkjs.dev/docs/splat-editing/); [CHANGELOG](https://github.com/sparkjsdev/spark/blob/main/CHANGELOG.md)) **(C)**. Its Splat Painter example sets RGB to `brushColor × (lumOld/lumNew)`, skips splats darker than 0.1, has a divide-by-zero bug for black paint, and exports SPZ with `maxSh: 0` ([source](https://raw.githubusercontent.com/sparkjsdev/spark/main/examples/splat-painter/index.html)) **(C)**. That is a luminance-preserving hue swap. It keeps the captured darkness *including the albedo's own darkness*, so you cannot paint a dark chair light **(I)**.

Lighting awareness has spread fast, but almost entirely as *relighting* (adding new light) rather than *de-lighting* (removing the captured light). **PlayCanvas `GsplatRelighting`** renders a proxy mesh under standard lights with shadows into a screen-space texture and multiplies splat colour by it ([PlayCanvas](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/relighting/)) **(C)**. That is the same "something × shading" compositing a 3D Deep Brush needs, which makes it a ready template **(I)**. Babylon.js 9 lets splats cast shadows ([RadianceFields](https://radiancefields.com/babylon.js-v9.0-3dgs-gets-shadows-sogs-and-triangle-splatting-support-announced)) **(C)**. Offline, Nuke 17.1, Octane 2026, V-Ray 7, Arnold 7.5.2 and the Unreal plugins (WallGS Pro, XGRIDS LCC, Volinga, whose sales end on 1 Dec 2026) all relight splats ([Foundry](https://learn.foundry.com/nuke/17.1/content/comp_environment/splats/relighting_splats.html); [VP Land](https://www.vp-land.com/stories/volinga-ends-plugin-and-suite-license-sales-december-1-as-its-gaussian-splatting-tech-move)) **(C)**. Only **SideFX Labs' "Delight GSplats"** node (August 2026, free) recovers "approximate diffuse albedo" ([splats.com](https://www.splats.com/2026/08/11/houdini-splat-relighting-nodes)) **(C)**. Its quality is undocumented, but it makes a useful comparison baseline for your own albedo step **(I)**.

Image projection onto splats exists in two places: Quick GS Editor's "Project" tool and the CS 184 Splat Painter's Viser-based image mapping ([itch.io](https://tijerinart.itch.io/quick-gs-editor); [GitHub](https://github.com/lionelvlv/cs184splatpainter)) **(C)**. The CS 184 project page carries no licence; its code lives in a separate Viser fork. **3ds Max 2027.2** made splats a native editable object with colour-based selection and recolouring ([Digital Production](https://digitalproduction.com/2026/07/23/3ds-max-2027-2-adds-editable-splats/)) **(C)**. Blender 5.3 add-ons cover repair: Gaussian Splat Patch (GPL-3.0) clones, heals and bridges holes, and Splat Repair (Apache-2.0) reconstructs painted-over areas ([RadianceFields](https://radiancefields.com/gaussian-splat-patch-brings-clone-stamp-and-healing-brushes-to-gaussian-splats-in-blender); [RadianceFields](https://radiancefields.com/splat-repair-brings-a-repair-brush-to-gaussian-splats)) **(C)**. No product found has a text tool or curvature-following stamps on splats **(C, by absence)**.

World Labs Marble edits *generated* worlds by prompt, not your capture ([World Labs](https://worldlabs.ai/blog/marble-world-model)) **(C)**. Niantic's splat relighting is a partner-only beta that bakes shadows into per-Gaussian spherical harmonics and does no de-lighting ([Niantic Spatial](https://www.nianticspatial.com/blog/introducing-gaussian-splat-relighting)) **(C)**. As a browser host, Spark fits a three.js stack best. PlayCanvas is the alternative if built-in shadowed relighting matters more **(I)**.

## Survey 3: closed-form colour and textured Gaussians replace the optimisation loop

Three families make live painting possible without re-optimisation.

**Closed-form lifting** turns 2D values into per-Gaussian values using the renderer's own blending weights. LUDVIG computes f_i = Σ w̄_i·F, where w is each Gaussian's alpha-blending weight ([arXiv](https://arxiv.org/html/2410.14462v5)) **(C)**. FlashSplat solves 2D-mask-to-Gaussian labelling as a one-step linear program in about 30 s ([arXiv](https://arxiv.org/abs/2409.08270v1)) **(C)**. Instant Colorization solves per-Gaussian SH coefficients with Tikhonov regularisation ([arXiv](https://arxiv.org/html/2604.17155)) **(C)**. All three blur at the Gaussian scale and mislabel large Gaussians that straddle a boundary **(C)**. Use one of them **offline** to turn per-view albedo maps into per-Gaussian albedo with frozen geometry. That step is the core of your precompute **(I)**. Licences matter here. LUDVIG uses a custom Inria/Naver licence, and FlashSplat and Instant Colorization carry the Inria/MPII 3DGS non-commercial licence ([naver/ludvig](https://github.com/naver/ludvig); [Instant Colorization code](https://github.com/dlieber01/Instant-Colorization-of-Gaussian-Splats)) **(C)**. The weighted-average formula is simple enough to reimplement in gsplat (Apache-2.0) **(I)**.

**Direct per-Gaussian painting** is what shipping tools do. Splatshop's painting "does not involve any optimization", and its "center" intersection mode "avoids selecting nearby large splats" ([Lanvin](https://arxiv.org/html/2606.31637v1); [Splatshop README](https://github.com/m-schuetz/Splatshop)) **(C)**. The recipe for your brush **(I)**:

1. Raycast to the first surface hit.
2. Take Gaussians whose centres lie inside the brush sphere and pass a depth-visibility test.
3. Optionally apply Deep Brush's Color, Distance and Orientation masks as per-Gaussian tests.
4. Write the albedo DC term (the view-independent base colour).

For a large Gaussian under a small stroke, either leave it alone (Splatshop) or spawn flat child Gaussians at brush resolution that copy the parent's shading **(I)**. No paper does explicit local *splitting* for painting **(C, by absence)**.

**Textured Gaussians** store sub-primitive detail in per-primitive texture tiles: GStex (Apache-2.0), Textured Gaussians (CVPR 2025, Apache-2.0, includes a real "Chair" capture), BBSplat, Content-Aware Texturing (Inria), TextureSplat, LGTM, and the very fast atlas method "Bake It Till You Make It" at 2,700–4,400 FPS ([GStex](https://github.com/victor-rong/GStex); [Textured Gaussians](https://textured-gaussians.github.io); [BITYMI](https://arxiv.org/abs/2607.13808)) **(C)**. Only GStex and Texture-GS demonstrate editing, and none runs in three.js splat viewers without a custom shader **(C/I)**. PointGT (ECCV 2026) learns a UV map for point-based texture editing, again on objects ([arXiv](https://arxiv.org/abs/2609.03341)) **(C)**.

**Mesh-bound Gaussians** are mature for avatars. In GTAvatar, edits "on the maps" need "no re-optimisation" ([arXiv](https://arxiv.org/html/2512.09162)) **(C)**. No 2025–26 paper binds Gaussians of a *real captured scene* to a UV atlas for painting **(C, by absence)**, which is open ground for your Warp mode. Triangle Splatting+ and MeshSplatting (Apache-2.0) give game-engine meshes with per-vertex colour, at lower visual quality than 3DGS ([TS+](https://arxiv.org/abs/2509.25122)) **(C)**. Feed-forward editors are not yet instant for local paint on real captures. FluSplat takes ~20 s on an H200 and rebuilds from two views ([arXiv](https://arxiv.org/html/2604.20038)) **(C)**.

## Survey 4: object-in-context research has decals, intrinsics and insertion, but never together

Two systems place shading-aware decals on reconstructions. InstantSticker uses 4 anchors, an ARAP-parameterised UV patch, a per-vertex shadow factor and image-based lighting. Its warp-distortion metric scores **0.001 against 0.472–0.565** for baselines, but it was tested only on NeRF-Synthetic, Shiny Blender and DTU objects ([arXiv](https://arxiv.org/html/2504.06620)) **(C)**. The other is Lanvin et al., on rooms. Their training takes ~21–29 min against 5–6 min for 3DGS on an H100, and rendering runs at 96–128 FPS against 420–831 FPS, because of three passes ([arXiv](https://arxiv.org/html/2606.31637)) **(C)**. GraftRay (Oct/Nov 2026) and LightHarmony3D (Mar 2026) insert *meshes* with cast shadows into splats. They do not paint textures ([GraftRay](https://arxiv.org/abs/2610.37036); [LightHarmony3D](https://arxiv.org/html/2603.29209)) **(C)**.

For the albedo prior, the most useful new item is **MVID** (Dec 2025; v3 Aug 2026). It outputs view-consistent albedo, per-view diffuse shading and a per-view non-diffuse residual, which is exactly the A·S + R split painting needs. No code link or speed is given ([arXiv](https://arxiv.org/abs/2512.23667)) **(C)**. **MVInverse** outputs albedo, diffuse shading and normals in "seconds" ([arXiv](https://arxiv.org/abs/2512.21003)) **(C)**. Generative propagation methods take one painted view and spread it with video or multi-view diffusion: Tinker (ICLR 2026, ~15 min per edit), 3DOT (NeurIPS 2025, 23.5 min), EditCast3D and Edit360. None preserves captured shading by construction ([Tinker](https://arxiv.org/html/2508.14811); [3DOT](https://arxiv.org/html/2503.18853v2)) **(C)**. They are only useful as an offline "commit" step or to generate stamp images **(I)**.

The object-in-context scale has the best evidence behind it. Curvature-following decal methods are evaluated only on isolated objects or avatars. Generic 3D editors use **Mip-NeRF 360 object-in-context scenes** (garden, kitchen, counter) as their real benchmark (Tinker, LightHarmony3D, RTR-GS). The one room-scale intrinsic editor shows texture leaking into shading and edits limited to planes ([Tinker](https://arxiv.org/html/2508.14811); [RTR-GS](https://arxiv.org/pdf/2507.07733); [Lanvin](https://arxiv.org/html/2606.31637)) **(C)**. A chair plus its floor sits in that tested regime, and it contains the contact shadow and room colour cast that only exist in context **(I)**. Two things stay unsolved. No method returns an object's cast shadow on the floor as a separate layer **(C, by absence)**. Inpaint360GS still reports "residual shadow artifacts" when objects are removed ([arXiv](https://arxiv.org/pdf/2511.06457)) **(C)**. So promise repainting, not moving the chair **(I)**. No paper covers fold-following prints on captured upholstery. The precedent is GTAvatar- and DAGSM-style UV-bound Gaussians on template garments ([DAGSM](https://openaccess.thecvf.com/content/CVPR2025/papers/Zhuang_DAGSM_Disentangled_Avatar_Generation_with_GS-enhanced_Mesh_CVPR_2025_paper.pdf)) **(C)**.

## Survey 5: geometry choice depends on the training objective, not the format

The geometry evidence is in answer 2. Three further points matter for the build. First, normal quality follows depth–normal consistency terms. 2DGS's normal-consistency term improves reconstruction accuracy by 46% at a cost of 0.8 dB PSNR ([2DGS-R](https://arxiv.org/html/2510.16837)) **(C)**, which is a geometry-for-looks trade you want. In low-texture rooms, photometric-only splats "severely struggle", and DN-Splatter's monocular priors fix that ([DN-Splatter](https://arxiv.org/html/2403.17822)) **(C)**. A chair is textured enough that 2DGS or PGSR without priors should suffice **(I)**. Second, gsplat's `rasterization_2dgs()` returns rendered normals, depth-derived surface normals and **median depth** directly ([gsplat docs](https://docs.gsplat.studio/main/apis/rasterization.html)) **(C)**, so the proxy surface and normals come out of training for free. Third, for Warp, a discrete exponential map runs in O(N log N), one extra step in Dijkstra's algorithm ([Schmidt et al. 2006](https://web.engr.oregonstate.edu/~grimmc/content/papers/sig2006tm/sig2006tm.pdf)) **(C)**. That is easy in JavaScript on a k-nearest-neighbour graph of smoothed Gaussian centres. geometry-central's point-cloud heat solver computes a robust log map on raw points ([geometry-central](https://geometry-central.net/pointcloud/algorithms/heat_solver/)) **(C)**, which makes it a good offline check.

In the browser, Spark's `SplatMesh.raycast` returns hit points, and three.js r186 added a native `GaussianSplat` whose raycast intersects each splat's ellipsoid ([Spark](https://sparkjs.dev/docs/splat-mesh/); [RadianceFields](https://radiancefields.com/three.js-ships-its-native-gaussian-splat-renderer-and-splat-raycasting-in-r186)) **(C)**. Raycasting a decimated proxy mesh gives a steadier hit and normal than either **(I)**. Capture guidance from practitioners **(C, blog guidance)**: lock exposure and focus, shoot three orbits (low, eye level, high), use 60–150 frames for a small object and 70–80% overlap, and avoid flash ([3DGS Viewers](https://www.3dgsviewers.com/learn/guide/pipeline/capture); [polyvia3d](https://www.polyvia3d.com/guides/gaussian-splatting-from-photos)). Lanvin et al. used "a few hundred images" ([arXiv](https://arxiv.org/html/2606.31637)) **(C)**. For context, add frames looking along the floor at the chair's base. Matte a glossy floor, or expect a reflection layer **(I)**.

## Survey 6: Colab works if you stay on sm_80/sm_89 and batch everything

The component-level detail behind answer 3:

| Component | Best runtime | Key constraint | Source |
|---|---|---|---|
| COLMAP 4.2.1 global mapper / pycolmap | CPU or your laptop | GLOMAP is now merged into COLMAP; CPU pycolmap has cp313 and macOS arm64 wheels | [COLMAP](https://github.com/colmap/colmap/releases); [pycolmap](https://pypi.org/project/pycolmap/) |
| gsplat 3DGS / 2DGS | L4 | Build from source with feature gates; uses "up to 4x less GPU memory" than Inria 3DGS | [gsplat](https://github.com/nerfstudio-project/gsplat); [#1001](https://github.com/nerfstudio-project/gsplat/issues/1001) |
| PGSR | L4 / A100-40 | cu118 install; last push 2024-12-25 | [PGSR](https://github.com/zju3dv/PGSR) |
| MILo | A100-80 | Python 3.9, torch 2.3.1, CUDA 11.8 tested; `cudaMalloc` crashes reported even on an H100-80; `--data_device cpu` helps | [MILo](https://github.com/Anttwo/MILo); [#38](https://github.com/Anttwo/MILo/issues/38) |
| intr_decomp_3dgs | A100-40 (L4 likely) | cu124 torch; three 30k-iteration stages; train headless; editing needs `local` mode on CUDA | [README](https://github.com/graphdeco-inria/intr_decomp_3dgs) |
| DiffusionRenderer (Inverse only) | A100-80 | Python 3.10, transformer-engine 1.12; 28.9 GB Inverse weights; ~27 GB video peak; must run at 704×1280 in 57-frame chunks | [README](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer); [HF](https://huggingface.co/collections/zianw/cosmos-transfer1-diffusionrenderer-6849f2a4da267e55409b8125); [#27](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer/issues/27) |
| MVInverse | L4 | torch 2.5.1 from cu118 (swap for cu121+); 4.06 GB checkpoint; one open issue reports blurry albedo | [README](https://github.com/Maddog241/mvinverse); [#16](https://github.com/Maddog241/mvinverse/issues/16) |
| Marigold IID-Lighting v1.1 | T4 | In diffusers; 1.73 GB fp16; outputs A, S, R | [HF](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1) |
| compphoto/Intrinsic (CID) | T4 | **Official Colab notebook**; academic use only | [GitHub](https://github.com/compphoto/Intrinsic) |
| MoGe-2/3 | T4 / L4 | MIT; 60 ms per image; MoGe-3 pins CUDA 13 (matches Colab), no macOS | [MoGe](https://github.com/microsoft/MoGe) |
| Inkray backend | L4, or locally without Marigold V2 | FastAPI; Marigold V2 is a ~43 GB download and needs ~17 GB VRAM | [Inkray](https://github.com/IAMSebyi/inkray) |

All rows are **(C)** for the constraints. None of these has an official Colab notebook except CID and Marigold (for depth) **(C)**. Each session is disposable **(I)**:

- Keep small model weights in an `HF_HOME` on Drive.
- Download DiffusionRenderer's 29 GB straight to `/content` each session.
- Tar built wheels per GPU architecture.
- Checkpoint to Drive.
- Run long jobs with `nohup`.

The VM has ~188 GB of free disk on every GPU type, enough for DiffusionRenderer's 70 GB requirement ([note.com](https://note.com/high_u/n/n59e05525fef7?hl=en)) **(C)**. Free sessions last at most 12 h, Pro+ up to 24 h, and one run with background execution enabled was still killed after ~2 h ([Colab FAQ](https://research.google.com/colaboratory/faq.html); [#5979](https://github.com/googlecolab/colabtools/issues/5979)) **(C)**.

## Recommended pipeline: one regularised splat, one offline albedo pass, one live albedo brush

Each Gaussian carries linear `albedo` (RGB), `shading` = DC colour ÷ albedo, and a normal. The higher spherical-harmonic bands, which encode view-dependent shine, stay as a residual. Because shading is defined as a ratio, the unpainted splat renders exactly as captured, and only albedo quality affects painted areas **(I)**. A stroke sets albedo′ and recomputes DC = albedo′ × shading.

One approximation remains. A per-Gaussian product is not the per-pixel product of blended layers. Lanvin's separate Gaussian sets avoid this at the cost of three render passes **(I)**.

| # | Step | GPU | Repo (licence) | Notes |
|---|---|---|---|---|
| 0 | Capture chair + floor + ~1 m of room | none | — | Three orbits plus floor-level frames at the contact; 150–300 sharp stills; locked exposure **(I)** |
| 1 | Camera poses | CPU / laptop | [COLMAP 4.2.1](https://github.com/colmap/colmap) (licence not checked in notes) | Global mapper; saves units **(I)** |
| 2 | Geometry-regularised splat | **L4** | [gsplat](https://github.com/nerfstudio-project/gsplat) `simple_trainer_2dgs.py` (Apache-2.0); alt. [PGSR](https://github.com/zju3dv/PGSR) (licence not checked) | Gives normals and median depth; avoid vanilla splatfacto **(I)** |
| 3 | Clean floaters, crop | none (browser) | [SuperSplat](https://github.com/playcanvas/supersplat) (MIT) | WebGPU required **(C)** |
| 4 | Proxy surface | L4 / CPU | 2DGS median-depth TSDF mesh, or [MILo](https://github.com/Anttwo/MILo) on **A100-80** (parts Inria non-commercial); [xatlas](https://www.github.com/jpcy/xatlas/releases) (MIT) if UVs are needed | Decimate to 100k–500k triangles; smooth at stamp scale **(I)** |
| 5 | Per-view intrinsics | **T4** (cheap) / **L4** / **A100-80** (best) | [Marigold IID-Lighting](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1) (OpenRAIL++-M) → [MVInverse](https://github.com/Maddog241/mvinverse) (Pi3 non-commercial) → [DiffusionRenderer](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer) (Apache-2.0 code, NVIDIA Open Model License weights) | Multi-view-consistent albedo is the quality bottleneck **(I)** |
| 6 | Lift albedo to Gaussians, frozen geometry | **L4** | LUDVIG-style weighted average reimplemented on gsplat (Apache-2.0); or [Instant Colorization](https://github.com/dlieber01/Instant-Colorization-of-Gaussian-Splats) (Inria/MPII non-commercial) | Threshold on a Gaussian's total weight to avoid edge bleed **(I)** |
| 7 | Export | none | — | PLY plus a side binary (albedo, shading, normal); Spark documents no custom PLY attributes ([ext-splats.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/ext-splats.md)) **(C)** |
| 8 | Live painter | your browser | [Spark 2.4](https://github.com/sparkjsdev/spark) (MIT); [Inkray](https://github.com/IAMSebyi/inkray) (MIT) as the composite and geodesic reference; [potpourri3d](https://github.com/nmwsharp/potpourri3d) (MIT) to validate the log map offline | Brush = albedo write; Flat = screen projection; Tilt = tangent-plane projection; Warp = exponential map; decals spawn child Gaussians **(I)** |
| 9 | Optional "commit" | **L4** | Instant Colorization, or a few hundred iterations on new Gaussians only | Cleans decal seams; never needed for brush colour **(I)** |

**Cheapest version (about $1 of Colab, roughly a week of work) (I).** Shoot on a phone and pose with COLMAP on your laptop. Train gsplat 2DGS on an L4 (about 1 h including the build) and run Marigold IID-Lighting on a T4. Lift albedo with a hand-written weighted average in gsplat, and take normals from 2DGS. In Spark, build the albedo brush with the three masks, Flat and Tilt stamps, and a JS exponential-map Warp on a kNN graph of Gaussian centres. Every licence here permits commercial use, though Marigold carries use restrictions. Spark's MULTIPLY tint and its luminance-preserving painter are your baselines. Expect soft decal edges on large Gaussians and some per-view albedo inconsistency.

**Ambitious version (about 30–50 units, 3–4 weeks) (I).**

- **Capture.** Shoot DSLR-quality stills.
- **Geometry.** Train MILo on an A100-80 for a mesh and Gaussians that are aligned by construction.
- **Albedo.** Run DiffusionRenderer Inverse on the A100-80, and cross-check with MVInverse or MVID on an L4.
- **Three-field variant.** Optionally train Lanvin's albedo/shading/residual model with that albedo on an A100-40 and compare it with your single-set version. It is non-commercial, and a browser multi-pass renderer for it does not exist yet.
- **Warp and text.** Unwrap the MILo mesh with xatlas and bind each Gaussian to a triangle and barycentric UV, GTAvatar-style. Warp stamps and text then become texture writes, with child Gaussians spawned under sharp decals.
- **Paint light.** Add a PlayCanvas-style proxy-mesh shading multiplier.
- **Comparison.** Benchmark your albedo against SideFX Labs Delight GSplats.
- **Evaluation.** Stick a real printed sticker on the chair and capture it again, then compare that against your virtual decal. No paper in this space evaluates against physical ground truth.

## What changed since the 19 November report

Six things changed:

1. **Lanvin's editor.** Lanvin's editor has a 2D drawing brush as well as the texture plane. Both re-optimise, by default 221 and 1000 iterations, per the source read on 2026-11-19. The earlier description, "rectangle → plane → re-optimise, not a live brush", was incomplete.
2. **Re-optimisation.** "Do we need re-optimisation?" now has a firm no, backed by Instant Colorization (Apr 2026), the SIGGRAPH Asia 2026 palette paper, LUDVIG and SplatPainter.
3. **Training choice.** The earlier cheap tier trained with vanilla splatfacto and the recommended tier used DN-Splatter. The new evidence says splatfacto geometry is poor (DTU 1.96 mm), nerfstudio's Colab path is broken, and DN-Splatter's pins are the most fragile. gsplat 2DGS, PGSR or MILo replace them.
4. **Scale.** The scale verdict narrows from "objects or small dense scenes" to "object in context", matching the Mip-NeRF 360-style benchmarks and keeping the contact shadow.
5. **Products.** Six product changes since the earlier report:
   - Spark's painter turns out to be a luminance-preserving hue swap, not just a tint.
   - Quick GS Editor now projects images on Spark.
   - SplatPaint 1.0 is a new, unverifiable novelty risk.
   - Painter 12.0's Warp to Geometry is Adobe's closest decal tool.
   - Blender 5.3 imports splats natively.
   - SideFX Labs ships the only splat de-lighter.
6. **Papers and venues.** MVInverse's "CVPR 2026" venue could not be re-confirmed (arXiv lists none). MVID and SplatPainter (Stanford + Adobe) are new entries. SplatPainter's venue is listed as ECCV 2026 on the conference site ([ECCV](https://eccv.ecva.net/virtual/2026/poster/4992)), though its arXiv page states none. The Colab analysis is new.

## Conclusion

The question has shifted from "how do I avoid re-optimising" to "how good is my albedo". Once shading is stored separately, every brush, stamp and mask is cheap bookkeeping on Gaussians. The remaining quality limits are offline and measurable: how consistent the albedo is across views, and how big the Gaussians are where you paint. Both improve with a closer, denser capture of a single object in its setting. That is why the chair-plus-floor scale is a strength, not a compromise.

The geometry debate also dissolves. The useful split is not mesh against splat but *regularised* against *unregularised* training, with the splat as the thing you see and paint and a smoothed proxy as the thing that steers the brush. On compute, the cheapest path is also the most reliable: stay on L4 and A100, avoid Blackwell builds and tunnels, and keep painting local. Adobe co-authors SplatPainter and built Warp to Geometry, so the window for a first shading-preserving splat brush with physical before/after evaluation is open but will not stay open long.

## Open questions

1. Does the per-Gaussian albedo × shading product hold up at shadow and decal edges, or does alpha-blend mixing force Lanvin-style separate fields and a multi-pass browser renderer?
2. With frozen geometry, how close does lifted single-image albedo (Marigold IID, CID) get to DiffusionRenderer, MVInverse or MVID on a chair? No study compares them.
3. How do child Gaussians spawned under a decal compare visually with Lanvin's re-optimised edits? Nobody has measured it.
4. Do kNN-graph geodesics short-circuit across cushion folds or chair slats, making a mesh proxy mandatory for Warp?
5. How many Gaussians can Spark rewrite per stroke before latency shows, and is a Dyno modifier reading a side buffer faster than CPU `splatRgba` baking?
6. What does SplatPaint 1.0 actually do, and will SplatPainter or MVID release code?
7. How good is SideFX Labs' Delight GSplats on indoor objects? No evaluation exists.
8. Does diff-gaussian-rasterization build against Colab's default CUDA 13 / torch 2.14? Only cu128 builds are reported.
9. What are the licences of PGSR, RaDe-GS, ReparamGS-Palette and COLMAP? They were not checked in this research.
10. Is the novelty claim clear of late-2026 work? The SIGGRAPH Asia 2026 programme and citation trails of Lanvin and InstantSticker were not exhaustively walked.
