# Splat vs photogrammetry mesh as the geometry base for curvature-following decals and painting (as of 2026-11-19)

Legend: **Confirmed** = stated in the cited primary source. **Inferred** = my reasoning from cited facts (or simple geometry), not stated by a source.

## Q0. Direct answer to the user's concern: "If the mesh is not perfect, decals on curves won't be perfect, so I'd rather use a good Gaussian splat?"

### Takeaway
This is a false choice. A plain 3DGS splat has *worse* geometry than a photogrammetry mesh, not better (DTU Chamfer 1.96 mm vs ~0.5–0.8 mm for geometry-regularised splats; TnT F1 0.09 vs 0.4–0.54). A **geometry-regularised splat** (PGSR, RaDe-GS, MILo, QGS, 2DGS, TopoSurfel, PCAsplat) now matches or beats COLMAP MVS and neural SDFs on the benchmarks. So the right answer is: "use a good *geometry-regularised* splat for display, and take the decal geometry from that same splat (its rendered depth/normals or its extracted mesh), smoothed to the decal's scale". Decal mapping only needs geometry that is smooth and correct at the decal's scale. It does not need millimetre accuracy, and smoothing removes most of the visible error.

### Cited Findings
- Vanilla 3DGS scores DTU mean Chamfer 1.96 mm and TnT mean F1 0.09. 2DGS scores 0.80 mm / 0.32. Neuralangelo (neural SDF, >24 h) scores TnT 0.50. **Confirmed** — [2DGS paper, Tables 1–2](https://arxiv.org/html/2403.17888)
- In the TopoSurfel paper's DTU table (mm): PGSR 0.53, QGS 0.54, MILo 0.68, 2DGS 0.76, GOF 0.74, MeshSplatting 0.79, Neuralangelo 0.62, NeuS 0.77, GeoSVR (uses a monocular depth prior) 0.47, TopoSurfel 0.51. In its TnT F1 table: RaDe-GS 0.40, PGSR 0.50, QGS 0.50, MILo (dense) 0.49, Neuralangelo 0.50, TopoSurfel 0.52 (arXiv 2608.20687v2, 29 Aug 2026). **Confirmed** — [TopoSurfel](https://arxiv.org/html/2608.20687)
- PCAsplat (Oct 2026, Wetzstein/Guibas co-authors) puts **COLMAP dense MVS ("COLMAP-D") at DTU 0.519 and TnT F1 0.515 in its own runs**. In those same runs it puts PGSR at 0.712 / 0.158 and MILo at 0.821 / 0.321, so most splat methods scored far below their published numbers in the authors' re-runs. Its "reported in papers" table gives RaDe-GS 0.485 / 0.52, GW 0.489 / 0.54, PGSR 0.519 / 0.50, Neuralangelo 0.610 / 0.50, and PCAsplat 0.471 / 0.50. The paper's two DTU tables disagree with each other, and it gives no reason. **Confirmed** — [PCAsplat](https://arxiv.org/html/2610.11011)
- Conflicting COLMAP baseline: the Neuralangelo paper reports COLMAP TnT mean F1 **0.21**, against 0.50 for Neuralangelo. **Confirmed** — [Neuralangelo, Table 2](https://arxiv.org/html/2306.03092). This contradicts PCAsplat's COLMAP-D 0.515 ([PCAsplat](https://arxiv.org/html/2610.11011)). The difference probably comes from COLMAP settings, meshing (Poisson vs fused points) and resolution (**Inferred**).
- RaDe-GS's own paper gives DTU 0.68 mm and TnT ≈0.37–0.40. PCAsplat quotes 0.485 / 0.52 for it. The numbers vary with version and evaluation. **Confirmed (both values)** — [RaDe-GS arXiv](https://arxiv.org/html/2406.01467); [PCAsplat](https://arxiv.org/html/2610.11011)
- MILo is SIGGRAPH Asia 2025 (TOG). It outputs both a mesh and the Gaussians, with about 2M mesh vertices by default (250k–14M configurable). Its authors say the DTU runs were there to show that the mesh-in-the-loop regularisation "does not hurt performance". **Confirmed** — [MILo GitHub](https://github.com/Anttwo/MILo)
- No peer-reviewed study benchmarks RealityCapture/RealityScan or Metashape against 2DGS/PGSR on DTU/TnT/ETH3D. The closest is a 2025 arXiv study (Metashape vs 3DGS), and it measures only image metrics and USAF line-pair resolution (3DGS 0.707 lp/mm vs photogrammetry 0.561 lp/mm), not geometry. **Confirmed** — [Chougule 2025](https://arxiv.org/html/2508.07483)
- A 2025 *Sensors* study on transparent objects found 2DGS gave better geometric consistency than 3DGS and photogrammetry. It warns that "visual quality does not ensure geometric accuracy." **Confirmed (from search abstract)** — [Sensors / PMC12300396](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC12300396/)
- An older (2022) ISPRS comparison of 9 photogrammetry tools found Metashape gave the densest clouds, RealityCapture was second, and COLMAP was the noisiest (33% completeness vs RealityCapture's 81% on that rebar task). **Confirmed** — [ISPRS 2022](https://isprs-archives.copernicus.org/articles/XLIII-B2-2022/141/2022/isprs-archives-XLIII-B2-2022-141-2022.pdf)

### Inferences
- On the standard benchmarks, the best geometry-regularised splats (≈0.47–0.55 mm DTU; ≈0.50–0.54 TnT) are now **on par with or slightly better than** well-tuned COLMAP MVS and neural SDFs (Neuralangelo 0.61 / 0.50). Plain 3DGS / splatfacto is far worse. Whether a splat is "good" depends on its training objective, not on how nice it looks. **Inferred**
- The user should not train a vanilla splat and expect good normals. They should train with a geometry regulariser (PGSR / RaDe-GS / 2DGS / MILo) or with normal priors (DN-Splatter / AGS-Mesh). **Inferred**
- The benchmark numbers are mm-level on DTU objects, while decal tolerance is set by angular error and curvature at a scale of several cm. All of the "good" methods are close enough for decals once smoothed. The things that actually break decals are the failure modes (Q2), not the 0.1 mm gaps between methods. **Inferred**

### Gaps
- No 2025–26 head-to-head of RealityScan 2.x or Metashape 2.x against PGSR/MILo on a common GT benchmark was found.
- QGS, SOF (Sorted Opacity Fields), GSurf and GS2Mesh numbers beyond what is quoted were not re-verified. GS2Mesh is DTU 0.70 by its own paper ([GS2Mesh](https://arxiv.org/pdf/2404.01810)). SOF was not found in searches.

## Q1. Normal accuracy and fine curvature (fabric folds, chair curves): which is best?

### Takeaway
Few papers report normal angular error for splats. Most report Chamfer/F-score, or "normal consistency" for indoor scenes. The best evidence is indirect. Methods with explicit depth–normal consistency (2DGS, PGSR, RaDe-GS) plus multi-view terms (PGSR) or a mesh-in-the-loop (MILo) give the cleanest normals. Monocular normal predictors are only good to about 15–20° mean error, so they are useful as priors or regularisers but are not accurate on their own.

### Cited Findings
- 2DGS uses **median depth** (the depth where transmittance drops to 0.5) for meshing. In its ablation, expected depth gives worse DTU (0.94 vs 0.83), which the authors attribute to sensitivity to outliers. **Confirmed** — [2DGS](https://arxiv.org/html/2403.17888)
- RaDe-GS rasterises a per-Gaussian depth plane and a normal per splat, with final depth "computed as the median depth among the projected Gaussian splats". **Confirmed** — [RaDe-GS](https://arxiv.org/html/2406.01467)
- 2DGS-R reports that the normal-consistency term improves reconstruction accuracy by 46%, at a cost of 0.8 dB PSNR. This is a geometry/appearance trade-off. **Confirmed (from search abstract)** — [2DGS-R](https://arxiv.org/html/2510.16837)
- PGSR uses single-view and multi-view geometric regularisation without foundation-model priors, and meshes by TSDF fusion. **Confirmed (secondary description in GS-2M)** — [GS-2M](https://arxiv.org/pdf/2509.22276)
- Indoor (smartphone/room) results: DN-Splatter (WACV 2025), with depth+normal priors, gets MuSHRoom Normal Consistency 0.8822 and F-score 0.9243 (5 cm), and ScanNet++ NC 0.8316 and F-score 0.7658. AGS-Mesh adds normal-prior filtering and gets MuSHRoom F-score 0.9433 (Splatfacto + AGS) and NC 0.8754 (2DGS + AGS + IsoOctree). AGS-Mesh is from secondary summaries. **Confirmed for DN-Splatter** — [DN-Splatter WACV'25](https://openaccess.thecvf.com/content/WACV2025/papers/Turkulainen_DN-Splatter_Depth_and_Normal_Priors_for_Gaussian_Splatting_and_Meshing_WACV_2025_paper.pdf); [AGS-Mesh](https://openreview.net/pdf/99986da4a91dfc99bc50f3272598983f7a4bc835.pdf)
- Splatfacto, SuGaR and 2DGS trained with photometric loss only "severely struggle" in low-texture rooms. Adding normal supervision improves F1. **Confirmed** — [DN-Splatter](https://arxiv.org/html/2403.17822)
- Monocular normal estimators: mean angular error on indoor benchmarks is about 15.5–17.2° (StableNormal 17.17°, DSINE 17.02°, Lotus-2 16.56°, Vision Banana 15.55°). On the LUCES object benchmark it is 16–22.5°. **Confirmed (via search snippets of the cited papers)** — [Vision Banana / arXiv 2604.20329](https://arxiv.org/pdf/2604.20329); [RoSE / shading-sequence normals](https://arxiv.org/html/2602.09929)
- GaussianShader notes it is hard to get a locally continuous surface from 3D Gaussians to compute normals. Its fix is to use each Gaussian's shortest axis, tied to depth-derived normals. **Confirmed** — [GaussianShader CVPR'24](https://openaccess.thecvf.com/content/CVPR2024/papers/Jiang_GaussianShader_3D_Gaussian_Splatting_with_Shading_Functions_for_Reflective_Surfaces_CVPR_2024_paper.pdf)

### Inferences
- For chair curves (smooth, cm-scale curvature), any geometry-regularised splat should give normals good to a few degrees after smoothing. For fabric folds (mm–cm wrinkles), the splat geometry limits detail through Gaussian size and densification. 2DGS itself says its densification "favors texture-rich over geometry-rich areas" ([2DGS](https://arxiv.org/html/2403.17888)). **Inferred**
- Ranking for normals in Nov 2026, by evidence strength: PGSR ≈ RaDe-GS ≈ QGS ≈ MILo > 2DGS > GOF > vanilla 3DGS/splatfacto. Add a normal prior (DN-Splatter/AGS-style) for low-texture or indoor captures. **Inferred** from the DTU/TnT tables and the DN-Splatter findings. No single paper ranks normal angular error.

### Gaps
- No 2025–26 table of rendered-normal *mean angular error vs GT* for 2DGS/PGSR/RaDe-GS/MILo was found. The RaDe-GS arXiv version has no such table, despite search snippets suggesting one exists in the TOG version ([ACM](https://dl.acm.org/doi/10.1145/3789201)).
- No measured comparison of photogrammetry-mesh normals and splat normals on fabric.

## Q2. Failure modes of each

### Takeaway
Both fail on the same "hard" materials: shiny, glass, textureless, thin and fuzzy surfaces. They fail differently. Photogrammetry produces **holes, lumps and blobs**, with an opaque surface you can rely on where it exists. Splats produce **ambiguous surfaces**: semi-transparent shells, floaters, and **fake "reflection" geometry behind shiny surfaces**. The project's own Grimes splat shows such a reflection layer about 0.5 m below the floor. Median depth and opacity thresholds avoid most of the ambiguity.

### Cited Findings
- 3DGS/NeRF "often misinterpret reflections as physical geometry". The reflected scene is reconstructed as if it lay behind the mirror, and metallic objects get "dented" surfaces. **Confirmed** — [Ref-Unlock 2507.06103](https://arxiv.org/pdf/2507.06103); [Challenge of Reflective Surfaces 2603.07664](https://www.alphaxiv.org/overview/2603.07664)
- 2DGS limitations: it assumes fully opaque surfaces (glass is hard). Its densification favours texture-rich over geometry-rich areas, so fine geometric structure is lost. Regularisation can over-smooth. It creates holes in areas of high light intensity. **Confirmed** — [2DGS](https://arxiv.org/html/2403.17888)
- GS2Mesh (stereo on rendered views) over-smooths and blurs, because it takes geometry straight from stereo-network depth. **Confirmed (claim by SparseSurf)** — [SparseSurf](https://arxiv.org/pdf/2511.14633)
- Photometric-only splats (splatfacto, 2DGS) struggle badly in low-texture rooms. **Confirmed** — [DN-Splatter](https://arxiv.org/html/2403.17822)
- Practitioner guides say: avoid glossy or metallic surfaces unless matte-coated, don't move objects, and remove blurry frames. **Confirmed (blog guidance)** — [3DGS Viewers capture guide](https://www.3dgsviewers.com/learn/guide/pipeline/capture); [freegaussian](https://www.freegaussian.ai/blog/best-practices-capture)
- Splat-to-mesh output is "usually dense and noisy" (practitioner view). **Confirmed (blog)** — [realhorizons / triverse summaries](https://triverse.ai/blog/3d-gaussian-splatting)
- COLMAP MVS is noisy and incomplete compared with commercial tools on hard real data (33% vs 81% completeness in one study). **Confirmed** — [ISPRS 2022](https://isprs-archives.copernicus.org/articles/XLIII-B2-2022/141/2022/isprs-archives-XLIII-B2-2022-141-2022.pdf)

### Inferences
- **Fuzzy fabric** (fleece, velvet) has no crisp surface. Photogrammetry gives a lumpy shell. A splat gives a volumetric fuzz whose median-depth surface sits somewhere inside the fuzz. A decal on it will look "printed on fuzz" either way. Smooth the geometry at the decal scale. **Inferred**
- **Thin parts** (chair legs, slats, rails): both methods lose or fatten them. Splat surfaces may be semi-transparent there, so use the opacity-weighted median depth and reject pixels whose alpha is below about 0.5. **Inferred**
- **Shiny floor next to the object** (the "in context" part): the splat will hold a mirrored ghost of the chair below the floor. Painting must hit the first opaque surface (median depth / first α crossing), not the expected depth, which mixes the two layers. **Inferred**, consistent with the 2DGS ablation that expected depth is outlier-sensitive.
- Photogrammetry failures are "honest" (a hole is a hole). Splat failures are "plausible-looking but wrong". For a painting tool, the second kind is more insidious, because the user sees a surface the brush cannot follow. **Inferred**

### Gaps
- No quantitative study of splat or photogrammetry error on fabric folds specifically was found.

## Q3. What accuracy a decal or Warp brush actually needs, and how to map robustly on imperfect geometry

### Takeaway
A decal needs (a) a stable local frame (normal plus tangent), accurate to about 5–10°, and (b) distances along the surface that are not inflated by high-frequency bumps. Both are achieved by **smoothing at the decal's scale**. Use MLS/plane/quadric fits over a radius comparable to the brush, or a geodesic log-map computed on a smoothed or robust-Laplacian point cloud. Do not use raw per-Gaussian or per-vertex normals. Monocular normals (15–20° error) are too rough to use directly, but fine as a training prior.

### Cited Findings
- Interactive decal placement on surfaces via a **discrete exponential map** (DEM): O(N log N), with one extra step in Dijkstra. Decals stick to the surface even as it deforms or changes topology. Works on meshes and implicit surfaces (Schmidt, Grimm, Wyvill, SIGGRAPH 2006). **Confirmed** — [Schmidt et al. 2006](https://web.engr.oregonstate.edu/~grimmc/content/papers/sig2006tm/sig2006tm.pdf)
- The **Vector Heat Method** computes parallel transport and a **logarithmic map over the whole surface** by short-time heat flow with a connection Laplacian. It needs no divergence/gradient operators, which makes it easy to apply to **point clouds**. **Confirmed** — [Vector Heat Method paper](https://www.yousufsoliman.com/projects/download/VectorHeatMethod.pdf)
- geometry-central's `PointCloudHeatSolver` computes geodesic distance, vector transport and `computeLogMap(pSource)` → a per-point 2D log map on a point cloud. Its point-cloud Laplacian is built from the robust **nonmanifold triangle-mesh Laplacian** (Sharp & Crane). **Confirmed** — [geometry-central point cloud heat solver](https://geometry-central.net/pointcloud/algorithms/heat_solver/); [geometry-central VHM](https://geometry-central.net/surface/algorithms/vector_heat_method/)
- The intrinsic Laplacian is "much (much) more robust on low-quality meshes", per Keenan Crane's heat-method page. **Confirmed** — [Crane, Heat Method](https://www.cs.cmu.edu/~kmcrane/Projects/HeatMethod/)
- gsplat's `rasterization_2dgs()` returns `render_normals`, depth-derived `surf_normals`, `render_median` (median depth), and expected/accumulated depth (`ED`/`D`). Its `depth_mode` is `'expected'` or `'median'`. **Confirmed** — [gsplat rasterization docs](https://docs.gsplat.studio/main/apis/rasterization.html)
- In the browser, Spark's `SplatMesh` exposes `raycast(raycaster, intersects)` returning `{distance, point, object}`. three.js r186 added a native `GaussianSplat` with raycasting that intersects each splat's covariance ellipsoid after a bounding-sphere test. **Confirmed** — [Spark docs](https://sparkjs.dev/docs/splat-mesh/); [RadianceFields on three.js r186](https://radiancefields.com/three.js-ships-its-native-gaussian-splat-renderer-and-splat-raycasting-in-r186)
- Monocular normals are about 15–20° mean angular error (see Q1). **Confirmed**

### Inferences (decal error budget, from simple geometry)
- **Normal error → stretch.** Projecting a decal along a normal that is off by θ stretches it by 1/cos θ: 5° → 0.4%, 10° → 1.5%, 20° → 6.4%, 30° → 15%. Below about 10° the distortion is essentially invisible. At 20° (raw monocular normal level) it is visible on text and logos. **Inferred**
- **High-frequency bumps → geodesic inflation.** If a surface has noise of amplitude *a* and wavelength λ, path length inflates by about (π a/λ)². With 1 mm bumps every 1 cm, that is ≈10% stretch along the path, and it is *uneven*, so text wobbles. This is why Warp mapping must run on geometry smoothed to roughly the brush/decal scale. Real folds (cm-scale) should be kept and mm-scale noise removed. **Inferred**
- **Position (depth) error.** If paint is written *into the splat's own Gaussians* (recolouring), the paint lives on whatever the viewer displays, so a depth offset does not cause visible parallax. It only shifts where the stamp is anchored. If instead a decal is drawn on a separate mesh over the splat, offsets of a few mm cause z-fighting or parallax and "floating sticker" artefacts. This strongly favours recolouring Gaussians with geometry used only to compute UVs. **Inferred**
- Practical robust recipe:
  1. At click, read the hit point from median depth (or Spark/three raycast) and reject low-alpha hits.
  2. Gather Gaussian centres (opacity > 0.5) within radius *r* ≈ 0.5–1× the stamp size.
  3. Fit a plane (Flat/Tilt) or a quadric/MLS patch (Warp).
  4. For larger Warp stamps, compute a log map. Use either a DEM-style Dijkstra exp-map on a kNN graph of the smoothed centres, which is easy in JS, or a precomputed geometry-central/`potpourri3d` point-cloud heat-solver log map, which is robust but needs WASM or a server.
  5. Map each affected Gaussian's centre to (u, v) and sample the stamp texture.
  **Inferred** (assembled from the confirmed components above)
- A Python `potpourri3d` binding of geometry-central's point-cloud heat solver exists and is commonly used (from my knowledge, **not re-verified this session**). It is suitable for a Colab/server precompute or for a small local server. **Inferred**

### Gaps
- No perceptual study was found that quantifies the "visible decal error threshold" in degrees or mm. The numbers above are geometric estimates.
- No 2025–26 paper was found that does exp-map/log-map decals directly on Gaussian splats. LiteTex-GS (arXiv 2609.23380) uses per-primitive textures, not a decal parameterisation, and its ID/date was not verified.

## Q4. Hybrid: splat for display, mesh or point proxy (from the same splat) for painting. Is this standard?

### Takeaway
Yes. A proxy for editing, display by the splat is the dominant pattern in 2025–26 splat-editing work. Proxies range from RANSAC planes (Lanvin et al. 2026) to full meshes bound to Gaussians (SplatMesh, Mesh-based GS, UniMGS). Methods that output a mesh and Gaussians *jointly* (MILo; MeshSplatting / Triangle Splatting+) give a proxy that is aligned by construction.

### Cited Findings
- Intrinsic decomposition & editing of 3D Gaussian splats (Lanvin et al., ACM, published 1 May 2026) fits a **proxy plane to Gaussian centres with RANSAC**, then places new Gaussians on the textured proxy to record an edit, using proxy depth for position. The authors note that mesh-from-splat methods "could potentially be used to initialize proxies, but accurate edits would still be challenging." **Confirmed** — [arXiv 2606.31637](https://arxiv.org/html/2606.31637v1); [ACM](https://dl.acm.org/doi/10.1145/3804495)
- SplatMesh (CVPRW 2025) does segmentation and editing, including **texture painting, on a mesh** and transfers the edits to the Gaussians via correspondences. **Confirmed (search abstract)** — [SplatMesh CVPRW'25](https://openaccess.thecvf.com/content/CVPR2025W/CV4Metaverse/papers/Zhou_SplatMesh_Interactive_3D_Segmentation_and_Editing_Using_Mesh-Based_Gaussian_Splatting_CVPRW_2025_paper.pdf)
- Other mesh-proxy works: Mesh-based Gaussian Splatting for deformation ([2402.04796](https://arxiv.org/pdf/2402.04796)), UniMGS proxy-based deformation ([2601.19233](https://arxiv.org/pdf/2601.19233)), ObjectSplat object-level mesh splatting ([2608.30423](https://arxiv.org/pdf/2608.30423)). **Confirmed (titles/abstracts)**
- MILo outputs both the Gaussians and a mesh extracted *during* training ("mesh-in-the-loop"), with Blender import of both. **Confirmed** — [MILo GitHub](https://github.com/Anttwo/MILo)
- MeshSplatting (arXiv 2512.06818) optimises connected opaque meshes via restricted Delaunay. Its opacity makes mapping 2D masks to triangles straightforward for editing. Triangle Splatting+ (arXiv 2509.25122) optimises opaque, vertex-sharing triangles usable in game engines. **Confirmed (abstract summaries)** — [MeshSplatting](https://www.alphaxiv.org/overview/2512.06818v1); [Triangle Splatting+](https://arxiv.org/abs/2509.25122)
- Splatshop (CGF 2025) paints by changing hue and saturation only, which keeps texture and AO. **Confirmed** — [Splatshop](https://onlinelibrary.wiley.com/doi/10.1111/cgf.70214)

### Inferences
- Recommended hybrid for this project:
  1. Train PGSR, RaDe-GS or MILo (or 2DGS via gsplat) on Colab.
  2. Export the Gaussians, which become the display and paint carrier.
  3. Export a decimated proxy from the same model: the MILo mesh, or a TSDF/median-depth mesh, smoothed.
  4. In the browser, raycast the proxy for hit, normal and log-map.
  5. Write colour into the Gaussians near the proxy surface.
  Because both come from one optimisation, alignment is by construction, and the residual offset is ≈ the method's Chamfer error (sub-mm to mm at object scale). **Inferred**
- Using an *independent* RealityScan or Metashape mesh as the proxy requires registering it to the splat, which adds error. The project's own Grimes experience shows this: pano-to-splat alignment was fitted by hand to about 0.2 m xy. Prefer a proxy extracted from the same splat. **Inferred**

### Gaps
- No commercial tool (SuperSplat, Spark, Postshot) was found that ships proxy-mesh decal painting on splats as of Nov 2026.

## Q5. What limits the smallest paint detail on a splat?

### Takeaway
Paint can be no sharper than the Gaussians it recolours. Their size is set by densification, which follows *texture*, not geometry, and by capture resolution and distance. To get crisp decals, either densify locally (split Gaussians under the stamp) or add new small Gaussians, or textured primitives, at the proxy surface.

### Cited Findings
- 2DGS densification "favors texture-rich over geometry-rich areas". Smooth, plain surfaces (a blank chair seat) end up with few, large Gaussians. **Confirmed** — [2DGS](https://arxiv.org/html/2403.17888)
- Lanvin et al. record edits by **adding new Gaussians** on a textured proxy plane rather than recolouring the existing ones. **Confirmed** — [arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)
- LiteTex-GS attaches a learnable local texture map to each 2D Gaussian primitive, separating appearance resolution from primitive count. **Confirmed (abstract; ID/date not independently verified)** — [LiteTex-GS](https://arxiv.org/pdf/2609.23380)
- 3DGS resolved finer USAF line pairs (0.707 lp/mm) than Metashape photogrammetry (0.561 lp/mm) on the same indoor capture. The *appearance* detail of a splat can exceed a photogrammetry texture. **Confirmed** — [Chougule 2025](https://arxiv.org/html/2508.07483)

### Inferences
- Rule of thumb: the stamp's finest stroke must be at least about 2× the local Gaussian footprint. On a plain fabric seat with 5–10 mm Gaussians, text smaller than about 2 cm will blur. Fixes, in order of effort:
  1. Capture closer or at higher resolution, so densification creates smaller Gaussians.
  2. Split Gaussians under the stamp at paint time (children inherit the parent's colour and shading, so the look is unchanged until painted).
  3. Spawn a thin layer of new flat Gaussians, or a textured quad or mesh patch, on the proxy surface. This is the Lanvin approach.
  **Inferred**
- The geometry error budget (Q3) and the paint-detail budget are separate. Even with perfect geometry, Gaussian size caps sharpness. **Inferred**

### Gaps
- No paper was found that measures the "minimum paintable feature size" on splats.

## Q6. Capture best practices and trainer choice for an object-in-context splat (2025–26)

### Takeaway
Shoot stills or sharp video frames with **locked exposure and focus**. Use 3 orbits at different heights (low, eye level, high looking down), 60–150 frames for a chair plus extra frames for its floor contact, and 70–80% overlap. Use diffuse, even light, with no flash and no moving people. Solve poses in RealityScan or COLMAP/GLOMAP. For geometry, train **PGSR, RaDe-GS or MILo** (official repos, CUDA), or **gsplat 2DGS / DN-Splatter** in nerfstudio for an easier Colab path. Do not use vanilla splatfacto.

### Cited Findings
- Lock exposure (tap and hold on a mid-tone) and turn off flash. Exposure drift becomes baked-in flicker, colour bands or floaters. **Confirmed (guides)** — [polyvia3d](https://www.polyvia3d.com/guides/gaussian-splatting-from-photos); [3DGS Viewers](https://www.3dgsviewers.com/learn/guide/pipeline/capture)
- Small object: 3 orbits at different heights, 60–120 photos ([3DGS Viewers](https://www.3dgsviewers.com/learn/guide/pipeline/capture)). Alternatively, eye-level plus a 45° downward orbit, 60–100 photos ([polyvia3d](https://www.polyvia3d.com/guides/gaussian-splatting-from-photos)). At least 3 passes (eye, low-up, high-down), about 20 views per point, and Postshot's photometric compensation if exposure drifted ([Tommy Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)). 70–80% overlap ([student guide](https://medium.com/@Jamesroha/gaussian-splatting-a-complete-student-guide-to-3d-capture-in-2026-1195a6265870)). **Confirmed (blog guidance, not peer-reviewed)**
- RealityScan → Postshot workflow: export the alignment (.csv + .ply), then import the poses into Postshot. **Confirmed** — [begin3d](https://begin3d.com/see_rs-ps-3dgs001_index); [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)
- Apps: Scaniverse does free on-device splats plus mesh export (SPZ format). Polycam's splats need a paid tier, per one source. Luma is cloud-only, with limited parameter control, and also exports an approximate mesh. Postshot is a local Windows/NVIDIA trainer, with paid export per some sources. Sources conflict on pricing. **Confirmed (secondary, conflicting)** — [skyebrowse](https://www.skyebrowse.com/news/posts/polycam-vs-scaniverse); [realhorizons](https://realhorizons.ai/blog/gaussian-splatting-software/); [Swyvl](https://swyvl.io/blog/how-to-create-gaussian-splats/); [PlayCanvas recommended tools](https://developer.playcanvas.com/user-manual/gaussian-splatting/creating/recommended-tools/)
- Trainers: gsplat has `rasterization_2dgs` with normals and median depth ([gsplat docs](https://docs.gsplat.studio/main/apis/rasterization.html)). DN-Splatter (nerfstudio) adds depth and normal priors and improves low-texture indoor geometry ([DN-Splatter](https://arxiv.org/html/2403.17822)). MILo supports an optional DepthAnythingV2 depth-order prior, `radegs`/`gof` rasterisers, and mesh resolution presets, and is tested on CUDA 11.8 / PyTorch 2.3.1 ([MILo](https://github.com/Anttwo/MILo)). No vendor recommends a single "best geometry" trainer. **Confirmed**

### Inferences
- **For this project on Colab**, in order of ease:
  1. gsplat 2DGS, or nerfstudio DN-Splatter with monocular normals. Both are pip-installable and give normals and median depth for free.
  2. PGSR or RaDe-GS official repos, for the best published DTU/TnT numbers.
  3. MILo, for a joint mesh plus Gaussians, which is ideal for the proxy hybrid. It is heavier on memory, so prefer an A100/L4 and the lowres mesh preset.
  **Inferred**
- App-made splats (Polycam, Luma, Scaniverse, Postshot defaults) are trained for looks, not geometry. Use the apps for capture and posing only, and train geometry-regularised splats yourself. **Inferred**
- **For the "in context" part**: include frames that look along the floor at the chair's base, and some higher-up frames of the surrounding floor and walls. Without them, the contact region (which must be painted across) gets floaters. Matte the floor if it is glossy, or expect a reflection layer. **Inferred**
- Video versus photos: sharp stills at a higher resolution give smaller Gaussians and finer paint detail. Video is faster but gives motion blur and lower per-frame resolution. If using video, extract frames and cull blurry ones. **Inferred**, consistent with the guides above.

### Gaps
- No controlled 2025–26 study comparing phone and DSLR, or video and stills, for splat *geometry* was found.
- Current exact pricing and export rights for Polycam, Luma and Postshot conflict across sources and were not checked against vendor pages.
