# 3D splat painting and editing: brushes, instruction editors, 2D→3D lifting, segmentation, surfaces, tools

Labels used below:
- **Confirmed**: verified from a source fetched or searched in this session (2026-11-19).
- **Inferred**: my own reasoning from confirmed facts.
- **Unverified (prior knowledge)**: from the researcher's background knowledge (cutoff mid-2026). The arXiv link is given, but the details were not re-checked this session, so the report writer should treat these as lower confidence.

Research budget: about 15 tool calls. Many foundational methods could therefore only be listed from prior knowledge (see Gaps).

---

## 1. Direct brush or stroke painting on splats (and which follow curvature)

### Takeaway
No published system yet does exactly what "3D Deep Brush" needs: an interactive brush that wraps a decal around curved splat geometry while keeping the original shading. The closest pieces are:
- NVIDIA's **Painting with 3D Gaussian Splat Brushes** (SIGGRAPH 2025). It paints with splat-chunk brushes in real time, but on a CUDA desktop, and on planar proxies or the hovered surface.
- **Texture/UV-on-Gaussian representations** (Texture-GS, GStex, Textured Gaussians), which support texture painting or swapping offline.
- **Intrinsic decomposition of 3DGS** (Inria, I3D 2026), which edits albedo while keeping shading, the key Deep Brush property. Its edits are on planar surfaces only.
- A UC Berkeley CS 184 student web tool (brush select, recolour, project an image onto splats), the closest browser prototype.

