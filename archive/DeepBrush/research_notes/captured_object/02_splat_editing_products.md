# Splat editing, painting, texturing and relighting products (landscape as of 2026-11-19)

Legend: **[C]** = Confirmed by the cited source (primary where possible). **[I]** = Inferred by me from cited facts. Research done 2026-11-19, web only. The earlier report was skimmed but not relied on. Every item below was re-checked.

## Q1. What does each tool actually support? (version, date, platform, editing, licence, limits)

### Takeaway
No product, as of 2026-11-19, does "Substance 3D Painter for a captured splat". That would mean painting arbitrary colour, stamps or text onto the albedo of a real capture while keeping its shading. Web editors (SuperSplat 3.9, Quick GS Editor, Spark examples) offer selection, grading or tint, and in two cases crude colour painting or camera image projection. Lighting awareness lives almost entirely in offline DCC renderers (Nuke 17.1, Houdini/SideFX Labs, V-Ray 7, Octane 2026, Arnold 7.5, Blender 5.3) and in UE plugins. Of these, only SideFX Labs ships an explicit "de-light to approximate albedo" node. **[I]**

### Cited Findings

**A. Web viewers and editors**

- **PlayCanvas SuperSplat.** Latest is v3.9.2 (19 Nov 2026). v3.9.0 (17 Nov) added GSAF timeline sequences and a mode strip. v3.8.0 (11 Nov) added WebMCP timeline/camera tools, render_view and generator layers. v3.7.0 (26 Oct) added native WebMCP tools and copy/paste for the "colors" panel. No release note mentions paint, brush colour, texture, lighting or segmentation. **[C]** — [GitHub releases](https://github.com/playcanvas/supersplat/releases); [v3.9.0](https://github.com/playcanvas/supersplat/releases/tag/v3.9.0)
- **SuperSplat 3.0** (blog dated 9 Sep 2026; secondary sources say 8 Sep). Rebuilt on WebGPU. Colour edits now apply **per selection**: Tint, Temperature, Saturation, Brightness, Black/White Point, Transparency, with live preview and Apply/Reset. Selection tools are the Sphere Brush (Shift+B, which paints a *selection* onto 3D surfaces and stops at depth discontinuities), a 2D brush, box/sphere/lasso/polygon/flood/eyedropper, Selection Depth and Selection Footprint. **WebGPU is required**: there is a 2.x branch (last v2.32.5) for older browsers. MIT licence. The post does not mention arbitrary colour painting, decals, projection, text, relighting, shadows or segmentation. **[C]** — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/); [CG Channel](https://www.cgchannel.com/2026/09/playcanvas-releases-supersplat-editor-3-0/)
- **SuperSplat derivatives.** **Splatmania** (Design4real, Munich) is "based on" SuperSplat, MIT, WebGPU. It adds deep selection, floater cleanup, a cutting tool, ICP alignment and animatable crop, but no colour painting, projection or relighting. No version or date is given. **[C]** — [Design4real](https://design4real.de/en/splatmania/). SplatEdit.app exists, but its page had no content to verify. **[C: nothing verifiable]** — [splatedit.app](https://www.splatedit.app/)
- **PlayCanvas Engine / Editor (runtime, not an editor UI).** Per-splat colour can be changed in a shader. `gsplatModifyVS` exposes `modifySplatColor(vec3 center, inout vec4 color)` once per splat. `gsplatModifyPS` works per fragment. Varying streams pass data from the vertex to the fragment stage. `setWorkBufferModifier()` customises one component. `gsplatCustomizeVS` was removed in engine v2.16, and the latest API ref seen is v2.21.3. **[C]** — [Custom Shaders](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/custom-shaders/); [Vertex stage](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/custom-shaders/vertex/)
- **PlayCanvas splat relighting (engine feature, 2026 docs).** The `GsplatRelighting` script renders a **proxy mesh** lit by standard lights into a screen-space texture, and a fragment chunk **multiplies** splat colour by it. A `blend` parameter runs from 0 to 1. It supports IBL and shadow-casting directional/omni lights, and the live example uses PCSS. It does **not** de-light: it is a relative multiplier (grey 0.5 proxy albedo with brightness 2). Quality depends on the proxy mesh, and the doc page carries no engine version or date. **[C]** — [PlayCanvas Relighting](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/relighting/)
- **Spark (sparkjsdev, three.js; World Labs).** Latest is **2.4.0 (19 Oct 2026)**. Earlier: 2.3.1 (1 Oct), 2.3.0 (29 Sep), 2.2.0 (11 Sep), 2.1.0 (18 Apr), 2.0.0 (14 Apr 2026; adds LoD and chainable Dyno `objectModifiers`/`worldModifiers`), 0.1.9 (22 Sep 2025, "splat brush painting and brush erasing example") and 0.1.4 (June 2025, renders depth and normal values). A secondary search result gave 2.1.0 as 18 May; the changelog says 18 Apr. **[C]** — [CHANGELOG](https://github.com/sparkjsdev/spark/blob/main/CHANGELOG.md); [Releases](https://github.com/sparkjsdev/spark/releases)
- **Spark `SplatEdit` / `SplatEditSdf`.** SDF shapes: ALL, PLANE, SPHERE, BOX, ELLIPSOID, CYLINDER, CAPSULE, INFINITE_CONE. Blend modes: `MULTIPLY` (default), `SET_RGB`, `ADD_RGBA` (and `DARKEN`, used in the lighting example). Other parameters: `softEdge`, `sdfSmooth` and `displace`. There is no relighting feature; the docs only suggest MULTIPLY/ADD spheres to fake lights. **[C]** — [Spark docs: splat editing](https://sparkjs.dev/docs/splat-editing/)
- **Spark "Splat Painter" example.** A `dyno.dynoBlock` worldModifier tests splat centres inside a cylinder along the pointer ray. It then sets RGB = `brushColor * (lumOld/lumNew)`, which **keeps per-splat luminance but replaces hue**, and skips splats with luminance below 0.1. Other modes are erase (opacity 0) and undo. Strokes are baked into an `RgbaArray`, and export goes to SPZ with `maxSh: 0`, which drops view-dependent colour. A black brush divides by zero. **[C]** — [splat-painter source](https://raw.githubusercontent.com/sparkjsdev/spark/main/examples/splat-painter/index.html); [Spark examples list](https://sparkjs.dev/examples/)
- **Spark "Dynamic Lighting" example.** Point "lights" are `SplatEditSdf` spheres with `ADD_RGBA`, with ambient handled by `DARKEN`. It uses no normals and no shadows. **[C]** — [dynamic-lighting source](https://raw.githubusercontent.com/sparkjsdev/spark/main/examples/dynamic-lighting/index.html)
- **mkkellogg GaussianSplats3D.** The last npm release is 0.4.7, and secondary sources describe it as dormant since about Jan 2025, with users pointed to Spark. There are no editing tools. **[C (secondary)]** — [three.js tutorial](https://masterallarts.pages.dev/learn/threejs-from-zero/s11-10-spark-splat-renderer/); [depscope](https://depscope.dev/pkg/npm/%40mkkellogg/gaussian-splats-3d)
- **Babylon.js 9.0 (blog ~26 Mar 2026).** Splats can be created, modified and downloaded from code (`updateData` takes position, size, orientation and colour). It adds shadow casting by splats, SOG/SPZ support and triangle splatting. The splat material supports `MaterialPluginBase`, and there is a `GaussianSplattingSolidColorMaterialPlugin` (a solid colour per compound part). There is no interactive per-splat editor; a 2024 forum post says per-splat selection is unsupported. **[C]** — [Babylon 9 blog](https://babylonjs.medium.com/welcome-to-babylon-js-9-0-c3edc9ee6428); [RadianceFields](https://radiancefields.com/babylon.js-v9.0-3dgs-gets-shadows-sogs-and-triangle-splatting-support-announced); [Babylon docs](https://doc.babylonjs.com/features/featuresDeepDive/mesh/gaussianSplatting); [forum](https://forum.babylonjs.com/t/editing-gaussian-splats-in-babylonjs/47708)
- **Quick Gaussian Splat Editor (Tijerín Art Studio, itch.io, HTML5).** Rebuilt on **Spark**, per RadianceFields (9 Nov 2026). It has no version number for the rebuild; v13 was 15 Jul 2026. Tools:
  - Brush/Lasso selection and HSV, opacity and scale edits, globally or on a selection.
  - **Project:** camera-projects solid textures or alpha-masked PNGs (files or viewport snapshots) onto splats and bakes them. It is meant for painting out stains, sockets and cracks.
  - Clone stamp, Multiply (hole fill), sculpt, area masks, depth recolour.
  - Pro (Windows, from $8.99) adds a "Reflect Engine" that injects SH from 360° HDRIs, plus TripoSplat image-to-splat.

  The free web edition has no licence or source; Premium is paid. The listing is tagged "AI-assisted code". There is no text tool and no relighting, de-lighting or shadows. **[C]** — [itch.io](https://tijerinart.itch.io/quick-gs-editor); [RadianceFields](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)
- **SplatPaint 1.0 ("Every splat, directed.").** A browser app whose landing page claims "paint, sculpt, relight and animate with 38 stackable FX". Access is a "Founding Alpha" gated by Patreon (handle spenserfx), and Chrome/Edge are recommended. There is no date, price, licence, feature list or tech-stack detail. **[C: claims only; nothing verified]** — [splatpaint.app](https://splatpaint.app/); [alpha.splatpaint.app](https://alpha.splatpaint.app/). The link to Spenser Dickerson (@SpenserFX), who hinted at something "fully procedural" in Oct, is **[I]** — [X](https://x.com/SpenserFX)
- **CS 184 Splat Painter (lionelvlv, student project, Spring 2025).** Built on Viser (the Nerfstudio web visualiser), with a React front end and a Python back end. It has freeform brush selection with recolour, HSV, random recolour, and **image projection onto selected splats**. There is no lighting. The page states no licence or date. **[C]** — [GitHub](https://github.com/lionelvlv/cs184splatpainter)

**B. Desktop and capture apps**

- **Jawset Postshot v1.1 (13 May 2026).**
  - Selection: add/subtract/intersect, lasso and rectangle, max-depth option, image sub-selection.
  - Colour: Photometric Compensation (auto exposure, white point, vignetting) and PLY colour-space metadata.
  - No painting or relighting is mentioned.
  - A later build 1.1.69 (~18 Aug 2026; SPZ v4 write, SH-degree cap) appears only in an aggregator.

  **[C for v1.1; aggregator-only for 1.1.69]** — [Jawset v1.1 notes](https://www.jawset.com/docs/d/Postshot+User+Guide/Release+Notes/v1.1); [RadianceFields platform page](https://radiancefields.com/platforms/postshot)
- **KIRI Engine "3DGS Render" Blender add-on.**
  - Painting arrived in 3.0 (Mar 2025), using Blender vertex-paint brushes plus image-texture painting.
  - v4.0 was announced 28 Oct 2025 (Blender 4.2+, tested on 4.5). For relighting it says to use the "legacy" Edit-mode rendering with Blender's native render.
  - The GitHub repo is GPL-2.0 and now in **community-led maintenance**. It lists "bake lighting into splats" (experimental), real-time relighting (PR #61) and experimental EEVEE shadow proxies (splats cast approximate shadows onto meshes). A Blender 5.3 release is "coming soon".
  - The Superhive listing says Blender 5.1–5.2 and "colour painting".

  **[C]** — [KIRI v4.0 blog](https://www.kiriengine.app/blog/kiri-engine-3DGS%20Render-Blender-v4.0); [GitHub](https://github.com/Kiri-Innovation/3dgs-render-blender-addon); [Superhive](https://superhivemarket.com/products/3dgs-render-by-kiri-engine); 3.0 painting per a search snippet of [CG Channel Mar 2025](https://www.cgchannel.com/2025/03/3dgs-render-3-0-lets-you-paint-3d-gaussian-splats-in-blender/) (page returned 403, so **[C via snippet]**)
- **Blender 5.3 native splats (dev blog 30 Oct 2026; 5.3 in beta).**
  - Imports PLY, SPZ and USD as a Pointcloud type, with attributes `radiance:base` and `radiance:sh`, and colour settable via Geometry Nodes.
  - EEVEE uses billboards with dithered alpha. Cycles path-traces them, with reflections and indirect light.
  - **Relighting is possible by editing the material in the Shader Editor**, using a normal from the smallest scale axis, but it is "early stage". Albedo extraction is only mentioned as future work.
  - Editing via point-cloud tools is "clunky".

  **[C]** — [Blender dev blog](https://code.blender.org/2026/10/splatting-the-gaussians-into-blender/)
- **Gaussian Splat Patch (Tim Fennell, GPL-3.0, Blender 5.3; 3 Oct 2026).** Seven brushes: Erase, Select, Clone (normal-aligned and SH-aware), Heal, Spot Heal, Bridge (hole fill) and Restore. It has no colour paint or projection, and strokes have no undo. **[C]** — [RadianceFields](https://radiancefields.com/gaussian-splat-patch-brings-clone-stamp-and-healing-brushes-to-gaussian-splats-in-blender)
- **Splat Repair 0.1.0 (Nicolas Drum, Apache-2.0).** Windows-only. A repair brush reconstructs geometry, colour and SH under painted areas. Deep Fill needs an NVIDIA GPU/CUDA, and there is a Clone Stamp. The date is not captured. **[C]** — [RadianceFields](https://radiancefields.com/splat-repair-brings-a-repair-brush-to-gaussian-splats)
- **LichtFeld Studio (open-source desktop trainer/editor).** v0.5.4 (9 Oct 2026) improved brushes, crop boxes, depth filters, scene tree and undo/redo, and added `.licht` projects. v0.5.4.2 (1 Nov 2026) is a security patch with a CLI crop box. It also has a node editor and MCP. Its brushes are for selection, not colour. **[C (mostly secondary)]** — [lichtfeld.io v0.5.4](https://lichtfeld.io/blog/release-lichtfeld-studio-v0-5-4/); [RadianceFields](https://radiancefields.com/lichtfeld-studio-0.5.4-adds-licht-projects-normal-guided-training-and-gallery-publishing)
- **Spirula Studio v2026.9.24 (GPL-3.0, Vulkan/CUDA; 24 Sep 2026).** Adds editing of 3DGS, sparse reconstructions and meshes, plus mask refinement and an MCP server. No colour, paint or relighting is described. **[C]** — [RadianceFields](https://radiancefields.com/spirula-studio-v2026.9.24-adds-editing-and-an-mcp-server)
- **Splatshop (Schütz et al., HPG 2025 / CGF 44(8)).** Desktop and VR editor, open source on GitHub. Selection, deletion, **painting (hue-brushing)** and transform, with undo/redo. Handles up to 100M splats, and VR runs at about 90 fps up to ~10M. Painting overwrites hue and is not lighting-aware. **[C]** — [TU Wien](https://www.cg.tuwien.ac.at/research/publications/2025/schuetz-2025-splatshop/); [HPG slides](https://highperformancegraphics.org/untracked/2025/presentations/Pa4b_1_splatshop_hpg.pdf); [GitHub](https://github.com/m-schuetz/Splatshop)
- **Polycam / Scaniverse / Luma.** Secondary 2026 roundups list only crop, scale and "adjustments" before export for Polycam and Scaniverse. Luma reportedly retired Flythroughs at the start of 2026 to focus on AI video. **[C (secondary only)]** — [polyvia3d](https://www.polyvia3d.com/guides/gaussian-splatting-tools-comparison); [realhorizons](https://realhorizons.ai/blog/gaussian-splatting-software/)
- **Niantic Spatial relighting (blog 18 Sep 2026).** A **beta for selected design partners**, "not a self-service API". It renders physically based sky/sun onto the aligned mesh, bakes shadows and AO via PRT, and transfers the result into **per-Gaussian SH coefficients**. There is no de-lighting and no manual painting. Indoor scenes and glass "need more validation". **[C]** — [Niantic Spatial](https://www.nianticspatial.com/blog/introducing-gaussian-splat-relighting)

**C. Unity and Unreal**

- **Aras Pranckevičius UnityGaussianSplatting.** **v2.0.0 removed all splat editing and cutout tools**, including "Export modified PLY", and points users to SuperSplat. The 2.0.0 date was not captured. Earlier versions (0.6–1.x) had selection, delete and merge tools. **[C (RadianceFields)]** — [RadianceFields 2.0.0](https://radiancefields.com/unity-gaussian-splatting-2-0-0-loads-ply-and-spz-directly)
- **Unreal Engine.** No first-party splat support in 5.7 or 5.8, per secondary guides; Epic's 5.8 release notes were not checked directly. **[C (secondary)]** — [strayspark](https://www.strayspark.studio/blog/gaussian-splatting-unreal-engine-5-capture-to-game-pipeline); [Epic forum](https://forums.unrealengine.com/t/official-support-for-gaussian-splat-rendering/1767323)
- **WallGS Pro (Fab, 7 Oct 2026; $119.99, base WallGS $49.99; UE 5.4–5.8).** Relighting for 3DGS and 4DGS with auto-generated normals and a blend between captured and scene lighting. A proxy mesh can drive lighting with optional shadows, and splats appear in Lumen reflections. Its only editing is culling volumes, with no colour editing. **[C]** — [RadianceFields](https://radiancefields.com/wallgs-pro-brings-gaussian-splat-relighting-to-unreal-engine-5)
- **XGRIDS LCC 3DGS Unreal Plugin (docs v3.3.1; UE 5.1–5.8; Free plus Pro, Pro "limited time free").** Basic relighting; Pro adds proxy-mesh relighting and self-shadowing. It has exposure, **colour-correction regions**, clipping, elevation colouring and OCIO/ACES (Pro). It is Windows only and the source names no open-source licence. **[C]** — [GitHub](https://github.com/xgrids/LCC-3DGS-Unreal-Plugin)
- **Volinga Plugin / Plugin Pro (UE 5.3+; Windows only).**
  - Base edition: "additive lighting", where splats respond to scene lights but keep their baked capture lighting.
  - Pro: **proxy-mesh relighting** with shadows and material response, plus 3DGS colour-grading tools, 16-bit HDR and OCIO/ACES.
  - 4DGS playback in UE 5.8 since Jul/Aug 2026.
  - **Sales end 1 Dec 2026**, as the technology moves to Arquimea AI.

  No painting. **[C]** — [Volinga plugin page](https://www.volinga.ai/plugin.html); [CG Channel Aug 2026](https://www.cgchannel.com/2026/08/volinga-plugin-pro-lets-you-relight-4dgs-data-inside-unreal-engine/); [VP Land](https://www.vp-land.com/stories/volinga-ends-plugin-and-suite-license-sales-december-1-as-its-gaussian-splatting-tech-move)
- **XVERSE XScene (free, open source, UE 5.1–5.5 per one guide).** Only listed by a secondary source; editing features were not verified. **[C (secondary)]** — [strayspark](https://www.strayspark.studio/blog/gaussian-splatting-unreal-engine-5-capture-to-game-pipeline)

**D. VFX and DCC**

- **Foundry Nuke 17.1 (17.1v1, ~Aug 2026).** The SplatRender option "Enable Relighting" applies scene lights (Direct, Point, Spot, plus USD disk/distant/sphere lights) **with shadows** to splats, and offers multi-sample relighting in Deep. Foundry calls it "basic relighting". No splat painting was found. **[C]** — [Foundry docs](https://learn.foundry.com/nuke/17.1/content/comp_environment/splats/relighting_splats.html); [Release notes](https://learn.foundry.com/nuke/17.1/content/release_notes/17.1/nuke_17.1v1_releasenotes.html); [CG Channel](https://www.cgchannel.com/2026/08/foundry-releases-nuke-17-1/)
- **SideFX Labs (Aug 2026 Labs release; prototypes July; announced with Houdini 22 in June).** Three nodes, and the only shipping de-lighting tool found:
  - **Relight GSplats** (LOP): USD lights, PBR shading, IBL, optional shadows, and a blend with the original look.
  - **Delight GSplats** (SOP): removes baked lighting to recover "**approximate diffuse albedo**".
  - **Normals from GSplats** (SOP).

  Labs is free. No recolour or paint nodes. **[C (Splats News)]** — [splats.com](https://www.splats.com/2026/08/11/houdini-splat-relighting-nodes)
- **CG Nomads GSOPs 3.0.0 (17 Aug 2026; Houdini 20.5–22).** Bake, decimate and relight nodes. "Gaussian Splats Relight" (Early Access) relights splats using other splats as emitters, and "Relight IBL" outputs irradiance and environment splats. There is no OpenGL flipbook in Houdini 22. Earlier GSOPs versions had Houdini-native attribute editing, so arbitrary procedural colour is possible via VEX **[I]**. **[C]** — [RadianceFields](https://radiancefields.com/cg-nomads-adds-houdini-22-support-and-gaussian-splat-baking-in-gsops-3.0.0); [GSOPs wiki](https://github.com/cgnomads/GSOPs/wiki/Early-Access-Content)
- **OTOY Octane 2026 (2026.1 through 2026.4).**
  - Natively loads, shades and relights splats with spectral path tracing. Splats show in reflections and refraction, and they cast shadows onto geometry and on themselves.
  - **Splats cannot receive shadows from regular geometry.**
  - 2026.2 fixed light leaks, and 2026.4 added SPZ v4.
  - The 2027 "neural rendering" mode is a preview only.

  **[C]** — [Octane docs](https://docs.otoy.com/standaloneSE/GaussianSplat.html); [RadianceFields](https://radiancefields.com/octanerender-2026-released-and-2027-roadmap-announced)
- **Chaos V-Ray 7.** Update 3 added splat relighting. V-Ray 7.4 for Maya (~10 Jul 2026) added relighting controls and GPU clipping, and V-Ray 7 update 4 for Houdini added relighting. Shadow *receiving* status is unclear and conflicting. **[C]** — [CG Channel Jul 2026](https://www.cgchannel.com/2026/07/chaos-releases-v-ray-7-4-for-maya/); [RadianceFields](https://radiancefields.com/v-ray-7.4-for-maya-adds-gaussian-splat-relighting); [Jon Peddie](https://www.jonpeddie.com/news/relight-gaussian-splats-with-v-ray-7-update-4/)
- **Autodesk.**
  - **Arnold 7.5.2 (18 Jun 2026)** renders and relights PLY splats; its built-in splat shader's diffuse lobe gives path-traced relighting.
  - **MtoA 5.6.4** lets *any* Arnold shader (aiStandardSurface, toon) be assigned to a splat. How textures map onto splats is undocumented.
  - **3ds Max 2027.2 (~22–23 Jul 2026)** makes splats a native, editable object type. "2026.2" in one headline is a typo. Features:
    - Select points with similar colour values and **modify their colours**, with the change visible at render time.
    - Convert a splat to an Editable Point object that exposes its attributes, including colour.
    - A Point Select modifier lets later modifiers act on a selection only.
    - **3ds Max 2027.3** adds Point Split, delete points by selection or colour, segmentation on import, and splats drawn in the viewport with their true colours (2027.2 previewed them in ActiveShade).

    No brush painting or projection is described. **[C]** — [Digital Production](https://digitalproduction.com/2026/07/23/3ds-max-2027-2-adds-editable-splats/); [RadianceFields](https://radiancefields.com/autodesk-makes-3d-gaussian-splats-an-editable-native-object-type-in-3ds-max-2027.2); [iToo blog](https://www.itoosoft.com/blog/3ds-max-20272-introduces-native-gaussian-splats-and-a-new-point-based-workflow); [Maverickframe on 2027.3](https://maverickframe.com/blog/3ds-max-latest-version/)
  - Maya 2027.2 (22 Jul 2026) has no native splat tools.

  **[C]** — [RadianceFields MtoA](https://radiancefields.com/arnold-for-maya-5-6-4-puts-any-shader-on-gaussian-splats); [CG Channel 3ds Max (snippet)](https://www.cgchannel.com/2026/07/autodesk-releases-3ds-max-2026-2-with-editable-gaussian-splats/); [CG Channel Maya](https://www.cgchannel.com/2026/07/maya-2027-2-lets-you-train-your-own-ai-animation-models/)

**E. World and scene apps**

- **World Labs Marble** (GA 12 Nov 2025; commercial launch early 2026 per secondary sources).
  - **Editing is AI-native and on *generated* worlds**: remove or swap objects, restyle (e.g., "make counters black granite"), expand a region.
  - **Chisel** is an experimental coarse-layout mode (boxes, planes, imported assets plus a prompt).
  - The blog does not say users can edit their own captured splats.
  - PLY splat export is free.
  - An unverified report says World Labs agreed to join AMD on 28 Sep 2026; it has no corroboration.

  **[C]** — [World Labs blog](https://worldlabs.ai/blog/marble-world-model); [The Batch](https://www.deeplearning.ai/the-batch/world-labs-makes-its-marble-generative-world-model-public-adds-chisel-editing-tool); [hokai (unverified AMD)](https://hokai.io/hub/tools/marble)
- **Meta Horizon Hyperscape, Varjo Teleport, Gracia.** All are capture, streaming or viewing products. Teleport added a drone "Autopilot" pipeline and a PLY export plus API. None has documented colour editing. **[C (absence)]** — [UploadVR Hyperscape](https://www.uploadvr.com/meta-horizon-hyperscape-photorealistic-scene-capture-quest-3/); [RadianceFields Teleport](https://radiancefields.com/varjo-teleport-launches-automated-drone-to-splat-pipeline)

**F. Research tools (not products)**

- **SplatPainter (Zheng, Tan, Zhang, Wang, Guibas, Wetzstein, Wang Yifan; Stanford plus Adobe; ECCV 2026; arXiv 2512.05354).**
  - A feed-forward model with test-time training that updates 3DGS from a few edited 2D views "at interactive speeds".
  - Edits shown: local paint-over, graffiti, consistent global recolouring, **relighting** and super-resolution.
  - All examples are single objects/characters (some generated with Trellis). No code was found.

  **[C]** — [Project page](https://y-zheng18.github.io/SplatPainter/); [ECCV poster](https://eccv.ecva.net/virtual/2026/poster/4992)
- **ArtisanGS (NVIDIA plus U. Toronto; arXiv 2602.10173, 10 Feb 2026).** Interactive selection and segmentation: SAM clicks, painting or boxes are propagated across views with Cutie, then a per-Gaussian feature is fitted and thresholded. A demo does localised edits via video-diffusion inpainting. It is research, not a product. **[C]** — [arXiv](https://arxiv.org/abs/2602.10173); [NVIDIA project](https://research.nvidia.com/labs/sil/projects/ArtisanGS/)
- **"Painting with 3D Gaussian Splat Brushes" (U. Toronto plus NVIDIA, SIGGRAPH 2025; Real-Time Live! demo).** Artists paint with brushes made from chunks of *captured* splat scenes, so strokes add new splats rather than recolouring existing ones. No public code repository was found; NVIDIA's vk_gaussian_splatting is an unrelated renderer. **[C]** — [project page](https://splatpainting.github.io); [ACM DL](https://dl.acm.org/doi/full/10.1145/3721238.3730724); [SIGGRAPH blog Feb 2026](https://blog.siggraph.org/2026/02/painting-with-reality.html/)

### Inferences
- The "3D Deep Brush" niche is open: no product combines (a) arbitrary-colour or stamp/text brushes, (b) on a real captured splat, (c) shading-preserving albedo edits, (d) in a browser. **[I]**
- The industry pattern for "lighting-aware splats" in 2026 is **proxy-mesh or estimated-normal relighting as a multiplier** (PlayCanvas, Niantic, WallGS, XGRIDS, KIRI). Only SideFX Labs (approximate albedo) and SplatPainter (research) touch de-lighting. **[I]**

### Gaps
- No primary release date found for Unity Gaussian Splatting 2.0.0, Splat Repair 0.1.0 or Splatmania.
- The Luma AI Unreal plugin was not re-verified, and Luma reportedly deprioritised splats in 2026.
- SplatPaint's actual feature set, licence and tech stack are unverifiable (gated alpha, landing-page claims only).
- XScene and the Luma UE plugin were not verified individually for editing or colour features.
- V-Ray shadow receiving on splats is unclear (sources conflict).
- Meta Hyperscape and Gracia editing: no source found.

## Q2. Which tools allow arbitrary brush painting (any colour or texture) on splats, not just selection plus tint?

### Takeaway
Only a handful of tools allow it, and all are crude "overwrite hue" painters. None separates albedo from shading:
- Spark's Splat Painter example (web; keeps luminance, replaces hue).
- Splatshop (desktop/VR hue-brushing).
- KIRI 3DGS Render (Blender vertex-paint).
- CS 184 Splat Painter (Viser web).
- SplatPaint (claims painting; unverified).
- Quick GS Editor (HSV, clone stamp and projection rather than a free colour brush).

SuperSplat, Postshot, LichtFeld, Splatmania and Blender's Gaussian Splat Patch have brush *selection* or clone/heal only. **[I]**

### Cited Findings
- Spark Splat Painter: brush RGB = `brushColor * (lumOld/lumNew)`, with erase and undo, baked to an RgbaArray and exported to SPZ with SH stripped. **[C]** — [source](https://raw.githubusercontent.com/sparkjsdev/spark/main/examples/splat-painter/index.html); added in Spark 0.1.9 (22 Sep 2025) — [CHANGELOG](https://github.com/sparkjsdev/spark/blob/main/CHANGELOG.md)
- Splatshop supports painting (hue-brushing) with undo/redo on up to 100M splats. **[C]** — [HPG slides](https://highperformancegraphics.org/untracked/2025/presentations/Pa4b_1_splatshop_hpg.pdf)
- KIRI 3DGS Render painting uses Blender vertex-paint brushes (since 3.0, Mar 2025) and has "Reset Paint". **[C via snippet]** — [CG Channel](https://www.cgchannel.com/2025/03/3dgs-render-3-0-lets-you-paint-3d-gaussian-splats-in-blender/); [Superhive](https://superhivemarket.com/products/3dgs-render-by-kiri-engine)
- CS 184 Splat Painter: freeform brush select then recolour, HSV, random recolour. **[C]** — [GitHub](https://github.com/lionelvlv/cs184splatpainter)
- SuperSplat 3.0's Sphere Brush "paints a selection", and colour is graded per selection. **[C]** — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/)
- Gaussian Splat Patch: clone, heal and bridge only, with no colour paint. **[C]** — [RadianceFields](https://radiancefields.com/gaussian-splat-patch-brings-clone-stamp-and-healing-brushes-to-gaussian-splats-in-blender)
- SplatPainter (research) does local paint-over and graffiti via 2D edits plus test-time training. **[C]** — [project](https://y-zheng18.github.io/SplatPainter/)

### Inferences
- Spark's luminance-preserving brush is the closest shipping analogue to "paint keeps the shading". But it keeps the *captured* luminance including albedo darkness, so dark-to-light recolouring fails. It is effectively a hue swap, not an albedo edit. **[I]**

### Gaps
- Whether SplatPaint's "painting" is arbitrary colour, procedural FX, or lighting-aware: unknown.

## Q3. Which can project an image, decal or text onto splats?

### Takeaway
Two tools do camera-projection of images onto splats:
- Quick GS Editor (web, now on Spark; projection is baked).
- The CS 184 Splat Painter (Viser).

Arnold/MtoA can assign arbitrary shaders to splats, which in principle allows textures, but how textures map onto splats is undocumented. No tool offers text, surface-following decals or curvature-warped stamps. **[I]**

### Cited Findings
- Quick GS Editor "Project" camera-projects solid textures or alpha-masked images from files or viewport snapshots and bakes them onto splats. **[C]** — [itch.io](https://tijerinart.itch.io/quick-gs-editor); [RadianceFields](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)
- CS 184 Splat Painter maps an uploaded image onto selected splats. **[C]** — [GitHub](https://github.com/lionelvlv/cs184splatpainter)
- KIRI 3DGS Render 3.0 added image-texture painting (per search snippet of CG Channel; the page itself returned 403). **[C via snippet]** — [CG Channel](https://www.cgchannel.com/2025/03/3dgs-render-3-0-lets-you-paint-3d-gaussian-splats-in-blender/)
- MtoA 5.6.4: any Arnold shader on a splat; texture mapping is not explained. **[C]** — [RadianceFields](https://radiancefields.com/arnold-for-maya-5-6-4-puts-any-shader-on-gaussian-splats)
- No text tool was found in any product searched (SuperSplat, Spark, Quick GS, Postshot, KIRI, Blender, Nuke, Houdini). **[C (absence across fetched sources)]**

### Inferences
- Splat projection is limited by Gaussian footprint size: one colour per splat means decals blur on large splats. A 3D Deep Brush likely needs densification or a per-fragment texture lookup, e.g. a PlayCanvas `gsplatModifyPS` chunk or a Spark custom GLSL, rather than per-splat RGB writes. **[I]**

### Gaps
- No source on decal or text projection with surface-normal/curvature warping on splats in any product.

## Q4. Which have any lighting awareness (relighting, de-lighting, keeping shading when recolouring)?

### Takeaway
Plenty of tools can relight. **De-lighting to albedo** is shipped only by SideFX Labs "Delight GSplats" (approximate). **Shading-preserving recolouring** exists only in crude form:
- Spark's luminance-preserving brush.
- SuperSplat and Spark MULTIPLY tints, which keep relative shading only for tint-like edits.

Browser-side relighting exists in the PlayCanvas engine (proxy-mesh multiplier with shadows) and Babylon 9 (splats cast shadows). **[I]**

### Cited Findings
- **Offline / DCC relighting:**
  - Nuke 17.1 (lights plus shadows, "basic") — [Foundry](https://learn.foundry.com/nuke/17.1/content/comp_environment/splats/relighting_splats.html)
  - SideFX Labs Relight/Delight/Normals (Aug 2026) — [splats.com](https://www.splats.com/2026/08/11/houdini-splat-relighting-nodes)
  - GSOPs 3.0 relight (Early Access) — [RadianceFields](https://radiancefields.com/cg-nomads-adds-houdini-22-support-and-gaussian-splat-baking-in-gsops-3.0.0)
  - Octane 2026 (splats cannot receive shadows from geometry) — [Octane docs](https://docs.otoy.com/standaloneSE/GaussianSplat.html)
  - V-Ray 7 u3/u4 — [RadianceFields](https://radiancefields.com/v-ray-7.4-for-maya-adds-gaussian-splat-relighting)
  - Arnold 7.5.2 — [RadianceFields](https://radiancefields.com/arnold-for-maya-5-6-4-puts-any-shader-on-gaussian-splats)
  - Blender 5.3 Shader Editor (early; albedo extraction future) — [Blender blog](https://code.blender.org/2026/10/splatting-the-gaussians-into-blender/)

  **[C]**
- **Real-time engine relighting:**
  - WallGS Pro (UE; proxy-mesh lighting plus shadows, blend) — [RadianceFields](https://radiancefields.com/wallgs-pro-brings-gaussian-splat-relighting-to-unreal-engine-5)
  - XGRIDS LCC (UE; proxy-mesh relighting and self-shadowing, Pro) — [GitHub](https://github.com/xgrids/LCC-3DGS-Unreal-Plugin)
  - KIRI (Blender; experimental bake lighting and shadow proxies) — [GitHub](https://github.com/Kiri-Innovation/3dgs-render-blender-addon)
  - Niantic (partner beta; PRT into SH) — [Niantic](https://www.nianticspatial.com/blog/introducing-gaussian-splat-relighting)

  **[C]**
- **Browser:**
  - PlayCanvas `GsplatRelighting`: proxy mesh plus standard lights and shadows, applied as a screen-space multiply on splat colour. It does not de-light. **[C]** — [PlayCanvas docs](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/relighting/)
  - Babylon 9: splats cast shadows. **[C]** — [RadianceFields](https://radiancefields.com/babylon.js-v9.0-3dgs-gets-shadows-sogs-and-triangle-splatting-support-announced)
  - Spark "lighting" is additive and darken SDF blobs, with no normals or shadows. **[C]** — [source](https://raw.githubusercontent.com/sparkjsdev/spark/main/examples/dynamic-lighting/index.html)
  - Quick GS Pro's Reflect Engine injects SH from HDRIs (Windows Pro edition). **[C]** — [RadianceFields](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)
- **De-lighting:** SideFX Labs Delight GSplats gives "approximate diffuse albedo". **[C]** — [splats.com](https://www.splats.com/2026/08/11/houdini-splat-relighting-nodes). Blender lists albedo extraction only as possible future work. **[C]** — [Blender blog](https://code.blender.org/2026/10/splatting-the-gaussians-into-blender/)
- **Research:** SplatPainter shows relighting and consistent recolouring via 2D edits plus TTT, on objects only. **[C]** — [project](https://y-zheng18.github.io/SplatPainter/)

### Inferences
- The SideFX Labs Delight GSplats node is a possible offline precompute step for per-Gaussian albedo (Houdini Apprentice/Education licence) if its quality holds on indoor objects. This is untested. **[I]**
- PlayCanvas's relighting design (render proxy-mesh shading to a screen texture, then multiply in `gsplatModifyPS`) is structurally the same compositing a 3D Deep Brush needs (albedo × shading), so it is a ready template. **[I]**

### Gaps
- No technical detail or quality evaluation of SideFX's Delight GSplats algorithm was found.
- No product preserves *cast shadows* when recolouring a captured splat.

## Q5. Which can run or be embedded in a browser?

### Takeaway
Browser-capable options:
- **Embeddable engines with per-splat colour hooks:**
  - Spark 2.4.0: three.js, WebGL2, MIT, Dyno modifiers, painter example.
  - PlayCanvas Engine: WebGL/WebGPU, MIT, shader chunks plus relighting script.
  - Babylon.js 9: material plugins, splats cast shadows.
- **Browser editor apps:**
  - SuperSplat 3.9: WebGPU-only, MIT, but an app rather than a library.
  - Splatmania: a SuperSplat derivative.
  - Quick GS Editor: Spark-based, closed source.
  - SplatPaint: gated alpha.
  - CS 184 Splat Painter: Viser, Python back end.

GaussianSplats3D is dormant. **[I]**

### Cited Findings
- Spark: open-source three.js renderer by World Labs. 2.4.0 is dated 19 Oct 2026. **[C]** — [CHANGELOG](https://github.com/sparkjsdev/spark/blob/main/CHANGELOG.md); [RadianceFields](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)
- SuperSplat 3.x requires WebGPU and is MIT. **[C]** — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/)
- PlayCanvas shader chunks and relighting. **[C]** — [Custom shaders](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/custom-shaders/); [Relighting](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/relighting/)
- Babylon 9 programmatic splat data and material plugins. **[C]** — [Babylon docs](https://doc.babylonjs.com/features/featuresDeepDive/mesh/gaussianSplatting)
- Quick GS Editor runs free in the browser and is rebuilt on Spark. **[C]** — [RadianceFields](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)

### Inferences
- The user's stack is three.js-class, so Spark is the most natural host: the same scene graph, a `dyno` per-splat modifier pipeline, a ready raycaster and brush example, and MIT licence. PlayCanvas is the alternative if built-in proxy-mesh relighting with real shadow maps matters more than staying in three.js. **[I]**

### Gaps
- Spark has no documented per-fragment (intra-splat) texture hook comparable to PlayCanvas `gsplatModifyPS`. Its GLSL example exists, but its scope was not verified.

## Q6. Which would be the best base or host for a custom 3D Deep Brush?

### Takeaway
Build, don't buy. Recommended split:
- **Host renderer:** Spark 2.4 (three.js, MIT). Use its Dyno world-modifier to recompute colour = edited_albedo × stored_shading per splat, reusing the Splat Painter example's raycast-cylinder brush and RgbaArray baking.
- **Alternative host:** PlayCanvas Engine, for its proxy-mesh relighting and shadow pipeline plus per-fragment chunks.
- **Offline precompute candidates:** SideFX Labs Delight GSplats (approximate albedo) and Normals from GSplats, or the research intrinsic pipelines covered elsewhere.
- **Not suitable as a base:** SuperSplat (an app, WebGPU-only, selection plus grading) is useful as a cleanup and cropping tool before precompute. Marble, Hyperscape, Teleport, Postshot and the DCC renderers are not suitable bases.

**[I]**

### Cited Findings
- Spark's Dyno modifiers (`objectModifiers` and `worldModifiers`, 2.0.0) and the painter example's luminance-preserving brush. **[C]** — [CHANGELOG](https://github.com/sparkjsdev/spark/blob/main/CHANGELOG.md); [painter source](https://raw.githubusercontent.com/sparkjsdev/spark/main/examples/splat-painter/index.html)
- Quick GS Editor's move to Spark is evidence of Spark being used as an editor base by a third party. **[C]** — [RadianceFields](https://radiancefields.com/tijerin-art-studio-rebuilds-quick-gs-editor-on-spark)
- PlayCanvas `gsplatModifyVS`/`gsplatModifyPS`, varyings and the relighting script. **[C]** — [PlayCanvas docs](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/custom-shaders/)
- SideFX Labs Delight GSplats and Normals from GSplats. **[C]** — [splats.com](https://www.splats.com/2026/08/11/houdini-splat-relighting-nodes)
- SuperSplat WebMCP tools (v3.7.0, 26 Oct 2026) let an agent inspect, select, edit and export splats. This is relevant for scripted cleanup. **[C]** — [GitHub releases](https://github.com/playcanvas/supersplat/releases)

### Inferences
- The novelty claim for the class project is defensible on these grounds. Existing tools either paint hue without shading separation (Spark example, Splatshop, KIRI), project images without lighting (Quick GS, CS 184), or relight without painting (Nuke, Houdini, PlayCanvas, UE plugins). None does Flat/Tilt/Warp stamps, text, or shading-preserving albedo painting on a captured object-in-context. **[I]**
- Highest-risk unknown: SplatPaint 1.0 (gated alpha, "paint, sculpt, relight"). Request alpha access or watch for its feature list before claiming novelty. **[I]**

### Gaps
- No hands-on test of any tool. Feature claims for SplatPaint and SplatEdit.app remain unverified.
