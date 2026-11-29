# Mesh texture painting, decals, AI texturing and browser decal implementations (for a "3D Deep Brush")

Scope note: this survey ran about 25 web searches and fetches on 2026-11-19. Items marked **Confirmed** were seen in a search result or a fetched page, with the source linked. Items marked **Inferred** are my reasoning. Items marked **Unverified (background)** come from prior knowledge and were not re-checked this session. The writer should either treat them as leads or drop them.

---

## 1. Classical decal mapping, and how Flat / Tilt / Warp map onto it

### Takeaway
The three Deep Brush modes correspond to three classical families:
- **Flat** = screen or camera projection (a stencil or projector).
- **Tilt** = a planar decal projected along the surface normal at the hit point, oriented in the tangent plane (three.js DecalGeometry, Babylon `renderTexture(position, normal, size)`, Unreal/Unity box decals).
- **Warp** = a geodesic local parameterisation: the discrete exponential map (Schmidt et al. 2006) or the log map from the Vector Heat Method (Sharp et al. 2019).

Only Warp keeps a stamp's size and shape undistorted as it wraps over folds.

### Cited Findings
- **Discrete exponential map decals.** "Interactive Decal Compositing with Discrete Exponential Maps", Ryan Schmidt, Cindy Grimm and Brian Wyvill, ACM TOG 25(3):605–613, SIGGRAPH 2006. **Confirmed.**
  - It places images on a surface as local parameterisations ("decals").
  - The parameterisation is an O(N log N) discrete approximation of the exponential map. It needs "only a single additional step in Dijkstra's graph-distance algorithm".
  - Decals are blended in real time in a way modelled on 2D image compositing.
  - Decals can contain holes and can be combined with a conformal parameterisation to reduce distortion.
  - Sources: [dblp](https://dblp.org/rec/journals/tog/SchmidtGW06), [PDF on Grimm's site](https://cindygr.github.io/files/sig2006tm.pdf), [U Calgary PRISM](https://prism.ucalgary.ca/handle/1880/46212).
- **Earlier work.** The paper's related work cites Pedersen 1996 as earlier surface copy-and-paste, which was restricted to deformed rectangles. **Confirmed (snippet)** — [academia.edu copy](https://www.academia.edu/254061/Interactive_Decal_Compositing_With_Discrete_Exponential_Maps).
- **"Interactive Geometry Decals".** A TUM paper at VMV 2009 exists in this line of work. **Confirmed (title and PDF exists)** — [TUM PDF](https://www.cs.cit.tum.de/fileadmin/w00cfj/cg/Research/Publications/2009/Interactive_Geometry_Decals/vmv09electronic.pdf). Details were not read.
- **The Vector Heat Method** (Nicholas Sharp, Yousuf Soliman, Keenan Crane), ACM TOG 38(3), SIGGRAPH 2019. **Confirmed.**
  - It computes parallel transport by a short-time heat flow with the connection Laplacian.
  - It claims the first method for computing a logarithmic map over the whole surface, not just a local patch. The steps are: transport a direction field, solve a Poisson equation, then evaluate.
  - It needs only a connection Laplacian, so it applies to point clouds and polygon meshes.
  - Sources: [arXiv 1805.09170](https://arxiv.org/pdf/1805.09170), [Crane project page](https://www.cs.cmu.edu/%7Ekmcrane/Projects/VectorHeatMethod/index.html), [geometry-central docs](https://geometry-central.net/surface/algorithms/vector_heat_method/).
- **three.js DecalGeometry.** It works by clipping a box (cube) projector against the target mesh's triangles and generating new geometry with projected UVs. **Confirmed** — [three.js forum thread](https://discourse.threejs.org/t/three-mesh-bvh-a-plugin-for-fast-geometry-raycasting-and-spatial-queries/26394?page=3), [Debian copy of DecalGeometry.js](https://sources.debian.org/src/three.js/111%2Bdfsg1-3/examples/jsm/geometries/DecalGeometry.js).
  - Known limitation: because the projection is planar, it stretches where depth changes steeply relative to the projection direction (edges, right angles). Three.js issue #21187 produced no fix in DecalGeometry. **Confirmed** — [forum: stretching over right-angle edge](https://discourse.threejs.org/t/decalgeometry-stretching-over-right-angle-edge/44803), [forum: alternative](https://discourse.threejs.org/t/threejs-decalgeometry-alternative/39205.md), [distorted decal texture](https://discourse.threejs.org/t/distorted-decal-texture/18442).
- **Substance 3D Painter fill projections.** **Confirmed** — [Adobe tri-planar doc](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/painting/fill-projections/tri-planar-projection), [warp projection doc](https://helpx.adobe.com/substance-3d-painter/painting/fill-projections/warp-projection.html), [Tri-Planar Advanced generator](https://experienceleague.adobe.com/en/docs/substance-3d-painter/using/effects/generators/tri-planar-advanced).
  - Painter has Planar, Tri-planar and **Warp** fill projections. Tri-planar "combines multiple planar projections together and blend[s] them to cover the whole 3D mesh".
  - The surface manipulator that snaps a projection onto the model is "only available with the Planar and Warp projection types". There is a "Project cropped to shape" option.
  - The Tri-Planar Advanced generator blends axes using world-space normals.
- **Babylon.js decals.** **Confirmed** — [Babylon decal docs](https://documentation-a5um7gq0g-babylonjs.vercel.app/features/featuresDeepDive/mesh/decals).
  - Babylon has both mesh decals (a DecalBuilder that creates new geometry) and **decal maps** (UV-space painting, covered in section 5).
  - The decal-map API takes `position, normal, size, angle`, which is exactly a tangent-plane ("Tilt") decal.

### Inferences
- **Flat ↔ camera/screen projection** (Substance planar projection from the view, Blender "View" texture-paint mapping, Mari's projection paint, `three-projected-material` with the viewing camera as projector). **Inferred.**
  - The stamp is undistorted *on screen* but stretches on surfaces seen at grazing angles.
  - It also bleeds through to back faces unless there is a depth or occlusion test.
- **Tilt ↔ normal-aligned box/planar decal** (DecalGeometry, Unreal/Unity decal projectors, Babylon `renderTexture(pos, normal, …)`). **Inferred.**
  - The stamp lies in the tangent plane at the click point, so it looks foreshortened like the Deep Brush ellipse cursor.
  - It distorts once the surface curves away from that plane within the stamp's footprint, and it stretches at creases. This matches the three.js stretching reports.
- **Warp ↔ geodesic polar coordinates / exponential (log) map** centred at the click point (DEM 2006, VHM log map, or a local LSCM/ARAP patch parameterisation). **Inferred.**
  - Stamp pixel (u,v) maps to the surface point at geodesic distance |(u,v)| in direction atan2(v,u) relative to a transported reference frame.
  - This wraps text around folds while keeping arc lengths.
  - Stroke-following text (text along a curve) needs parallel transport of the frame along the stroke. VHM provides this.
- For a single-image app like Adobe's, Warp can be computed on the depth-map surface as a 2.5D mesh. For 3D splats, it must be computed on the splat point set or an extracted mesh (section 2). **Inferred.**
- **Triplanar mapping** has no orientation control, so it suits tiling noise and patterns but not placed stamps or text. **Inferred**, consistent with Adobe's description.

### Gaps
- **Decal-maps.** I did not verify Rocha et al., "Decal-maps: Real-time layering of decals on surfaces for multivariate visualization" (IEEE TVCG 2017; Unverified (background)). It builds on DEM. The brief attributes "Decal Maps" to Schmidt et al., which may be a mix-up with that paper.
- I did not fetch Unreal deferred/DBuffer decal or Unity URP Decal Projector docs. Unverified (background): both project a box volume along its local axis in screen space (G-buffer/DBuffer) and stretch on surfaces parallel to the projection axis.
- **LSCM** (Lévy et al., SIGGRAPH 2002) and **ARAP parameterisation** (Liu et al., SGP 2008) were not re-checked. They are Unverified (background) options for a local Warp patch. They are less "brush-like" than a log map because they need a patch boundary and a solve.
- I could not confirm whether the VHM paper itself demonstrates decal placement.
- I found no named papers titled "Stickers on meshes" or "Surface-aware decals on point sets". Those titles may not exist as such.

---

## 2. Decals on point clouds or splats without a mesh

### Takeaway
The geometry-central / potpourri3d `PointCloudHeatSolver` computes geodesic distance, parallel transport and the **log map directly on a point cloud**. It is the most direct off-the-shelf route to Warp-mode stamps on splat centres. It is offline Python/C++ (precompute per click or per region), not browser-native.

### Cited Findings
- **geometry-central point cloud solver.** It implements heat-method distance, Vector Heat transport and the log map on point clouds. **Confirmed** — [geometry-central point cloud heat solver](https://geometry-central.net/pointcloud/algorithms/heat_solver/), [potpourri3d GitHub](https://github.com/nmwsharp/potpourri3d).
  - The C++ entry point is `PointCloudHeatSolver::computeLogMap(const Point& sourcePoint)`.
- **potpourri3d** (Python bindings, maintained by Nicholas Sharp):
  - `pp3d.PointCloudHeatSolver(P)` takes P as an Nx3 array.
  - `compute_distance(p_ind)`.
  - `transport_tangent_vector(p_ind, vector)`.
  - `compute_log_map(p_ind)`.
  - `get_tangent_frames()` maps 2D tangent results back to 3D.
  - Newer versions add signed distance and local triangulation for point clouds. Older versions (0.0.2) had fewer features.
  - **Confirmed** — [PyPI](https://pypi.org/project/potpourri3d/0.0.5), [GitHub](https://github.com/nmwsharp/potpourri3d).
- **VHM on point clouds.** The VHM paper explicitly lists point clouds as supported via a connection Laplacian and shows examples on scanned data. **Confirmed** — [arXiv 1805.09170](https://arxiv.org/pdf/1805.09170).
- **3DGS editing related to painting:**
  - **Intrinsic decomposition and editing of 3D Gaussian splats** (Lanvin, Hu, Lucas, Bousseau, Drettakis; Inria/Cambridge). It appeared in Proc. ACM CGIT 9(1), **I3D 2026**, arXiv 2606.31637, with code at [graphdeco-inria/intr_decomp_3dgs](https://github.com/graphdeco-inria/intr_decomp_3dgs). **Confirmed (bibliographic)** — [arXiv](https://arxiv.org/abs/2606.31637), [project page](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/).
    - A search snippet says it separates albedo and shading so painting goes into the albedo layer while shading is kept. It contrasts with **SplatShop** (VR splat painting), whose strokes "erase shading and texture", and **ReCoGS** (arXiv 2511.18441, real-time recolouring), which keeps them. **Confirmed only from a search snippet.** The ACM page returned HTTP 403 on fetch.
  - **SplatMesh** (arXiv 2312.15856, revised Apr 2025). The user paints on a frame, the paint is back-projected to mesh vertices, and the Gaussians are fine-tuned. This is offline. **Confirmed (snippet)** — [arXiv](https://arxiv.org/html/2312.15856).

### Inferences
- **Practical splat Warp pipeline** (**Inferred**):
  1. Raycast the splat or proxy mesh to get the hit point.
  2. Gather nearby splat centres within about 1.5× the stamp radius.
  3. Compute a local log map on that subset. Use potpourri3d offline, or a JS port of the DEM (Dijkstra plus frame propagation, which is cheap and can run in-browser on a few thousand points).
  4. Look up the stamp texture at each splat's (u,v) and modulate the splat colour.
- **DEM is the most browser-friendly geodesic option.** It is a single Dijkstra pass over a kNN graph, O(N log N). Heat or VHM methods need a sparse linear solve (Cholesky). That is feasible in WASM but heavier. **Inferred.**
- **Normals.** Splat normals can be taken from each Gaussian's shortest axis, or from PCA / local MLS plane fits on the centres. These give the tangent frame needed for Tilt and as the DEM's per-point frame. **Inferred.**
- **Floaters and sparse floors.** Gaussians off the surface (floaters, reflection layers) will corrupt kNN geodesics. This matters for the indoor scene, where the floor is sparse and a reflection layer sits about 0.5 m below. Filter by opacity first, or use the extracted mesh. **Inferred.**

### Gaps
- I did not verify `robust-laplacian` (Sharp & Crane, "A Laplacian for Nonmanifold Triangle Meshes", SGP 2020; Unverified (background)). It provides a point cloud Laplacian via a tufted intrinsic triangulation (`pip install robust-laplacian`).
- I did not research MLS surface fitting sources.
- I found no published method that implements per-splat geodesic decals in a browser.

---

## 3. AI texturing with local / region / reference edits

### Takeaway
Few AI texturing systems natively take a **brush mask**. Those that do:
- **InTeX**: erase a region, then depth-aware inpainting.
- **TEXTure** (Unverified (background)): trimap refine/keep.
- **3D Paintbrush and 3D PixBrush**: they *predict* a localisation mask rather than take a user brush.

Reference-image texturing is common: TextureDreamer, FabricDiffusion, MV-Adapter, Hunyuan3D-2.x Paint, TRELLIS.2 shape-conditioned texturing, 3DSwapping. These systems are all offline (seconds to minutes on a GPU), and most output de-lit albedo or PBR, which *discards* captured lighting rather than preserving it. None run in a browser.

### Cited Findings
**Local / region editing**
- **InTeX** (Tang et al., arXiv 2403.11878, Mar 2024; PKU/Baidu/ZJU/Skywork/NTU S-Lab). **Confirmed** — [arXiv](https://arxiv.org/abs/2403.11878v1), [project](https://me.kiui.moe/intex), [Papers with Code](https://www.paperswithcode.com/paper/intex-interactive-text-to-texture-synthesis).
  - It is an interactive text-to-texture tool with "region-specific repainting". The user picks viewpoints and erases areas to repaint.
  - A unified depth-aware inpainting model is used.
  - About 30 s per instance (summary source).
  - Papers with Code listed no code at search time.
- **3D Paintbrush** (Decatur, Lang, Aberman, Hanocka; CVPR 2024, arXiv 2311.09571). **Confirmed** — [CVF](https://openaccess.thecvf.com/content/CVPR2024/html/Decatur_3D_Paintbrush_Local_Stylization_of_3D_Shapes_with_Cascaded_Score_CVPR_2024_paper.html), [project](https://threedle.github.io/3d-paintbrush), [Snap Research](https://research.snap.com/publications/3d-paintbrush-local-stylization-of-3d-shapes-with-cascaded-score-distillation.html).
  - Input is a mesh plus a text prompt. Output is a texture map plus a localisation region confining it.
  - It uses Cascaded Score Distillation.
  - Code: [github.com/threedle/3d-paintbrush](https://github.com/threedle/3d-paintbrush), MIT, based on Latent-NeRF/Latent-Paint.
  - It is an optimisation per prompt, so offline.
- **3D PixBrush** (arXiv 2507.03731, Jul 2025). **Confirmed** — [arXiv](https://arxiv.org/abs/2507.03731).
  - It does image-guided *local* texture synthesis. Given a reference image, it predicts a localisation mask on the mesh from scratch, with no user scribbles, and masks the texture to that region.
  - It uses a modified SDS ("localization-modulated image guidance").
- **3DSwapping** (arXiv 2503.18853, Mar 2025) swaps a 3D object's texture from a single reference image, with progressive generation and view-consistency guidance. **Confirmed (snippet)** — [arXiv](https://arxiv.org/html/2503.18853v1).
- **Mask-guided 3D repainting** (arXiv 2510.02994, "Towards scalable and consistent 3D editing") localises the edit region in 3D and repaints with a mask. **Confirmed (snippet)** — [arXiv](https://arxiv.org/pdf/2510.02994).
- **UMAS3D** (arXiv 2610.15533) does mask-free 3D editing with region-adaptive source preservation. **Confirmed (title only)** — [arXiv](https://arxiv.org/pdf/2610.15533).

**Reference-image / general texturing**
- **TextureDreamer** (Yeh et al., CVPR 2024; UCSD/Meta). **Confirmed** — [CVF PDF](https://openaccess.thecvf.com/content/CVPR2024/papers/Yeh_TextureDreamer_Image_Guided_Texture_Synthesis_Through_Geometry_Aware_Diffusion_CVPR_2024_paper.pdf).
  - It transfers relightable textures from 3–5 input images to target shapes of arbitrary category.
  - It uses a personalised diffusion model plus geometry-aware score distillation (PGSD).
- **Paint3D** (arXiv 2312.13913; CVPR 2024, Unverified (background)). **Confirmed** — [arXiv](https://arxiv.org/html/2312.13913v2).
  - It makes "lighting-less" 2K UV textures from text or image (via IP-Adapter). A second stage removes baked illumination.
- **SyncMVD.** Multi-view denoising with UV-space synchronisation. Later work reports Janus problems and desaturated or over-smoothed results. **Confirmed** — [MVPaint arXiv 2411.02336](https://arxiv.org/html/2411.02336v1), [mirror](https://gitee.com/jinyi-wang/SyncMVD).
- **RomanTex** (Tencent Hunyuan, ICCV 2025, arXiv 2503.19011). It is multi-view texture generation with a 3D-aware rotary positional embedding, aimed at reducing colour bleeding. **Confirmed** — [CVF](https://openaccess.thecvf.com/content/ICCV2025/html/Feng_RomanTex_Decoupling_3D-aware_Rotary_Positional_Embedded_Multi-Attention_Network_for_Texture_ICCV_2025_paper.html).
- **MV-Adapter** (Huang et al., ICCV 2025, arXiv 2412.03632). **Confirmed** — [CVF](https://openaccess.thecvf.com/content/ICCV2025/html/Huang_MV-Adapter_Multi-View_Consistent_Image_Generation_Made_Easy_ICCV_2025_paper.html), [HF](https://huggingface.co/huanngzh/mv-adapter), [project](https://huanngzh.github.io/MV-Adapter-Page).
  - It does multi-view generation on SDXL at 768 px.
  - The repo includes text-to-texture and image-to-texture pipelines.
  - HF licence: Apache-2.0. Repo: [github.com/huanngzh/MV-Adapter](https://github.com/huanngzh/MV-Adapter).
- **Hunyuan3D-2.1** (Tencent, June 2025, arXiv 2506.15442). **Confirmed** — [arXiv](https://arxiv.org/html/2506.15442v1), [LICENSE](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1/blob/main/LICENSE), [version comparison (secondary)](https://triposr.org/blog/hunyuan3d-versions).
  - It has a 2B PBR paint model (albedo, metallic, roughness) and a 3.3B shape model, with weights and training code.
  - Licence: Tencent Hunyuan 3D 2.1 Community License (13 Jun 2025). It excludes the EU, UK and South Korea, requires a separate licence above 1M MAU, and forbids using outputs to improve other models.
  - Hunyuan3D-Omni and Hunyuan3D-Part were released Sep 2025 under the same community licence, per a secondary source.
- **TRELLIS.2** (Microsoft, 4B). The HF card lists "shape-conditioned texture generation": an input mesh plus a reference image. A secondary source says the texturing pipeline for existing shapes was added on 23 Dec 2025. **Confirmed** — [HF](https://huggingface.co/microsoft/TRELLIS.2-4B), [GitHub](https://github.com/microsoft/trellis.2), [issue #22](https://github.com/microsoft/TRELLIS.2/issues/22), [CurateClick (secondary)](https://curateclick.com/blog/2025-trellis-2-4b).
  - Code and weights are MIT.
  - Issue #22 notes that the nvdiffrast/nvdiffrec dependencies are under the NVIDIA non-commercial licence. A maintainer said they are used for visualisation only, and that DINOv3 is mandatory.
- **FlexPainter** (arXiv 2506.02620), **FlexiTex** (2409.12431) and **RoCoTex** (2409.19989) are other 2024–25 texturing papers with visual (image) guidance. **Confirmed (exist)** — [FlexPainter](https://arxiv.org/html/2506.02620v1), [FlexiTex](https://arxiv.org/html/2409.12431v2).
- **Make-A-Texture** (arXiv 2412.07766) does shape-aware texture generation "in 3 seconds". **Confirmed (title)** — [arXiv](https://arxiv.org/pdf/2412.07766).

### Inferences
- **Brush-mask support.** **Inferred.**
  - Natively, InTeX supports erase-then-repaint. Unverified (background): TEXTure (Richardson et al., SIGGRAPH 2023) does too, with a "keep/refine/generate" trimap and scribble-based editing.
  - Any multi-view-diffusion texturer (MV-Adapter, Hunyuan3D Paint, SyncMVD) *can* be adapted to masked edits by inpainting only masked UV texels or views. This is not a built-in feature.
- **Lighting preservation.** The modern pipelines (Paint3D, Hunyuan3D-2.1 PBR, TRELLIS.2, MaterialAnything) deliberately produce *de-lit* albedo/PBR. **Inferred.**
  - For a captured splat whose appearance *is* the baked lighting, these tools replace rather than preserve the shading.
  - To keep the original shading, use the AI only for the stamp/decal content (2D image generation), then composite it with the intrinsic-preserving blend in section 6. Alternatively, run a splat intrinsic decomposition (Lanvin et al. 2026) and edit only the albedo.
- **Speed.** All of these are GPU offline: seconds (Make-A-Texture, about 30 s for InTeX) to minutes or hours (SDS methods such as 3D Paintbrush, TextureDreamer and PixBrush). None is browser-live. For a live brush, AI can only generate stamp images asynchronously on a server. **Inferred.**

### Gaps (not verified this session; Unverified (background) leads)
- TEXTure (SIGGRAPH 2023; github TEXTurePaper/TEXTurePaper).
- Text2Tex (ICCV 2023; daveredrum/Text2Tex).
- Meta 3D TextureGen (Jul 2024; no public weights, as I recall).
- Paint-it (CVPR 2024; SDS-optimised PBR via a neural re-parameterised texture).
- DreamMat (SIGGRAPH 2024; light-aware PBR).
- Make-It-Real (NeurIPS 2024; GPT-4V material assignment).
- Material Palette (CVPR 2024; materials extracted from one image).
- FlashTex (ECCV 2024; LightControlNet, relightable).
- TEXGen (SIGGRAPH Asia 2024; feed-forward UV-space diffusion).
- StyleTex (2024; reference-style texture).
- MaterialAnything (CVPR 2025).
- Step1X-3D (StepFun, May 2025; Apache-2.0, texture stage reportedly MV-Adapter-based).
- Hunyuan3D-2.5 / 3.0 texturing: whether it is open or a hosted-only release could not be confirmed.
- TexPainter, Text2Paint and "DecoratingSplat" returned no results. I cannot confirm they exist under those names.

---

## 4. Garment print placement

### Takeaway
Commercial garment tools place prints in **2D pattern (UV) space**: CLO3D graphics sit on flat pattern pieces, and a "spread over seams" option continues a graphic across sewn pieces. Folds and stretch are then handled for free by the cloth simulation, because the print is in the material's rest-state UV.

Research such as FabricDiffusion (SIGGRAPH Asia 2024) inverts this. It extracts a *distortion-free, normalised* print or tileable texture from a photo of a worn garment, then maps it into the garment's UV. This is the opposite problem from painting on a captured, already-folded surface.

### Cited Findings
- **CLO3D graphics.** **Confirmed (community posts; final behaviour not verified in current docs)** — [CLO: graphic over dart or seam](https://support.clo3d.com/hc/en-us/community/posts/360051773093-How-can-I-register-my-graphic-over-dart-or-seam), [continuous graphic over multiple patterns](https://support.clo3d.com/hc/ja/community/posts/360038923973-How-to-make-a-continuous-graphic-over-multiple-patterns), [graphic transformation over seams](https://support.clo3d.com/hc/en-us/community/posts/18474170706585-Graphic-Transformation-over-seams-Yellow-Bounding-Boxes-can-I-isolate-and-move-a-single-errant-box).
  - Early versions required placing a graphic on each pattern piece separately. CLO 6.0 was announced to add graphics placed over seams.
  - Later users describe a "spread over seams" option tied to a central pattern piece. They ask for finer control (choosing receiving pieces, subtracting seam allowance so the print aligns on sewing lines).
  - All-over prints are often done as a repeat tile on the fabric with pattern pieces positioned on it.
- **Real-world printing.** Physical over-seam printing is unreliable: seams interrupt artwork, and all-over prints are printed panels sewn together, so alignment shifts. **Confirmed** — [Realthread](https://www.realthread.com/blog/can-you-print-over-the-seams), [Printful AOP](https://www.printful.com/ca/blog/how-to-make-custom-all-over-print-shirts).
- **FabricDiffusion** (Cheng Zhang, Yuanhao Wang, …, Jinlong Yang, Thabo Beeler, Fernando De la Torre; SIGGRAPH Asia 2024, arXiv 2410.01801). **Confirmed** — [project](https://humansensinglab.github.io/fabric-diffusion), [arXiv](https://arxiv.org/pdf/2410.01801), [repo listing](https://awesome.ecosyste.ms/projects/github.com%2Fhumansensinglab%2Ffabric-diffusion).
  - It transfers fabric textures **and prints/logos** from a single in-the-wild clothing image to 3D garments. It does this by extracting distortion-free, tileable texture maps (plus roughness, normal and metallic maps).
  - It is trained only on synthetic renders and generalises zero-shot.
  - It has a print-normalisation step that outputs RGBA print images. Prints are mapped to a location on the normalised texture map.
  - Code: [github.com/humansensinglab/fabric-diffusion](https://github.com/humansensinglab/fabric-diffusion), inference released 2 Jan 2025. Licence X11 (MIT-equivalent). Checkpoints on HF.
- **Garment3DGen** (arXiv 2403.18816, revised Apr 2025) does garment stylisation and texture from a base mesh plus one image. **Confirmed** — [arXiv](https://arxiv.org/html/2403.18816).
- **GarmentDreamer** (arXiv 2405.12420) does 3DGS-guided garment synthesis with geometry and texture details. **Confirmed (title)** — [arXiv](https://arxiv.org/pdf/2405.12420).
- **Single-view garment reconstruction via pattern-coordinate diffusion** (arXiv 2504.08353, 2025). Drawing figures or patterns on the recovered **2D panels** edits the 3D garment texture. **Confirmed** — [arXiv](https://arxiv.org/html/2504.08353v2).
- **Newer garment-texture papers** (titles seen, abstracts not read): GarmentPainter (arXiv 2603.08228, character-guided diffusion), OmniFabric (arXiv 2609.30234, coherent UV-space texture synthesis) and Garment Particles (arXiv 2605.26391, 2D–3D symmetric representation for generation and editing). **Confirmed (titles only)** — [GarmentPainter](https://arxiv.org/pdf/2603.08228), [OmniFabric](https://arxiv.org/pdf/2609.30234), [Garment Particles](https://arxiv.org/pdf/2605.26391).

### Inferences
- **No rest-state UV on captured cloth.** For a *captured* crumpled cloth (splat or mesh), there is no rest-state sewing-pattern UV. The closest stand-in for "print follows the fabric" is a geodesic (Warp) parameterisation, which is isometric to first order. Real fabric is nearly inextensible, so geodesic distances on the folded surface roughly equal distances on the flat cloth. This makes Warp mode physically plausible for prints on fabric. **Inferred.**
- **Folds and occlusion.** Geodesic maps cannot see through occluding fold layers. Hidden fold interiors get the print in the true fabric, but the paint stays invisible in a single view, which is correct behaviour. Pinched or self-touching folds can short-circuit Euclidean kNN graphs, so prefer a mesh or a normal-consistency check. **Inferred.**

### Gaps
- No Browzwear or Marvelous Designer artwork-tool documentation came up.
- DiffAvatar (CVPR 2024) and DressCode (SIGGRAPH 2024) were not checked.
- No 2025–2026 paper on logo or decal placement *on captured folded fabric* was found.

---

## 5. Browser implementations

### Takeaway
For meshes in the browser, the mature options are:
- three.js `DecalGeometry`: Tilt, extra geometry, stretches at edges.
- Projective materials (`three-projected-material`): Flat/Tilt, shader-based.
- UV-space painting into a render target: Babylon `MeshUVSpaceRenderer` decal maps (several per frame), and three.js projects such as MonkeyPaint.

For splats, Spark's `SplatEdit` gives live SDF-region colour edits (MULTIPLY / SET_RGB / ADD_RGBA, plus displacement), and SuperSplat 3.0 (WebGPU) gives a 3D sphere-brush selection plus colour/tint adjustments. Neither offers textured stamps, text or geodesic wrapping, so that is the gap a 3D Deep Brush would fill.

### Cited Findings
- **Babylon.js decal maps via `MeshUVSpaceRenderer`.** **Confirmed** — [Babylon decal docs](https://documentation-a5um7gq0g-babylonjs.vercel.app/features/featuresDeepDive/mesh/decals), [d.ts](https://app.unpkg.com/@babylonjs/core@9.18.0/files/Meshes/meshUVSpaceRenderer.pure.d.ts), [UV seam thread](https://forum.babylonjs.com/t/drawing-a-decal-shows-a-uv-seam/45845).
  - `renderTexture(texture, position, normal, size, angle?)` paints into the mesh's UV texture. It is "much faster than creating a new mesh decal, and you can do it several times per frame".
  - Use `mesh.decalMap = …` and enable it on a Standard or PBR material.
  - Options: `optimizeUVAllocation` (set to false if you rotate or offset), and `uvEdgeBlending` (a post-process that fixes seams).
  - Known issues: UV-seam artefacts, no support for instances, and cloned textures do not copy content.
- **`three-projected-material`** (marcofugaro; a fork exists as `@lume/three-projected-material`). It is a three.js material that projects a camera's view of a texture onto a model, with `textureScale` and `textureOffset` options. Forum users recommend it as a DecalGeometry alternative. **Confirmed** — [ecosyste.ms listing](https://awesome.ecosyste.ms/projects/github.com%2Fmarcofugaro%2Fthree-projected-material), [@lume README](https://cdn.jsdelivr.net/npm/@lume/three-projected-material@0.4.0/README.md).
- **three.js forum: project a brush stroke and bake it into the texture.** The goal is to "calculate it once and then store the result in the texture". The thread references `three-projected-material`. **Confirmed** — [discourse](https://discourse.threejs.org/t/projecting-texture-onto-mesh-and-applying-result-to-mesh-texture-for-mesh-painting/75779).
- **Open-source three.js texture painters.** **Confirmed** — [forum: paint color and images](https://discourse.threejs.org/t/paint-color-and-images-on-3d-model/13891), [chameleon.js](https://github.com/tomtung/chameleon.js/blob/gh-pages/README.md), [TexturePaint](https://www.github.com/ceramicSoda/TexturePaint), [VARTISTE](https://discourse.threejs.org/t/vartiste-webxr-drawing-texturing-and-more/26938), [Mixos thread](https://discourse.threejs.org/t/browser-based-3d-texture-painter-pbr-material-editor-built-with-three-js/92552), [Mesh Painting Demo](https://kristian-dixon.github.io//2024/11/28/Mesh-Painting-Demo.html).
  - **MonkeyPaint** (manthrax/monkeypaint): UV-space render-target painting with GLB export.
  - **chameleon.js** (tomtung; last push 2014): generates UVs on the fly.
  - **ceramicSoda/TexturePaint**: in development.
  - **VARTISTE**: WebXR painting, on GitLab.
  - **Mixos**: a closed browser painter that uses WebGPU for compositing.
- **three-mesh-bvh** has no official painting demo in its examples (only an edge-projection demo was found). A third-party Cientos `<Decal>` component claims BVH acceleration. **Confirmed** — [edge projection demo](https://gkjohnson.github.io/three-mesh-bvh/example/bundle/edgeProjection.html), [Cientos decal](https://deploy-preview-1422--cientos-tresjs.netlify.app/api/abstractions/decal).
- **Spark (sparkjs, three.js splat renderer) `SplatEdit`.** **Confirmed** — [Spark splat-editing docs](https://sparkjs.dev/docs/splat-editing/), [Spark GitHub](https://github.com/sparkjsdev/spark), [Spark 2.0 blog](https://worldlabs.ai/blog/spark-2.0).
  - Set it via `SplatMesh.edits[]` or as a child of a SplatMesh. Otherwise it applies globally to meshes with `editable = true`.
  - Shapes are `SplatEditSdf` objects of type ALL, PLANE, SPHERE, BOX, ELLIPSOID, CYLINDER, CAPSULE or INFINITE_CONE. Each has `color`, `opacity`, `displace`, `radius` and `invert`.
  - `rgbaBlendMode`:
    - **MULTIPLY** (the default): component-wise; opacity 0 deletes.
    - **SET_RGB**: replaces RGB.
    - **ADD_RGBA**: can oversaturate.
  - Shapes blend through an order-independent exponential softmax, controlled by `sdfSmooth` and `softEdge` (world-space falloff).
  - Suggested uses: lighting (spheres as point lights, cones as spotlights) and deletion.
  - The docs do not say whether this runs per frame in a shader, and give no limit on the shape count.
- **SuperSplat 3.0** (PlayCanvas; rebuilt on WebGPU, around Sep 2026). **Confirmed** — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/), [Digital Production 2026-09-18](https://digitalproduction.com/2026/09/18/supersplat-3-moves-editing-to-webgpu/), [Color and Appearance manual](https://developer.playcanvas.com/user-manual/supersplat/editor/color-and-appearance/), [issue #299](https://github.com/playcanvas/supersplat/issues/299).
  - The Sphere Brush (Shift+B) "paint[s] a selection directly onto surfaces in 3D", with a world-space radius at the picked depth.
  - Colour adjustments apply to the selection, with a live preview and Apply to bake: tint, temperature, saturation, brightness, black/white point and transparency.
  - Exact release date is uncertain. Sources say about early–mid Sep 2026, and a GitHub comment from 11 Nov 2026 says selection-only colour landed in v3.0.0.

### Inferences
- **Live mesh brush recipe** (**Inferred**):
  - Raycast with three-mesh-bvh to get the hit point and normal.
  - Render the mesh into its UV atlas with a fragment shader that computes the stamp coordinate per texel:
    - Flat: project with the view matrix.
    - Tilt: project into the tangent plane at the hit.
    - Warp: look up a precomputed per-vertex geodesic (u,v) from DEM/log map.
  - Blend into a paint render target, then dilate across UV seams.
  - This is the Babylon decal-map design generalised to Warp.
- **Live splat brush recipe** (**Inferred**):
  - Spark's SDF edits can already do *solid-colour* region brushes. A stroke could be approximated by many SPHERE/CAPSULE SDFs in MULTIPLY mode.
  - Textured stamps or text need a per-splat (u,v) lookup. That means a custom Spark modifier or shader hook, or writing per-splat colours on the CPU into the packed splat buffer.
  - Spark's lower-level splat-modifier/"dyno" system may allow this. Not verified.
- **Painting on the paired mesh instead.** If a mesh is paired with the splat, paint can live on the mesh's UV paint layer. It is then transferred to splats by sampling the paint texture at each splat's nearest surface point, or rendered as a semi-transparent mesh overlay depth-tested against the splat. **Inferred.**

### Gaps
- The PlayCanvas engine's own decal or texture-painting support, and Sketchfab and Spline painting features, were not researched.
- No open-source WebGPU texture-painting demo was found.
- Spark's shader-level modifier ("dyno") API for per-splat custom colour functions was not verified.
- No browser tool was found that paints textured stamps or text onto Gaussian splats.

---

## 6. Shading-preserving composite in a shader

### Takeaway
Deep Brush effectively does `new = paint_albedo × original_shading`. That needs an albedo estimate. With intrinsic decomposition, compute `S = I_orig / A_orig` and output `A_paint × S` (plus any specular residual). Without it, a luminance-preserving blend (paint colour scaled by the luminance of the original pixel or splat) is a cheap approximation.

Spark's built-in MULTIPLY mode is a multiplicative tint. It keeps shading variation but can only darken, and it ignores the original albedo. SET_RGB destroys shading.

### Cited Findings
- **Spark modes.** MULTIPLY multiplies splat RGBA by the SDF colour, SET_RGB overwrites RGB, and ADD_RGBA adds and can oversaturate. **Confirmed** — [Spark docs](https://sparkjs.dev/docs/splat-editing/).
- **Lanvin et al. (I3D 2026)** decompose splats into albedo and shading so painting keeps shading. The snippet reports that SplatShop strokes "erase shading and texture" while ReCoGS keeps them. **Confirmed (snippet)** — [arXiv 2606.31637](https://arxiv.org/abs/2606.31637), [code](https://github.com/graphdeco-inria/intr_decomp_3dgs).
- **Paint3D** removes illumination from generated textures (stage 2, "devoid of intrinsic illumination effects"), which shows the AI-texturing norm is de-lighting. **Confirmed** — [arXiv](https://arxiv.org/html/2312.13913v2).

### Inferences (formulas are standard compositing practice; **Inferred**)
- **With intrinsics** (per splat or per texel, linear RGB):
  ```
  S   = I / max(A, eps)        # shading ratio, per channel or as a luminance scalar
  out = mix(I, A_paint * S + R, alpha * mask)   # R = specular residual if available
  ```
  Use a scalar `S = lum(I)/lum(A)` to avoid colour casts when A is noisy.
- **Without intrinsics:**
  ```
  out = mix(I, paint * lum(I) / lum_ref, alpha)
  ```
  `lum_ref` is a local mean or median luminance of the surface region, which roughly divides out the albedo brightness. Alternatively use the Photoshop "Color" blend: take hue and saturation from paint and luminance from I, in a perceptual space such as OKLab (paint's a,b and I's L).
- **Edge cases.** A white or bright paint on a dark surface needs the albedo estimate, otherwise it stays dark. Shadows on the stamp come out automatically through S, matching the Deep Brush "MAX" letters darkening in the pole's shadow.
- **Splat specifics.**
  - Apply the blend to the DC (degree-0 SH) colour only, and keep the higher-order SH as a view-dependent residual (an approximation of R).
  - Optionally attenuate by the splat's opacity so semi-transparent floaters do not carry visible paint.

### Gaps
- The full text of Lanvin et al. 2026 (runtime speed, exact edit operator, whether the editor is interactive) could not be read (ACM 403).
- ReCoGS (arXiv 2511.18441) details were not fetched.