### Cited findings
- **Painting with 3D Gaussian Splat Brushes** (Pandey et al., NVIDIA Toronto AI Lab; SIGGRAPH 2025 conference paper + Real-Time Live).
  - Described as "the first tool for painting in real-time with real-world texture-geometry content, represented as 3D Gaussian splats". Brushes are chunks of captured splat scenes, painted onto other splat scenes. **Confirmed** — [GitHub nv-tlabs/SplatPainting](https://github.com/nv-tlabs/SplatPainting); [ACM DL](https://dl.acm.org/doi/10.1145/3721243.3735989); [ACM DL paper](https://dl.acm.org/doi/10.1145/3721238.3730724)
  - Brush placement, spline fitting and nonrigid deformation run interactively on brushes with hundreds of thousands of splats. **Confirmed** — [SIGGRAPH blog, Feb 2026](https://blog.siggraph.org/2026/02/painting-with-reality.html/)
  - Modes:
    - *Stroke* deforms the stamp into a coherent stroke.
    - *Clone* places stamps along the mouse path.
    - Blend % and jitter (scale and in-plane rotation) are available.
    - Invisible planar "surface proxies" can be placed at the hover point as the painting surface.
    **Confirmed** — [GitHub](https://github.com/nv-tlabs/SplatPainting)
  - Requirements and support: Python 3.9, PyTorch 2.x with CUDA (example torch 2.5.1/CUDA 12.1), and a modified depth-outputting rasterizer. **Confirmed** — [GitHub](https://github.com/nv-tlabs/SplatPainting)
  - Licence: Inria/MPII non-commercial for `deps/gsplats`, Apache-2.0 for the rest, but the whole repo is limited to non-commercial research use. It is not accepting contributions, and had 33 stars and 1 commit when fetched. **Confirmed** — [GitHub](https://github.com/nv-tlabs/SplatPainting)
  - The README does not say whether stamps conform to curved geometry. The proxies are planar. **Confirmed (absence)**. My guess is that it paints splat *geometry* along a stroke path rather than wrapping an image decal onto a curved surface. **Inferred**
- **cs184splatpainter** (UC Berkeley CS 184, Spring 2025): a web-based tool that selects splats with a freeform brush and recolours them, or projects an image onto them. **Confirmed** — [GitHub lionelvlv/cs184splatpainter](https://github.com/lionelvlv/cs184splatpainter)
  - It is a direct precedent for a browser brush + image-projection approach. Its maturity and licence were not checked. **Inferred**
- **Texture-GS** (Xu et al., ECCV 2024; arXiv 2403.10050):
  - Separates geometry from appearance. A UV-mapping MLP gives UV coordinates for Gaussian centres, a local Taylor expansion approximates UV at ray–Gaussian intersections, and appearance comes from a learnable 2D texture.
  - This enables texture swapping and painting in a shared UV space. **Confirmed (method)** — [arXiv 2403.10050](https://arxiv.org/pdf/2403.10050)
  - The UV-MLP is learned per object and was shown on object-centric data (DTU-like). It does not scale to rooms. **Unverified (prior knowledge)**
- **GStex** (Rong et al., arXiv 2409.12954; 3DV 2025 per prior knowledge):
  - Gives each 2D Gaussian its own texture map, which supports "texture painting and procedural retexturing".
  - Per-texel budget is fixed at initialisation, a known critique. **Confirmed** — [ResearchGate GStex](https://www.researchgate.net/publication/384155797_GStex_Per-Primitive_Texturing_of_2D_Gaussian_Splatting_for_Decoupled_Appearance_and_Geometry_Modeling); [Content-Aware Texturing for GS, arXiv 2512.02621](https://arxiv.org/html/2512.02621)
- **Textured Gaussians** (Chao et al., CVPR 2025): adds per-Gaussian alpha/RGB texture maps queried via UV at ray–Gaussian intersections, on top of SH. It aims at appearance quality, not editing UI. **Confirmed** — [CVPR 2025 paper](https://openaccess.thecvf.com/content/CVPR2025/papers/Chao_Textured_Gaussians_for_Enhanced_3D_Scene_Appearance_Modeling_CVPR_2025_paper.pdf)
- **Textured-GS** (Huang & Gong, arXiv 2407.09733) is a different method: spatially varying colour/opacity via SH, with no UV. It is not useful for decals. **Confirmed** — [arXiv 2407.09733](https://arxiv.org/pdf/2407.09733)
- **Content-Aware Texturing for Gaussian Splatting** (arXiv 2512.02621, Dec 2025): adaptive per-primitive texel allocation, which addresses GStex's fixed budget. **Confirmed (existence and motivation)** — [arXiv 2512.02621](https://arxiv.org/html/2512.02621)
- **GTAvatar** (arXiv 2512.09162): maps each splat's tangent plane to a continuous patch in a mesh's UV space. This is the cleanest "splats ↔ global UV atlas" bridge found, and the idea carries over to decals if a scene mesh/UV exists. Its domain is avatars. **Confirmed** — [arXiv 2512.09162](https://arxiv.org/html/2512.09162v1)
- **Intrinsic decomposition and editing of 3D Gaussian splats** (Lanvin, Hu, Lucas, Bousseau, Drettakis; I3D 2026 / PACMCGIT, May 2026):
  - Three Gaussian sets: albedo, shading and view-dependent residual. Albedo priors come from DiffusionRenderer.
  - The user edits the albedo of a (planar) surface in one image, and the scene re-renders from any view with the original shading kept.
  - It does not support relighting.
  - Compared with GI-GS, it uses about 3.5× the primitives. On real scenes, albedo errors leak into shading.
  - Code: github.com/graphdeco-inria/intr_decomp_3dgs (licence not stated on the page). Runtime not reported.
  **Confirmed** — [project page](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/); [arXiv 2606.31637](https://arxiv.org/html/2606.31637v1); [ACM DL](https://dl.acm.org/doi/10.1145/3804495)
- **Other indoor intrinsic/inverse-rendering GS work**, useful for the "paint on intrinsic colour, keep shading" and "paint light" parts. None of them is a brush tool. **Confirmed (existence)**:
  - LuxRemix (lighting decomposition and remixing for indoor scenes) — [arXiv 2601.15283](https://arxiv.org/pdf/2601.15283)
  - EAG-PT (emission-aware Gaussians + path tracing, indoor editing) — [arXiv 2601.23065](https://arxiv.org/pdf/2601.23065)
  - AEGIR (area emitters, indoor inverse rendering) — [arXiv 2606.28635](https://arxiv.org/pdf/2606.28635)
  - SGS-Intrinsic (sparse-view indoor inverse rendering) — [arXiv 2603.27516](https://arxiv.org/pdf/2603.27516)
  - Multi-view intrinsic decomposition of indoor scenes under 3DGS (CJIG 2025; reflectance + shading + specular residual) — [CJIG](https://www.cjig.cn/en/article/doi/10.11834/jig.240505/)
- **Other names from the brief**, from prior knowledge only (**Unverified**):
  - BBSplat / Billboard Splatting (arXiv 2411.08508): textured planar billboards, so each primitive carries an RGBA texture.
  - ICE-G (arXiv 2406.08488): colour/texture transfer from one edited image to a splat, using segmentation and feature matching.
  - Point'n Move (arXiv 2311.16737): interactive object selection, moving and inpainting.
  - NeuTex (CVPR 2021) and NeRF-Texture (CVPR 2023): NeRF-era UV texture editing.
  - I found no sources this session for "GSEdit", "Gaussian Painter", "SplatPainter/PaintSplat" (other than the CS 184 repo) or "SplatFlow".

### Inferences
- For *curvature-following decals with preserved shading*, the most practical design is:
  1. Precompute a surface (mesh, or 2DGS surfel normals) plus an albedo/shading split (Lanvin et al. style, or the simpler "colour ÷ smoothed luminance").
  2. In the browser, project the decal along the surface (planar projection = "Flat", normal-aligned = "Tilt", geodesic/UV = "Warp").
  3. Write new per-Gaussian colour = decal albedo × stored shading.

  No published method packages this end to end. **Inferred**
- Per-Gaussian texture methods (GStex, Textured Gaussians, BBSplat) give sub-Gaussian decal detail, but they require a custom renderer, which three.js viewers do not support. Recolouring whole Gaussians caps decal sharpness at Gaussian size, which is often 1–5 cm on indoor walls and larger on sparse floors. **Inferred**

### Gaps
- Could not verify whether NVIDIA SplatPainting brushes conform to curved surfaces. The paper PDF was not read.
- No source found for any 2025–26 paper about "decals on Gaussian splats" specifically. A search for it returned nothing.
- The cs184splatpainter licence and state were not checked.

---

## 2. Text, instruction or reference-image 3D editors with local masks

### Takeaway
Instruction editors are offline (minutes per edit on a CUDA GPU) and object- or region-scale. The usual pattern is a 2D diffusion editor (InstructPix2Pix-style) plus multi-view consistency plus 3DGS fine-tuning. They are useful as an offline "AI fill" step, not as a live brush. The 2026 trend is feed-forward or single-pass editing (FluSplat) and better local masking (RoMaP).

### Cited findings
- **DGE** (Direct Gaussian Editor, Chen et al., Oxford VGG; arXiv 2404.18929, ECCV 2024):
  - About 4 min per edit, against about 51 min for Instruct-NeRF2NeRF and about 28 min for ViCA-NeRF.
  - About half the time of GaussianEditor.
  - It edits multiple views consistently in one pass, without iterative dataset updates.
  **Confirmed** — [arXiv 2404.18929](https://arxiv.org/pdf/2404.18929); [project](https://silent-chen.github.io/DGE)
- **EditSplat** (Lee et al., CVPR 2025): multi-view fusion guidance + attention-guided optimisation. It claims stronger, more precise edits than GaussianEditor, GaussCtrl and DGE. **Confirmed (claim, partly via a third-party summary)** — [CVPR 2025 supp.](https://openaccess.thecvf.com/content/CVPR2025/supplemental/Lee_EditSplat_Multi-View_Fusion_CVPR_2025_supplemental.pdf); [summary](https://liner.com/review/editsplat-multiview-fusion-and-attentionguided-optimization-for-viewconsistent-3d-scene)
- **InterGSEdit** (ICCV 2025): the user picks a key edited view, and the method selects semantically consistent reference views and uses 3D-geometry-consistent attention. It is "interactive" in the sense of choosing views, not real-time. **Confirmed (existence and idea)** — [ICCV 2025 paper](https://openaccess.thecvf.com/content/ICCV2025/papers/Wen_InterGSEdit_Interactive_3D_Gaussian_Splatting_Editing_with_3D_Geometry-Consistent_Attention_ICCV_2025_paper.pdf)
- **RoMaP** (arXiv 2507.11061, revised Jun 2026):
  - 3D-masked part-level editing with regularised SDS.
  - It names the two key obstacles for local edits: inconsistent multi-view 2D part segmentations and SDS ambiguity.
  - It is optimisation-based.
  **Confirmed** — [arXiv 2507.11061](https://arxiv.org/html/2507.11061)
- **FluSplat** (arXiv 2604.20038, Apr 2026):
  - Feed-forward, cross-view-consistent editing from *sparse views* in a single forward pass. There is no per-scene optimisation.
  - It fine-tunes a rectified-flow (FLUX-family-style) editing backbone with global and local (96×96 patch) alignment losses.
  **Confirmed** — [arXiv 2604.20038](https://arxiv.org/html/2604.20038)
- **"Look Before You Edit"** (arXiv 2607.19777, 2026): attention-guided camera placement and multi-view alignment for 3DGS editing. Only the title and abstract-level information were seen. **Confirmed (existence)** — [arXiv 2607.19777](https://arxiv.org/pdf/2607.19777)
- A 2025 survey covers 3DGS segmentation, editing and generation, and is useful for the writer to cite as an overview. **Confirmed** — [arXiv 2508.09977](https://arxiv.org/html/2508.09977v3)
- **Foundational methods** (**Unverified, prior knowledge**):
  - Instruct-NeRF2NeRF (ICCV 2023, arXiv 2303.12789): iterative dataset update with InstructPix2Pix; tens of minutes to hours.
  - Instruct-GS2GS: a nerfstudio method, the GS port of IN2N, Apache-2.0, with docs at docs.nerf.studio. This is the most directly compatible with splatfacto.
  - GaussianEditor (Chen et al., CVPR 2024, arXiv 2311.14521): Gaussian semantic tracing + hierarchical Gaussian splatting.
  - GaussianEditor (Wang et al., CVPR 2024, arXiv 2311.16037): text-located region of interest.
  - GaussCtrl (ECCV 2024, arXiv 2403.08733): depth-conditioned ControlNet + attention latent alignment.
  - TIP-Editor (SIGGRAPH 2024, arXiv 2401.14828): text + image prompts + a 3D bounding box.
  - VcEdit (ECCV 2024, arXiv 2403.11868): consistency modules for multi-view guidance images.
  - All need a CUDA GPU and take minutes per edit.

### Inferences
- For a Deep-Brush-style tool, these editors could serve as an optional offline "generate a texture/stamp in place" action (masked by a 3D selection). They cannot be the core brush. None of them runs in a browser. **Inferred**
- Instruct-GS2GS is the lowest-friction choice if the team already trains with nerfstudio splatfacto. DGE and EditSplat are higher quality and faster. **Inferred**

### Gaps
- GaussCtrl, EditSplat and FluSplat timings were not found.
- No found source benchmarks these editors on full indoor rooms.
- The 2025–26 video-diffusion-based scene editors were not individually verified beyond EditCast3D (see section 3).

---

## 3. Lifting a single 2D edit (e.g. a Deep Brush–painted view) into consistent 3D

### Takeaway
There are three families:
- **Direct back-projection** onto Gaussians by depth/visibility. This is instant and consistent by construction for diffuse paint, and is the right choice for a live brush.
- **Single-image-guided optimisation** (TVCG 2026 texture editing, ICE-G, "3D Gaussian Editing with a Single Image").
- **Propagation via video or multi-view diffusion** to all views, then re-fitting (EditCast3D, SVGS, Personalize Your Gaussian).

Back-projection avoids multi-view inconsistency because there is only one source view. Its weaknesses are unseen or occluded regions and baked view-dependent effects.

### Cited findings
- **3D Gaussian Splatting Texture Editing via Single Modified Image** (IEEE TVCG, 2026):
  - Takes one user-modified image.
  - Aligned edit propagation from the reference view.
  - Mask-based filtering to limit which Gaussians change.
  - Opacity-based selection of the most visually influential Gaussians.
  - Accounts for lighting change in the edited region.
  This is the closest published match to "paint one view in 2D, lift to splat". **Confirmed (abstract-level)** — [DOI 10.1109/tvcg.2026.3684949](https://doi.org/10.1109/tvcg.2026.3684949)
- **3D Gaussian Editing with a Single Image** (arXiv 2408.07540, ACM MM 2024 per prior knowledge): single-image-driven 3DGS editing (geometry and appearance). **Confirmed (existence)** — [arXiv 2408.07540](https://arxiv.org/pdf/2408.07540)
- **EditCast3D** (arXiv 2510.13652, 2025): single-frame-guided 3D editing with video propagation and view selection. **Confirmed (existence and title-level method)** — [arXiv 2510.13652](https://arxiv.org/pdf/2510.13652)
- **SVGS** (2026): single-view, text-driven object editing. It edits one image (InstructPix2Pix-based), then generates multi-view images for sparse GS. **Confirmed (abstract-level)** — [ResearchGate](https://www.researchgate.net/publication/403307719_SVGS_Single-View_to_3D_Object_Editing_via_Gaussian_Splatting)
- **Personalize Your Gaussian** (arXiv 2505.14537): consistent 3D scene personalisation from a single reference image. **Confirmed (existence)** — [arXiv 2505.14537](https://arxiv.org/pdf/2505.14537)
- **InterGSEdit** (ICCV 2025): a key edited view guides the others (see section 2). **Confirmed** — [ICCV 2025](https://openaccess.thecvf.com/content/ICCV2025/papers/Wen_InterGSEdit_Interactive_3D_Gaussian_Splatting_Editing_with_3D_Geometry-Consistent_Attention_ICCV_2025_paper.pdf)
- **VcEdit** (ECCV 2024): consistency modules for multi-view edited guidance images. **Confirmed (existence)** — [Springer](https://link.springer.com/chapter/10.1007/978-3-031-72761-0_23)
- **Lanvin et al. (I3D 2026)**: an albedo edit in *one image* is lifted into the albedo Gaussian set with shading kept (section 1). **Confirmed** — [project page](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/)
- SPIn-NeRF (CVPR 2023, arXiv 2211.12254): multi-view-consistent inpainting with perceptual losses and depth. **Unverified (prior knowledge)**

### Inferences
**Recommended live pipeline:**
1. Render the splat's depth (or use the precomputed mesh depth) from the current camera.
2. For each painted pixel, find the Gaussians whose centres project into that pixel and lie within ε of the surface depth. Weight them by their alpha-blending contribution: opacity × transmittance, as in the TVCG paper's "opacity-based selection".
3. Write the colour into the Gaussians' DC SH term.
4. Optionally zero or attenuate higher-order SH so the paint doesn't shimmer view-dependently.

This is O(painted Gaussians) per stroke and fits Spark's `setSplat`/`splatRgba` path (section 7). **Inferred**

**Hard cases:**
- Large Gaussians straddling the decal edge cause blurry edges. Fix: split Gaussians offline, or use a densified "paint layer".
- Gaussians behind thin or glass surfaces, and floaters.
- Shading preservation needs a stored per-Gaussian shading factor, otherwise paint looks flat. This is exactly what Deep Brush solves in 2D.

**Inferred**

### Gaps
- The full text of the TVCG 2026 paper was not read. Runtime, code and the exact lighting model are unknown.
- The EditCast3D method details and code were not verified.

---

## 4. Splat segmentation and selection (masks)

### Takeaway
For a live brush, simple geometric selection plus a precomputed feature/ID per Gaussian is enough:
- **Geometric selection**: screen-space lasso, depth-picked sphere brush (SuperSplat 3.0), normal or colour similarity.
- **Precomputed per-Gaussian ID/feature**: Gaussian Grouping, SAGA, Click-Gaussian, OpenGaussian, FlashSplat.

2026 work is moving to training-free, camera-free SAM2/SAM3 lifting (B3-Seg, Seed2GS) and human-in-the-loop selection tools (ArtisanGS). Only feature-field methods with precomputed features give millisecond click-to-mask.

### Cited findings
- **Click-Gaussian** (ECCV 2024): learns feature fields from 2D masks for interactive click segmentation of any 3D Gaussians. It is trained, not training-free. **Confirmed** — [ECCV 2024 PDF](https://www.ecva.net/papers/eccv_2024/papers_ECCV/papers/00406.pdf)
- **B3-Seg** (Feb 2026; listed as CVPR 2026 by the aggregator):
  - Camera-free and training-free. It actively picks informative views and runs Grounding DINO + SAM2 there, with CLIP re-ranking.
  - Ablation gains: +9.6% mIoU (CLIP re-ranking) and +10.8% mBIoU (prior-guided SAM2 mask input).
  **Confirmed (via aggregator)** — [EmergentMind B3-Seg](https://www.emergentmind.com/papers/2602.17134)
- **Seed2GS** (arXiv 2608.11928, 2026):
  - Uses SAM3-family grounding (QD-SAM3) to pick one reference mask, then propagates it with SAM2 along virtual camera paths.
  - 91.14% mIoU with one fixed reference per scene.
  - Also describes iSegMan, which propagates a 2D click across posed views with Gaussian-visibility voting.
  **Confirmed** — [arXiv 2608.11928](https://arxiv.org/html/2608.11928)
- **ArtisanGS** (arXiv 2602.10173, 2026): "Interactive Tools for Gaussian Splat Selection with AI and Human in the Loop". It is directly relevant to brush-style masking UI; details were not read. **Confirmed (existence)** — [arXiv 2602.10173](https://arxiv.org/pdf/2602.10173)
- **GaussianCut**: training-free, and accepts 2D clicks or text prompts (per survey). **Confirmed (via survey)** — [survey arXiv 2508.09977](https://arxiv.org/html/2508.09977v3)
- **VCAR** (arXiv 2608.30870) and **DIGS** (arXiv 2610.16177): 2026 training-free (open-vocabulary) 3DGS segmentation. Only titles were seen. **Confirmed (existence)** — [VCAR](https://arxiv.org/pdf/2608.30870); [DIGS](https://arxiv.org/pdf/2610.16177)
- **Indoor segmentation quality**: lifting 2D predictions (OpenGaussian, PanopticSplatting) gives "inconsistent instance boundaries and fragmented labels" in indoor scenes. **Confirmed** — [OmniIndoor3D arXiv 2505.20610](https://arxiv.org/html/2505.20610)
- **SuperSplat 3.0 Sphere Brush** (Shift+B): paints a *selection* directly onto surfaces. Each stroke point is depth-picked to a world position, and Gaussians are tested against the path. **Confirmed (via search summary of SuperSplat 3.0 coverage)** — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/); [Digital Production](https://digitalproduction.com/2026/09/18/supersplat-3-moves-editing-to-webgpu/)
- **Foundational methods** (**Unverified, prior knowledge**):
  - SAGA (arXiv 2312.00860): contrastive affinity features; click → mask in milliseconds after feature training.
  - Gaussian Grouping (ECCV 2024, arXiv 2312.00732): per-Gaussian identity encoding from SAM masks tracked across views; also supports local editing.
  - LangSplat (CVPR 2024, arXiv 2312.16084): CLIP language field, text queries.
  - Feature-3DGS (CVPR 2024, arXiv 2312.03203): distils SAM/LSeg features.
  - FlashSplat (ECCV 2024, arXiv 2409.08270): optimal 2D→3D mask lifting via a linear-programming closed form, about 30 s, training-free.
  - OpenGaussian (NeurIPS 2024, arXiv 2406.02058): open-vocabulary point-level.

### Inferences
- Deep Brush's Color / Distance / Orientation masks map directly onto per-Gaussian attributes that are cheap to compute in a browser shader:
  - colour distance on DC colour
  - camera depth or distance from the brush hit point
  - normal · reference normal, using the shortest-axis normal of each Gaussian, or the mesh/2DGS normal
- Semantic masks ("only the sofa") can use a precomputed per-Gaussian ID from Gaussian Grouping, SAGA or FlashSplat, stored as an extra attribute. **Inferred**
- An occlusion-aware brush (paint goes "behind the arm") comes for free when the paint targets only Gaussians near the *front-most surface depth* at each pixel. **Inferred**

### Gaps
- No timing data was gathered this session for SAM3 lifting.
- ArtisanGS details were not read.

---

## 5. Surface extraction for curvature-following decals

### Takeaway
- **Best current mesh quality and compactness**: MILo (SIGGRAPH Asia 2025, TOG). It plugs into Gaussian representations and produces far fewer vertices than RaDe-GS.
- **Indoor rooms with sparse, shiny or textureless floors (like Grimes)**: methods that use monocular depth/normal priors (DN-Splatter, AGS-Mesh, PGSR's planar priors) are the safer choice. DN-Splatter is a nerfstudio method.
- **nerfstudio/gsplat users**: gsplat supports 2DGS rasterisation, so 2DGS-style surfel normals are available without leaving the ecosystem (prior knowledge).

### Cited findings
- **MILo** (Guédon et al., SIGGRAPH Asia 2025 / TOG; arXiv 2506.24096):
  - Extracts a mesh at every training iteration from the Gaussians via differentiable Marching Tetrahedra, so gradients flow back.
  - Depth/normal consistency between the Gaussian and mesh render paths.
  - On Tanks & Temples: 4.36 M vertices against 14.75 M for RaDe-GS, with training about 50 min against 42 min.
  - It is a plug-in for any GS representation.
  - Code: github.com/Anttwo/MILo.
  **Confirmed** — [arXiv 2506.24096](https://arxiv.org/pdf/2506.24096); [project](https://anttwo.github.io/milo/); [GitHub](https://github.com/Anttwo/MILo)
- **MILo in a 2026 cultural-heritage study**: "very promising results in terms of detail reconstruction", while standard GS "is still plagued by a high rate of noise" for geometry. **Confirmed** — [ISPRS Archives 2026](https://isprs-archives.copernicus.org/articles/XLIX-B2-2026/1355/2026/)
- **DN-Splatter** (Turkulainen et al., arXiv 2403.17822; WACV 2025 per prior knowledge):
  - Depth and normal priors for GS and meshing.
  - Poisson meshing from optimised depth+normal maps gives smoother, more realistic indoor meshes (Replica ablations).
  **Confirmed** — [arXiv 2403.17822](https://arxiv.org/pdf/2403.17822)
  - It is distributed as a nerfstudio method (`dn-splatter`) and shares its code base with AGS-Mesh. **Unverified (prior knowledge)**
- **Indoor 3DGS** has trouble with large textureless regions, giving incomplete, noisy reconstructions; SDF guidance and monocular cues help. **Confirmed** — [GaussianRoom arXiv 2405.19671](https://arxiv.org/html/2405.19671); [MDPI planar-guided GS 2025](https://www.mdpi.com/2079-9292/15/5/1137)
- **"From Blobs to Spokes"** (arXiv 2604.07337, 2026): surface reconstruction via oriented Gaussians, a newer high-fidelity alternative. Details were not read. **Confirmed (existence)** — [arXiv 2604.07337](https://arxiv.org/pdf/2604.07337)
- **Foundational and other methods** (**Unverified, prior knowledge**):
  - 2DGS (SIGGRAPH 2024, arXiv 2403.17888): surfels with exact normals, TSDF meshing, good for objects; supported in gsplat.
  - GOF (Gaussian Opacity Fields, SIGGRAPH Asia 2024, arXiv 2404.10772): unbounded scenes, tetrahedral extraction, large meshes.
  - PGSR (TVCG 2024, arXiv 2406.06521): planar-based GS, unbiased depth, multi-view geometric consistency; strong on indoor and planar scenes.
  - RaDe-GS (arXiv 2406.01467): rasterised depth and normals for 3DGS.
  - Gaussian Surfels (SIGGRAPH 2024, arXiv 2404.17774).
  - SuGaR (CVPR 2024, arXiv 2311.12775): surface-aligned Gaussians + Poisson; the bound Gaussians can follow mesh edits.
  - AGS-Mesh (arXiv 2411.19271): adaptive depth/normal priors for indoor smartphone captures; builds on DN-Splatter.
  - Quadratic Gaussians (QGS).
  - Triangle Splatting (arXiv 2505.19175) and its 2025–26 follow-ups (e.g. "MeshSplatting"): triangles as primitives that a standard mesh pipeline can render directly.

### Inferences
- **For decals in a room**, a modest-resolution watertight mesh is more useful than per-Gaussian normals alone. Use MILo or DN-Splatter/AGS-Mesh, decimated to around 100k–500k triangles for the browser. It supports:
  - a stable cursor raycast
  - a foreshortened ellipse cursor (from the mesh normal)
  - Tilt (normal-aligned projection)
  - Warp (a local geodesic/exponential-map parameterisation computed on the mesh in JS/WASM)

  The Gaussians then inherit decal colour by nearest-surface lookup. **Inferred**
- **For fabric and curved objects**, 2DGS/MILo give sharper folds than prior-driven room methods. Monocular normal priors oversmooth fine folds. **Inferred**
- **Normals straight from 3DGS** (shortest scale axis) are noisy on sparse or shiny floors. The CLAUDE context notes Grimes floors are sparse, with a reflection layer about 0.5 m below. So mesh-based or prior-regularised normals matter more for rooms than for objects. **Inferred**

### Gaps
- No head-to-head indoor table of MILo vs PGSR vs DN-Splatter was found.
- Nerfstudio compatibility of MILo, PGSR and GOF was not confirmed. They are separate code bases, and some may accept splatfacto PLYs only after retraining.

---

## 6. Tools and products with splat editing, colouring or painting (as of Nov 2026)

### Takeaway
As of November 2026, no mainstream tool offers a *colour-paint brush* on splats.
- **SuperSplat 3.0** (WebGPU, Sep 2026) has depth-picked brush *selection* and per-selection colour grading. This is the nearest product, and it is open source.
- **KIRI's Blender add-on**: per-Gaussian selection plus colour-grading tools.
- **Spark (three.js)**: the APIs needed to *build* a live painter.
- **NVIDIA SplatPainting**: a research desktop tool.

### Cited findings
- **SuperSplat Editor 3.0** (PlayCanvas, ~8–11 Sep 2026):
  - A ground-up rewrite of the renderer and data model onto WebGPU.
  - New Sphere Brush (Shift+B) for painting selections onto surfaces.
  - Colour grading moved into the Scene Manager.
  **Confirmed** — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/); [GitHub release v3.0.0](https://github.com/playcanvas/supersplat/releases/tag/v3.0.0); [CG Channel](https://www.cgchannel.com/2026/09/playcanvas-releases-supersplat-editor-3-0/); [Digital Production](https://digitalproduction.com/2026/09/18/supersplat-3-moves-editing-to-webgpu/)
  - Per-selection colour adjustments landed with v3.0.0 (GitHub issue #299). Colour adjustments apply to selected Gaussians, or the whole layer if nothing is selected. The search summary flagged the issue's dates as possibly inconsistent. **Confirmed (with caution)** — [issue #299](https://github.com/playcanvas/supersplat/issues/299)
  - No source describes a colour-*painting* brush in SuperSplat. **Confirmed (absence in sources searched)**
  - Licence: MIT. **Unverified (prior knowledge)**
- **Spark** (sparkjsdev/spark, World Labs; npm `@sparkjsdev/spark` latest 2.4.0):
  - three.js 3DGS renderer.
  - `SplatMesh.recolor` (global tint), `opacity`.
  - **`splatRgba`** (an `RgbaArray` that overrides per-splat RGBA, "for baking colour/opacity edits").
  - `SplatEdit`s (SDF-shaped RGBA/XYZ edits, auto-collected from the scene graph when `edits` is null).
  - `objectModifiers` / `worldModifiers` (GPU "dyno" programs; call `updateGenerator()` after changing them).
  - `packedSplats.setSplat(i, …)` + `needsUpdate = true`. This is a CPU→GPU upload, and thousands to tens of thousands of splats per update is "reasonable".
  - `raycast()` against splats: WASM, synchronous, tests every splat, not for per-frame use on millions; `minRaycastOpacity` default 0.2.

  **Confirmed** — [Spark SplatMesh docs](https://sparkjs.dev/docs/splat-mesh/); [npm](https://www.npmjs.com/package/@sparkjsdev/spark); [GitHub](https://github.com/sparkjsdev/spark)
  - The Spark 2.0 post lists recolouring, opacity and SDF clipping as programmable pipeline stages (GLSL or a node graph), and adds streaming of large worlds. **Confirmed** — [World Labs Spark 2.0 blog](https://worldlabs.ai/blog/spark-2.0)
  - SplatEdit SDF types and RGBA blend modes (`SplatEditSdf`, `SplatEditSdfType`, `SplatEditRgbaBlendMode`) appear in a third-party skill file. **Confirmed (third-party)** — [shi3z/sparkjs-skill](https://github.com/shi3z/sparkjs-skill/blob/master/SKILL.md)
  - Licence: MIT. **Unverified (prior knowledge)**
- **KIRI Engine "3DGS Render" Blender add-on**:
  - Edit splats with Blender selections, modifiers, cropping and colour tools.
  - Individual Gaussians are selectable in Edit Mode; sphere/plane selection, deletion and colour correction.
  - Colour grading: brightness, contrast, saturation, hue, curves.
  - v4.0 blog published; sources disagree on whether the current version is 4.1.
  - Apache-2.0 per one guide; the repo says it is moving to community-led maintenance.
  **Confirmed** — [GitHub](https://github.com/Kiri-Innovation/3dgs-render-blender-addon); [KIRI page](https://www.kiriengine.app/3d-tools/3dgs-render); [v4.0 blog](https://www.kiriengine.app/blog/kiri-engine-3DGS%20Render-Blender-v4.0); [Polyvia guide](https://www.polyvia3d.com/guides/gaussian-splatting-blender)
- **Postshot (Jawset)**: the sources describe it only as a (Windows) training tool. No paint or colour editing was found. **Confirmed (absence in sources)** — [Medium 2026 guide](https://medium.com/@Jamesroha/gaussian-splatting-a-complete-student-guide-to-3d-capture-in-2026-1195a6265870)
- **Other tools**: radiancefields.com tracks SuperSplat as a "free WebGPU Gaussian splat editor". **Confirmed** — [radiancefields.com](https://radiancefields.com/platforms/supersplat)

### Inferences
- **mkkellogg GaussianSplats3D** (the project's current viewer, 0.4.7) is not designed for per-splat colour editing. Spark's `splatRgba`, SplatEdit and dyno modifiers make it the natural migration target for live painting in three.js. **Inferred** (the mkkellogg viewer API was not checked this session)
- SuperSplat is MIT and WebGPU. Forking it to add a colour brush on top of its Sphere Brush selection is the fastest route to a "paint" MVP outside three.js. **Inferred**

### Gaps
- Not verified this session:
  - Luma, Polycam, Scaniverse/Niantic, Gracia, Splatviz and the Unity/Unreal plugins.
  - The mkkellogg viewer's per-splat APIs.
- A dedicated search would be needed for each.

---

## 7. What runs live in a browser; objects vs full rooms

### Takeaway
**Live in a browser today:**
- per-Gaussian recolouring (Spark `splatRgba`/`setSplat`, SplatEdit SDF RGBA blends, GPU dyno modifiers)
- depth-picked brush selection (SuperSplat 3.0)
- raycasting to splats (Spark, CPU/WASM)
- image projection onto splats (CS 184 project)

**Offline:** all diffusion-based editing, intrinsic decomposition, segmentation feature training and mesh extraction.

**Objects vs rooms:** the evidence points to most editing methods being demonstrated on objects or small bounded scenes. Rooms add memory, textureless-surface and segmentation-fragmentation problems. No source directly benchmarks *editing* on full rooms.

### Cited findings
- Spark per-splat writes: CPU→GPU re-upload, with "thousands to tens of thousands of splats" per update reasonable. Splat raycast is synchronous WASM over all splats. **Confirmed** — [Spark docs](https://sparkjs.dev/docs/splat-mesh/)
- SuperSplat 3.0's brush depth-picks each stroke point to world space, in the browser on WebGPU. **Confirmed** — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/)
- CS 184 web splat painter: brush recolour and image projection in a browser. **Confirmed** — [GitHub](https://github.com/lionelvlv/cs184splatpainter)
- **Room-scale difficulties** (reconstruction-level, which likely carry over to editing):
  - Textureless indoor regions give incomplete, noisy reconstructions — [GaussianRoom](https://arxiv.org/html/2405.19671)
  - Lifted indoor instance labels are fragmented, with inconsistent boundaries — [OmniIndoor3D](https://arxiv.org/html/2505.20610)
  - Memory: about 11 M Gaussians on a 32 GB GPU — [VastGaussian](https://arxiv.org/pdf/2402.17427)

  **Confirmed**
- Texture-GS is object-centric (per-object UV MLP). The intrinsic method's edits are on *planar* surfaces, and real scenes show albedo leaking into shading. **Confirmed for the intrinsic method** — [project](https://repo-sam.inria.fr/nerphys/intr_decomp_3dgs/); [arXiv 2606.31637](https://arxiv.org/html/2606.31637v1)
- FluSplat and SVGS target sparse-view or object editing. **Confirmed** — [FluSplat](https://arxiv.org/html/2604.20038); [SVGS](https://www.researchgate.net/publication/403307719_SVGS_Single-View_to_3D_Object_Editing_via_Gaussian_Splatting)

### Inferences
**Suggested tiers for a "3D Deep Brush" on a splatfacto scene in three.js:**
- **Cheapest.** Move to Spark.
  - Raycast against a decimated mesh (or the splat) to get the hit point and normal.
  - Select Gaussians within the brush footprint near the front surface.
  - Recolour them as decal colour × (original luminance / mean luminance), a crude shading preservation.
  - Masks: colour / depth / normal-dot thresholds.
  - Flat = screen projection; Tilt = projection along the hit normal.
  - Fully live.
- **Better.** Offline MILo or DN-Splatter/AGS-Mesh mesh + per-Gaussian surface binding.
  - Warp = local exponential map/geodesic UV on the mesh around the click, computed live in JS for a stamp-sized patch.
  - The decal is sampled per Gaussian via its bound UV.
  - The split of each Gaussian's colour into albedo × shading is precomputed, e.g. from Lanvin et al. or by running a 2D intrinsic model on the training views and back-projecting.
- **Best / offline polish.**
  - Densify (split) Gaussians under painted regions, or add a per-Gaussian texture layer (GStex / BBSplat-style) for crisp decals.
  - Optionally run a short splatfacto fine-tune against the edited renders (single-image lifting, as in the TVCG 2026 paper) to clean up edges.
  - Diffusion editors (DGE, EditSplat) only for generative fills.

**Inferred**

Objects, including fabric, will look better than rooms because:
- Gaussians are denser per square centimetre.
- Normals are better.
- Decal-scale detail matches Gaussian scale.

In rooms, large flat sparse Gaussians on walls and floors blur decal edges unless they are split. **Inferred**

### Gaps
- No published benchmark compares any splat editing method on objects vs full rooms. The evidence is indirect (reconstruction papers and method scope).
- WebGPU compute-based splat painting performance (e.g. SuperSplat internals) was not measured or documented in the sources found.
