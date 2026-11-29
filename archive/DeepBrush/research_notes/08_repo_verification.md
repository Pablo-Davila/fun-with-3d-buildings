# Repo and model verification for a "3D Deep Brush" splat-painting pipeline (fact-check, 2026-11-19)

Method: GitHub metadata pulled with `gh api repos/...`, `/commits`, `/readme`, `/contents` and `/license` on 2026-11-19. Model licences come from the Hugging Face API tags and model cards. Project pages and arXiv were fetched with WebFetch or curl. Star counts and dates are as of 2026-11-19. "Confirmed" means seen on the primary page. "Differs" means the primary source contradicts the earlier claim.

## 1. graphdeco-inria/intr_decomp_3dgs (Lanvin et al., I3D 2026)

### Takeaway
The code is released and complete enough to use: training code, an editing viewer and one pretrained scene. "Code will release on publication" is outdated. However, the repo does **not** run DiffusionRenderer. You must supply the pseudo-GT albedo maps yourself, and the paper's authors produced them with DiffusionRenderer. The code is a Python/CUDA desktop pipeline (PyOpenGL + imgui viewer), not a web pipeline. It carries an Inria non-commercial licence.

### Cited Findings
- **Confirmed:** the repo exists with the description "Official implementation of 'Intrinsic decomposition and editing of 3D Gaussian splats', Lanvin et al. I3D 2026". It has **10 stars** and **3 commits**, all made 2026-06-18/19 (last commit 2026-06-19, "Update README with pretrained model link"). The earlier claim of "3 commits, ~10 stars" is correct. — [GitHub](https://github.com/graphdeco-inria/intr_decomp_3dgs)
- **Confirmed:** arXiv 2606.31637 exists with this title. — [arXiv](https://arxiv.org/abs/2606.31637). The README BibTeX lists the work as Proc. ACM CGIT 2026, DOI 10.1145/3804495, HAL hal-05602203. The author order in the BibTeX is Lanvin, Lucas, Hu, Bousseau, Drettakis; the README header lists Hu before Lucas. — [README](https://github.com/graphdeco-inria/intr_decomp_3dgs)
- **Contents (confirmed):**
  - Files: `train.py`, `render.py`, `evaluate.py`, `gaussian_viewer.py`, `gs_viewer/`, a `diff-gaussian-rasterization` submodule, `third_party/{fused_ssim, simple-knn}`, and `scripts/make_depth_scale.py`. — [GitHub contents](https://github.com/graphdeco-inria/intr_decomp_3dgs)
  - Training has three sequential stages, by default 30k iterations each:
    - Albedo, saved as `albedo.ply`.
    - Shading, saved as `shading.ply`, with the albedo frozen.
    - Residual, saved as `residual.safetensors`. The residual Gaussians are seeded where `gt - albedo*shading > 0.1`.
  - Input must be COLMAP `sparse/0` plus images, **albedo maps** and inverse depth maps (`--albedo albedo --depths depths`). — [README](https://github.com/graphdeco-inria/intr_decomp_3dgs)
  - **Output format:** two standard-ish 3DGS PLYs (albedo set and shading set) plus a safetensors residual. It is **not** a single PLY with extra per-Gaussian attributes; the layers are separate Gaussian sets. — [README](https://github.com/graphdeco-inria/intr_decomp_3dgs)
- **Editing viewer (confirmed):** `gaussian_viewer.py` is a "unified PyOpenGL + imgui viewer" built on graphdecoviewer.
  - It has `local`, `server` and `client` modes. Only `local` supports editing: "selection-box → texture plane → multi-view re-optimization".
  - The editing workflow uploads an image and edits the albedo Gaussians in `Albedo` render mode. Per the abstract, it is limited to **planar surfaces**. — [README](https://github.com/graphdeco-inria/intr_decomp_3dgs)
- **DiffusionRenderer step: differs from the claim / not in the repo.**
  - The project page says the authors "leverage DiffusionRenderer [Liang et al. 2025] to predict albedo maps from input images". — [Project page](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/)
  - The repo has no DiffusionRenderer script. The README only asks for an "albedo" subfolder of pseudo-GT. — [README](https://github.com/graphdeco-inria/intr_decomp_3dgs)
- **Pretrained (confirmed but minimal):** the `pretrained/` and `datasets/` directories each list only `synthetic_room.zip`. The pretrained zip is about 2.2 GB (Content-Length 2,212,994,199). — [pretrained](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/pretrained/); [datasets](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/datasets/)
- **Hardware:**
  - The README says only "Tested on windows with nvcc 12.5 and Ubuntu 24.04 with gcc 12 and cuda 12.1". It installs torch for cu124. No GPU model or VRAM figure is stated. — [README](https://github.com/graphdeco-inria/intr_decomp_3dgs)
  - The project page says experiments ran on the Grid'5000 cluster and gives no GPU model. — [Project page](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/)
- **Licence (confirmed):** Inria software licence, "research and/or evaluation purposes only", and "cannot use... for commercial purposes". The original 3DGS licence also applies. GitHub reports it as NOASSERTION. — [LICENSE.md](https://github.com/graphdeco-inria/intr_decomp_3dgs/blob/main/LICENSE.md)

### Inferences
- To reproduce on our own capture, you would also have to run DiffusionRenderer separately (see item 6) to make the albedo folder, plus a depth estimator for the inverse depth maps.
- The albedo, shading and residual PLYs could in principle each be loaded as separate SplatMeshes in Spark. Rendering `albedo × shading` would then need a custom compositing pass (not verified).

### Gaps
- GPU and VRAM needs and training time: not stated in the README or on the project page. I could not text-extract the PDF (no PDF tools available locally).

## 2. IAMSebyi/inkray

### Takeaway
The repo exists, and its README backs most of the claimed features. However, it is a **single-photograph** (2.5D) editor, not a Gaussian-splat or multi-view tool. It is also brand new: created 2026-11-14, 37 commits, 6 stars. Its stack is a React/TypeScript/Three.js WebGL2 frontend with a Python FastAPI inference backend. The source is MIT; some optional models are non-commercial.

### Cited Findings
- **Confirmed:** "Paint beyond pixels. Open-source, depth-aware painting for images."
  - 6 stars. Created 2026-11-14; last push 2026-11-18; 37 commits.
  - GitHub reports the licence as NOASSERTION because the LICENSE file is MIT text plus a third-party weights notice. — [GitHub](https://github.com/IAMSebyi/inkray)
- **Confirmed:** it describes itself as an "open-source, geometry- and lighting-aware photo editor inspired by Adobe's Project Deep Brush". — [README](https://github.com/IAMSebyi/inkray)
- **Confirmed:** MIT licence, "Copyright (c) 2026 Iorga Sebastian-George". Model weights fall under their own upstream licences. — [LICENSE](https://github.com/IAMSebyi/inkray/blob/main/LICENSE)
- **Models (confirmed):**

  | Model | Status | Outputs | Platforms | Licence |
  |---|---|---|---|---|
  | MoGe-3 | Optional `.[moge]` extra; the default when available | depth, points, normals, intrinsics | CUDA only (no macOS) | MIT |
  | Apple Depth Pro | Base install | depth, FOV | CPU/CUDA | Apple AMLR |
  | Marigold Normals v1.1 | Base install | normals | CPU/CUDA | OpenRAIL++-M |
  | Marigold IID Lighting v1.1 | Base install | albedo, shading, residual | CPU/CUDA | OpenRAIL++-M |
  | Marigold V2 Albedo/Normals | Optional | albedo / normals | Linux CUDA only | not stated in this summary |
  | Latent Intrinsics | Optional | albedo | CPU/CUDA | non-commercial |
  | IID-in-the-Wild (Careaga, compphoto/Intrinsic) | Optional | linear albedo, colorful diffuse shading, residual | CPU/CUDA | non-commercial |

  - Marigold V2 is a 43 GB download and needs about 17 GB VRAM. — [README](https://github.com/IAMSebyi/inkray)
- **Painting modes (confirmed per README):**
  - Planar projection with "local PCA plane fitting".
  - Curved-surface projection using "intrinsic first-fundamental-form metrics and bounded shortest-path geodesic distances across the continuous 2.5D mesh".
  - Artwork wrapping by "parallel-transported tangent parameterizations".
  - A 2D fallback.
  - Foreground occlusion by depth test.
  - "Flat / Shading / Texture" lighting-aware compositing modes on the GPU.

  — [README](https://github.com/IAMSebyi/inkray)
- **Stack (confirmed):** the frontend is "React 19 + strict TypeScript + Vite + Three.js" with a WebGL2 renderer. The backend is a FastAPI service with disk caches. Inference runs once per photo; painting, geodesics and compositing then run client-side "without per-frame server calls". It needs Python 3.10+ and Node 20+. — [README](https://github.com/IAMSebyi/inkray)
- **Maturity (confirmed):**
  - All development happened 2026-11-14 to 11-18.
  - There is a CI and Playwright e2e workflow.
  - The latest commits add the model selectors, a "3D pivot" (an orbit-origin pivot in the 3D mesh viewer, not a pivot to 3D scenes), and smoothing. — [commits](https://github.com/IAMSebyi/inkray/commits)

### Inferences
- Inkray is the most directly reusable reference for the *image-space* Deep Brush logic: the planar/geodesic switch, the shading-preserving composite, and the Three.js shaders. It would need porting from a single 2.5D depth mesh to splat geometry.
- Its MIT frontend code could be borrowed. The Marigold IID weights are OpenRAIL++-M, which allows use with restrictions.

### Gaps
- I did not inspect the source to verify that the geodesic solver works as described; only the README was read. There are no releases or published demo.

## 3. nv-tlabs/SplatPainting (SIGGRAPH 2025)

### Takeaway
The code is released as a single "code release" commit (2026-01-09). It is a Python/CUDA desktop GUI that paints with *splat brushes*, meaning cloned pieces of other captures, not colour. It loads any standard 3DGS PLY as the canvas. The repo as a whole is non-commercial.

### Cited Findings
- **Confirmed:** 33 stars, 1 commit ("code release", 2026-01-09). The homepage is splatpainting.github.io. — [GitHub](https://github.com/nv-tlabs/SplatPainting)
- **Licence (confirmed):** `deps/gsplats` is under the Inria/MPII non-commercial licence and the rest is Apache 2.0, "Thus, the entire repository is limited to non-commercial research and evaluation use." — [README](https://github.com/nv-tlabs/SplatPainting)
- **Requirements (confirmed):**
  - Python 3.9 conda environment, PyTorch 2.5.1 (CUDA 12.1 example).
  - Needs JonathonLuiten/diff-gaussian-rasterization-w-depth, so an NVIDIA CUDA GPU is required.
  - No VRAM figure is stated. — [README](https://github.com/nv-tlabs/SplatPainting)
- **Arbitrary scenes (confirmed):**
  - Run with `python main.py --scene <path-to-gsplat-scene-ply> --brush <brush-folder>`, where "the scene ply file here is the 'canvas'".
  - Brushes are made by selecting part of any loaded scene (conn-comps or iterative-bbox) and saving it.
  - Painting has Stroke and Clone modes. An optional invisible plane "surface proxy" is available.
  - Sample scenes and brushes are on Google Drive. — [README](https://github.com/nv-tlabs/SplatPainting)

### Inferences
- Any 3DGS PLY should work as a canvas, including nerfstudio splatfacto exports once they are in INRIA PLY layout. SplatPainting does not do lighting-preserving recolouring.

### Gaps
- It is not stated whether nerfstudio-specific PLY field names load without conversion, or how much VRAM is needed.

## 4. Spark (sparkjsdev/spark)

### Takeaway
The claimed version is right: **npm 2.4.0**, released 2026-10-19/20. Spark is MIT-licensed, has 3,927 stars and is very active (pushed 2026-11-19). It is **WebGL2 only**, not WebGPU. All the painting-relevant APIs exist: `SplatEdit` with MULTIPLY/SET_RGB/ADD_RGBA, Dyno object and world modifiers, `PackedSplats.setSplat`, a `splatRgba` override and Three.js raycasting. It loads .ply (including the compressed variant), .spz (v4 read added in 2.4.0), .sog, .splat and .ksplat. Arbitrary extra per-splat attributes are **not** a documented feature.

### Cited Findings
- **Confirmed:** `package.json` reads `"name": "@sparkjsdev/spark", "version": "2.4.0"`, and npm `latest` = 2.4.0 (modified 2026-10-20).
  - GitHub releases: v2.4.0 (2026-10-20), v2.3.1 (10-01), v2.3.0 (09-30), v2.2.0 (09-11), v2.1.0 (05-18).
  - MIT licence; 3,927 stars. — [GitHub](https://github.com/sparkjsdev/spark); [CHANGELOG](https://github.com/sparkjsdev/spark/blob/main/CHANGELOG.md)
- **Confirmed (2.4.0 changelog):** "Add SPZ v4 read support", "Address raycasting precision and speed issues", and a fix for dropped SH degree 3. — [CHANGELOG](https://github.com/sparkjsdev/spark/blob/main/CHANGELOG.md)
- **WebGL2, not WebGPU (confirmed):**
  - The docs say: "Spark is a dynamic 3DGS renderer built for THREE.js and WebGL2"; "targeting 98%+ WebGL2 support".
  - The overview lists "requiring WebGPU" as a limitation of *other* libraries. — [overview.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/overview.md)
- **`SplatEdit` (confirmed):** applies SDF shapes (spheres, boxes, planes...) that produce an RGBA+XYZ field at each splat centre. The blend modes are `MULTIPLY` (the default), `SET_RGB` and `ADD_RGBA`. The parameters include `sdfSmooth` and `softEdge`. — [splat-editing.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/splat-editing.md)
- **Per-splat overrides (confirmed):**
  - `packedSplats.setSplat(index, center, scales, quaternion, opacity, color)`, `getSplat`, `pushSplat`, `forEachSplat`. — [packed-splats.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/packed-splats.md)
  - `SplatMesh.splatRgba`: an "Optional `RgbaArray` to overwrite splat RGBA values with custom values. Useful for 'baking' RGB and opacity edits". — [splat-mesh.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/splat-mesh.md)
  - `recolor` tint. — [splat-mesh.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/splat-mesh.md)
- **GPU modifiers (confirmed):** `objectModifiers` and `worldModifiers` (`GsplatModifier[]`), plus covariance variants. After changing them, call `updateGenerator()` to compile the pipeline to the GPU. The Dyno docs exist (`dyno-overview.md`, `dyno-stdlib.md`). — [splat-mesh.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/splat-mesh.md)
- **Raycasting (confirmed):** `SplatMesh.raycast()` conforms to `THREE.Raycaster`, with `raycastable` and `minRaycastOpacity` (default 0.2). It "is synchronous and uses a WebAssembly-based ray-splat intersection algorithm that iterates over all points. Raycasting against millions of splats have a noticeable delay, and should not be called every frame." — [splat-mesh.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/splat-mesh.md)
- **Formats (confirmed):** auto-detects `.ply` ("original 'gsplat' format, compressed SuperSplat/gsplat variant, and plain x/y/z/r/g/b point clouds"), `.spz`, `.sog`/`.zip` and `.rad`. `.splat` and `.ksplat` are detected by extension or `fileType`. — [loading-splats.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/loading-splats.md)
- **Extra attributes: differs / not found.**
  - `ExtSplats` (32 B/splat) has an `extra` field documented only for SH data (`sh1`, `sh2`, `sh3a`, `sh3b`). — [ext-splats.md](https://github.com/sparkjsdev/spark/blob/main/docs/docs/ext-splats.md)
  - I found no documented way to load custom PLY properties such as albedo or shading channels.

### Inferences
- For live painting, a practical route is a CPU-side `splatRgba` or `setSplat` update for the brushed splats. A Dyno world modifier that reads a paint texture is the GPU alternative.
- Because raycasting is slow, picking should be done once per stroke sample, not every frame, or through a depth readback.
- Intrinsic layers (albedo and shading) would have to be loaded as separate SplatMeshes or as side buffers parsed by our own code.

### Gaps
- I did not verify whether nerfstudio splatfacto PLYs load directly; the docs say "original gsplat format" PLY, which splatfacto's `ns-export gaussian-splat` follows.

## 5. SuperSplat 3.0 (playcanvas/supersplat)

### Takeaway
SuperSplat Editor **3.0.0 was released 2026-09-08**. It is open source (MIT, 10,689 stars), now at v3.9.2 (2026-11-19). 3.0 is a WebGPU rewrite and **requires WebGPU**. Its "painting" is a 3D Sphere Brush for *selection*, plus per-splat colour grading. It has no texture or colour painting that preserves lighting.

### Cited Findings
- **Confirmed:** repo `playcanvas/supersplat`, "3D Gaussian Splat Editor", MIT, 10,689 stars. Latest commit "3.9.2" on 2026-11-19. Recent releases: v3.9.0 (11-17), v3.8.0 (11-11), v3.0.0 (2026-09-08). The last 2.x release is v2.32.x (July 2026, `v2` branch). — [GitHub](https://github.com/playcanvas/supersplat); [v3.0.0 release](https://github.com/playcanvas/supersplat/releases/tag/v3.0.0)
- **Confirmed:** "SuperSplat Editor 3.0 is a ground-up rewrite of the renderer and the editor's data model on WebGPU... **SuperSplat 3.0 requires WebGPU**." The CPU sort worker and the WebGL2 path are gone. — [v3.0.0 release](https://github.com/playcanvas/supersplat/releases/tag/v3.0.0)
- **Selection and painting (confirmed):**
  - A "New 3D Sphere Brush tool (Shift+B): paint a stroke and each sample is depth-picked to a world position, so the brush follows the surface". Strokes split across depth discontinuities.
  - "Selection Depth" (surface only) and "Selection Footprint" switches; lasso, polygon, flood and eyedropper tools.
  - The per-gaussian instance state holds "selection, locks, transform and colour indices". — [v3.0.0 release](https://github.com/playcanvas/supersplat/releases/tag/v3.0.0)
- **Colour (confirmed):**
  - "Colors" colour grading is now in the Scene Manager, with an **Apply** button to bake the grade. — [v3.0.0 release](https://github.com/playcanvas/supersplat/releases/tag/v3.0.0)
  - v3.7.0 added copy/paste of colours. — [releases](https://github.com/playcanvas/supersplat/releases)
  - The 3.1–3.9 release notes mention no albedo, lighting or paint-colour tool. — [releases](https://github.com/playcanvas/supersplat/releases)
- **Exports (confirmed):** PLY, compressed PLY, SOG, SPZ and .ssproj, streamed through splat-transform. — [v3.0.0 release](https://github.com/playcanvas/supersplat/releases/tag/v3.0.0)

### Inferences
- SuperSplat is a good tool for cleanup and selection, and its sphere-brush depth-picking is a useful UX reference. Its engine is PlayCanvas (WebGPU), not three.js.

### Gaps
- I did not test whether colour grading can be limited to a selection only, as opposed to the whole splat.

## 6. NVIDIA DiffusionRenderer (Cosmos version)

### Takeaway
`nv-tlabs/cosmos1-diffusion-renderer` **redirects** to `nv-tlabs/cosmos-transfer1-diffusion-renderer`, which has 860 stars and was last pushed 2025-10-02. The code is Apache 2.0 and the weights are under the NVIDIA Open Model License. It needs at least 16 GB VRAM (≥48 GB recommended), about 56 GB of weights and about 70 GB of disk. Video input is 57 frames at 1280×704.

### Cited Findings
- **Confirmed:** querying `repos/nv-tlabs/cosmos1-diffusion-renderer` returns `nv-tlabs/cosmos-transfer1-diffusion-renderer`, "High-quality video de-lighting and re-lighting based on Cosmos video diffusion framework". It has 860 stars, Apache-2.0, and a last commit on 2025-10-02 ("update readme"). — [GitHub](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer)
- **Licences (confirmed):** "source code is released under the Apache 2 License. Models are released under the NVIDIA Open Model License." — [README](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer)
- **Hardware (confirmed):**
  - "NVIDIA GPU with at least 16GB VRAM, recommend to have >=48GB VRAM"; CUDA 12.0+; "At least 70GB free disk space".
  - Tested on A100 80 GB and A6000 48 GB.
  - Image mode needs about 16 GB. Video inverse rendering peaks at about 27 GB, and `--offload_diffusion_transformer --offload_tokenizer` reduces memory.
  - The weights are about 56 GB on Hugging Face and need an HF token. — [README](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer)
- **Input and output (confirmed):**
  - Frames are extracted with `--frame_rate 24 --resize 1280x704 --max_frames=57`, and inference uses `--num_video_frames 57`. Single images use `--num_video_frames 1`.
  - Outputs are G-buffers: "basecolor, normal, depth, roughness, and metallic". — [README](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer)
- **Confirmed:** the academic (SVD-based) version is separate: `nv-tlabs/diffusion-renderer`, 442 stars, last push 2025-06-13. — [GitHub](https://github.com/nv-tlabs/diffusion-renderer); [Cosmos README news](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer)

### Inferences
- Our pano captures would have to be cut into perspective crops at 1280×704. Each 57-frame window is processed independently, so consistency across windows is not guaranteed.
- A 16 GB GPU is the floor; a CS 280A team would probably need a cloud A100 or A6000.

### Gaps
- Run time per 57-frame clip is not stated in the README.

## 7. MVInverse (CVPR 2026)

### Takeaway
The code, weights and training code are released: repo `Maddog241/mvinverse` (205 stars, training code added 2026-04-01) and HF model `maddog241/mvinverse`. It is feed-forward, built on Pi3/VGGT. It takes a folder of multi-view images and outputs albedo, metallic, roughness, diffuse shading and normals. The LICENSE file is a **Pi3 non-commercial** licence. The HF weights have no licence tag.

### Cited Findings
- **Confirmed:** repo `Maddog241/mvinverse`, "[CVPR2026] Code Release of MVInverse: Feedforward Multi-view Inverse Rendering in Seconds". 205 stars; created 2025-12-20; last commit 2026-04-01 ("add training code and guide"). — [GitHub](https://github.com/Maddog241/mvinverse)
- **Confirmed:** the README links the HF model `maddog241/mvinverse` and an HF Space demo. The HF API shows no licence tag (last modified 2026-03-02). — [README](https://github.com/Maddog241/mvinverse); [HF model](https://huggingface.co/maddog241/mvinverse)
- **Licence (confirmed):** the LICENSE file begins "Pi3 for non-commercial purposes / Copyright (c) 2025 the authors / All rights reserved". GitHub reports it as NOASSERTION. — [LICENSE](https://github.com/Maddog241/mvinverse/blob/main/LICENSE)
- **Inputs (confirmed):**
  - `python inference.py --data_path <images_dir> --save_path <out>`, with `num_frames` (-1 = all), `ckpt` and `device` (cuda or cpu).
  - It installs torch 2.5.1 for cu118. — [README](https://github.com/Maddog241/mvinverse)
- **Outputs (confirmed):** "albedo, metallic, roughness, diffuse shading, and surface normals". It uses a VGGT/Pi3-style alternating-attention transformer and consistency fine-tuning on real videos. — [Project page](https://maddog241.github.io/mvinverse-page/); [arXiv 2512.21003](https://arxiv.org/abs/2512.21003); [CVPR poster](https://cvpr.thecvf.com/virtual/2026/poster/37709)
- **Speed:** only "in seconds" and "a single forward pass"; no numbers on the project page or README. — [Project page](https://maddog241.github.io/mvinverse-page/)

### Inferences
- MVInverse is a lighter, multi-view-consistent alternative to DiffusionRenderer for producing albedo and shading pseudo-GT per image, but it is non-commercial. It also acknowledges compphoto/Intrinsic, which is academic-only.

### Gaps
- Maximum number of views, input resolution and VRAM are not stated.

## 8. ReCoGS (STAG 2025)

### Takeaway
The code exists: `loryruta/ReCoGS`, MIT, 9 stars, last push 2025-11-25. It is a native C++/CUDA/TensorRT interactive tool. It **recolours** a pre-trained 3DGS by mapping a 2D selection to 3D and fine-tuning colours in the background. It does not preserve lighting through intrinsic decomposition.

### Cited Findings
- **Confirmed:** paper by Rutayisire, Capodieci and Pellacini (Univ. Modena and Reggio Emilia), STAG 2025, DOI 10.2312/stag.20251329; arXiv 2511.18441. — [arXiv](https://arxiv.org/abs/2511.18441); [EG DL](https://diglib.eg.org/handle/10.2312/stag20251329)
- **Confirmed:** repo `loryruta/ReCoGS`, "pipeline and a tool for interactively ReColoring a pre-trained gaussian splatting scene". MIT; 9 stars.
  - Requirements: an NVIDIA GPU with Compute Capability ≥7.5, vcpkg, CUDA 12.6 and TensorRT 10.8. It is built with CMake.
  - Run with `./build/recogs <point_cloud.ply>`. "Any colmap dataset can be used".
  - The first launch takes more than 10 minutes because TensorRT compiles a stereo-matching model. — [README](https://github.com/loryruta/ReCoGS)
- The method uses a pre-trained depth or stereo model to lift the 2D selection to 3D, reprojects the edit onto the training views, and fine-tunes the scene. — [arXiv](https://arxiv.org/abs/2511.18441)
- The claim of about 10 GB GPU memory comes from a third-party summary only (Emergent Mind) and is **unverified**. — [Emergent Mind](https://api.emergentmind.com/papers/2511.18441)

### Inferences
- ReCoGS needs the training views (a COLMAP dataset) for its fine-tuning step, not just a PLY.

### Gaps
- VRAM and per-edit latency are not confirmed from the primary paper.

## 9. potpourri3d / geometry-central `PointCloudHeatSolver.compute_log_map`

### Takeaway
**Confirmed:** `pp3d.PointCloudHeatSolver(P)` exists, with `compute_distance`, `extend_scalar`, `get_tangent_frames`, `transport_tangent_vector` and **`compute_log_map(sourceP)`** on raw N×3 point clouds. The library is MIT, latest v1.4.0 (2026-03-24).

### Cited Findings
- **Confirmed:** the README's "Point Cloud Distance & Vector Heat" section shows:
  - `solver = pp3d.PointCloudHeatSolver(P)`
  - `solver.compute_distance(4)`
  - `solver.extend_scalar(...)`
  - `basisX, basisY, basisN = solver.get_tangent_frames()`
  - `solver.transport_tangent_vector(sourceP, [6., 6.])`
  - `logmap = solver.compute_log_map(sourceP)`
  - signed distance to curves.

  "Repeated solves are fast after initial setup." — [README](https://github.com/nmwsharp/potpourri3d)
- **Confirmed:** the mesh version `MeshVectorHeatSolver.compute_log_map(v_ind, strategy='AffineLocal')` also exists. — [README](https://github.com/nmwsharp/potpourri3d)
- **Confirmed:** 598 stars; MIT; releases v1.4.0 (2026-03-24) and v1.3.0 (2025-07-02). — [GitHub](https://github.com/nmwsharp/potpourri3d)

### Inferences
- `compute_log_map` on splat centres gives exactly the geodesic polar UVs needed for curvature-following decal or brush wrapping. It runs offline in Python, not in the browser.

### Gaps
- Behaviour on noisy or anisotropic splat-centre clouds is not tested.

## 10. Careaga & Aksoy (compphoto/Intrinsic), Marigold-IID-Lighting v1.1, MoGe-2/3

### Takeaway
- compphoto/Intrinsic is **academic-use only** (possibly patented). It outputs linear albedo, colourful diffuse shading and residual.
- Marigold-IID-Lighting v1.1 is **OpenRAIL++-M**. It outputs linear albedo, diffuse shading and residual at about 768 px.
- MoGe is **MIT** (code and the HF weights checked). MoGe-2 `-normal` variants and both MoGe-3 checkpoints output normals. MoGe-3 has no macOS support.

### Cited Findings
- **Confirmed (compphoto/Intrinsic):**
  - 393 stars; last commit 2026-04-03.
  - LICENSE: "This software is for academic use only... The methods implemented as a part of this software may be covered under patents or patent applications." — [LICENSE](https://github.com/compphoto/Intrinsic/blob/main/LICENSE)
  - With `load_models('v2')`, outputs include `hr_alb` (final albedo), `dif_shd` (diffuse shading), `residual`, `dif_img`, `gry_shd` and others, as "linear intrinsic components". — [README](https://github.com/compphoto/Intrinsic)
- **Confirmed (Marigold IID Lighting v1.1):**
  - HF licence tag `openrail++`, described as "CreativeML Open RAIL++-M".
  - Outputs albedo, diffuse shading and non-diffuse residual, with I = A×S + R. "All outputs are in linear space" in [0,1]; the input is sRGB.
  - Effective resolution is about 768 px.
  - Paper arXiv 2505.09358; HF last modified 2025-05-20. — [HF card](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1)
- **Confirmed (prs-eth/Marigold repo):** Apache-2.0 code; 3,259 stars; last commit 2026-09-06. — [GitHub](https://github.com/prs-eth/Marigold)
- **Confirmed (MoGe):**
  - The LICENSE text is MIT ("Copyright (c) Microsoft Corporation"); GitHub shows NOASSERTION. 3,170 stars; V3 merged 2026-08-19; last push 2026-11-14. — [LICENSE](https://github.com/microsoft/MoGe/blob/main/LICENSE)
  - Model table: MoGe-1 `moge-vitl` has no normals. MoGe-2 `moge-2-vitl` has metric scale but no normals. MoGe-2 `moge-2-{vitl,vitb,vits}-normal` and MoGe-3 `moge-3-{vitg,vitl}` have metric scale and normals.
  - Output dict: `points`, `depth`, `intrinsics`, `normal` (H,W,3, OpenCV camera coordinates, "optional").
  - "macOS is not supported: MoGe-3 depends on FlexGEMM... Triton". — [README](https://github.com/microsoft/MoGe)
  - HF tags: `Ruicheng/moge-3-vitl` and `Ruicheng/moge-2-vitl-normal` are `license:mit`. — [HF moge-3-vitl](https://huggingface.co/Ruicheng/moge-3-vitl)

### Inferences
- For a team on Macs, Marigold IID v1.1 and MoGe-2-normal are the portable options; MoGe-3 needs a CUDA box.

### Gaps
- I did not check the licence of `moge-3-vitg` or the DINOv2 backbone directly; Inkray's README says the DINOv2 backbone is Apache 2.0.

## 11. gsplat, DN-Splatter, MILo

### Takeaway
- gsplat (Apache-2.0) includes **2DGS** (trainer and viewer examples) and **3DGUT** (integrated April 2025, actively extended in 2026). I found no intrinsic or relightable feature. PyPI is still 1.5.3 (2025-07-04); `main` holds unreleased v1.6.0 changes.
- DN-Splatter is at **maturk/dn-splatter**, not `maturationsupplement/...` (404). It is a nerfstudio method (`ns-train dn-splatter`), last commit 2025-07-05, so it is low-maintenance.
- MILo code is released (Anttwo/MILo, 547 stars).

### Cited Findings
- **Confirmed (gsplat):**
  - 5,920 stars; Apache-2.0; last commit 2026-09-19.
  - `examples/` includes `simple_trainer_2dgs.py`, `simple_viewer_2dgs.py`, `gsplat_viewer_2dgs.py` and `simple_viewer_3dgut.py`. — [GitHub contents](https://github.com/nerfstudio-project/gsplat/tree/main/examples)
  - README: "[April 2025] NVIDIA 3DGUT is now integrated in gsplat".
  - March 2026 3DGUT extensions add external distortion, per-ray inputs and ray-normal outputs.
  - "v1.6.0: Changes on main since the v1.5.3 tag (not yet on PyPI)": SH split diffuse/view-dependent operators (Aug 2026), sparse 3DGS rasterization, multi-GPU, PPISP, and PyTorch 2.7+ required.
  - No intrinsic, relighting or PBR feature appears in the README. — [README](https://github.com/nerfstudio-project/gsplat)
  - PyPI latest is 1.5.3, uploaded 2025-07-04. — [PyPI](https://pypi.org/project/gsplat/)
- **Differs (DN-Splatter):** `maturationsupplement/dn-splatter` returns 404 Not Found. The real repo `maturk/dn-splatter` has 858 stars, Apache-2.0, and a last commit on 2025-07-05 ("Add Cropbox Support to DN-Splatter Mesh Extraction").
  - It is "compatible with a nerfstudio conda environment" and trained with `ns-train dn-splatter ...`. The AGS-Mesh add-on was released 2024-11-29. — [GitHub](https://github.com/maturk/dn-splatter)
- **Confirmed (MILo):**
  - `Anttwo/MILo`, "[SIGGRAPH Asia 2025 - TOG] Official implementation of MILo"; 547 stars; last commit 2026-04-03 (mesh_eval merge).
  - The README checklist ticks "Clean code". Parts are under the Gaussian-Splatting (Inria non-commercial) licence; it uses nvdiffrast. — [GitHub](https://github.com/Anttwo/MILo)

### Inferences
- The "split diffuse and view-dependent SH operators" on gsplat main are not intrinsic decomposition, but they could help separate a view-dependent residual.

### Gaps
- I did not inspect gsplat source for undocumented relighting code.

## 12. CS 184 "Splat Painter" and InstantSticker

### Takeaway
The CS 184 repo is a **project website only** (0 stars, no licence). The code lives in a Viser fork (`palleet/viser-painter`, Apache-2.0, 1 star, last push 2025-05-03). It does brush-select plus HSV recolour and image projection; it does not preserve lighting.

InstantSticker (arXiv 2504.06620, AAAI 2025) is a **mesh/NeuS-style decal method, not splats**. I found no code: the arXiv page has no link, and a GitHub search finds only an unrelated Telegram-sticker repo.

### Cited Findings
- **Confirmed:** `lionelvlv/cs184splatpainter`, "Web-based Gaussian splat painting tool (CS 184 final project)". 0 stars; no licence; files are only `index.html`, `finalreport.html`, `gallery.html`, `milestone.html`, `images/` and `README.md`. Last commit 2026-11-05 (README rewrite). — [GitHub](https://github.com/lionelvlv/cs184splatpainter)
- **Confirmed:** "Built as a 4-person team final project for CS 184... Spring 2025, by extending Viser". "Code (our Viser fork): https://github.com/palleet/viser-painter".
  - Features: brush selection by distance of projected Gaussian centres to the stroke polyline; image mapping onto selected splats; HSV/random recolouring; rectangle select. — [README](https://github.com/lionelvlv/cs184splatpainter)
- **Confirmed:** `palleet/viser-painter` is a fork with 1 star, Apache-2.0, last push 2025-05-03. — [GitHub](https://github.com/palleet/viser-painter)
- **Confirmed:** InstantSticker: "Realistic Decal Blending via Disentangled Object Reconstruction" by Zhang, Huang, Dou, Shi, Shi, Chen, Ni and Zhang; AAAI 2025; submitted 2025-04-09.
  - It uses Image-Based Lighting, a learnable shadow factor, ARAP pre-unfolding with local UVs and a neural texture, and a Disney BRDF.
  - "Code/project link: None" on the arXiv page. — [arXiv](https://arxiv.org/abs/2504.06620)
- `gh search repos instantsticker` returns only `oranium/InstantSticker` ("Create a Telegram sticker without any hassle", 2022), which is unrelated. — [GitHub search](https://github.com/search?q=instantsticker&type=repositories)

### Inferences
- The CS 184 project shows that the brush-select and recolour baseline is feasible in a semester. Its Python-backend (Viser) architecture differs from a pure three.js/Spark client.

### Gaps
- I did not search the authors' institutional pages for InstantSticker code; I also did not run an extended web search.
