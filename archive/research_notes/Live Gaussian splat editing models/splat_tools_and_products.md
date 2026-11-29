# Tools and products for live / interactive Gaussian splat editing (state as of 2026-11-27)

Scope: tools you can view and edit splats in, the kind of "live change" each one supports, AI-driven editing, and how easy each is to hook into a browser- or Python-based decision model. Research ran 2026-11-27 with about 17 web searches and fetches. Dates come from the cited pages. Some aggregator dates (radiancefields.com) are inconsistent; those cases are flagged.

Project context: the team's viewer uses three.js + `gaussian-splats-3d` 0.4.7 (mkkellogg). The graffiti app uses Firebase multiplayer.

---

## Q1. Which tools support programmatic, real-time per-Gaussian edits (move/delete/recolour/animate subsets) that a model could drive via API?

### Takeaway
Two open-source web stacks expose real per-splat, per-frame GPU edit hooks today:
- **Spark** (World Labs, three.js): `SplatEdit`/SDF edits, programmable "dyno" shader graphs, multiple `SplatMesh`es, skinning.
- **PlayCanvas Engine**: `gsplatModifyVS`/`gsplatModifyPS` shader chunks, per-component work-buffer modifiers, the beta `GSplatProcessor`.

**SuperSplat 3.7+** (built on PlayCanvas) adds 24 agent-callable tools, among them select-by-region, delete, hide, transform and recolour. It is the most "API-ready" editor. The mkkellogg `gaussian-splats-3d` library the team uses is dormant, and its own README points users to Spark.

### Cited Findings

**Spark (World Labs), three.js renderer.** https://sparkjs.dev , https://github.com/sparkjsdev/spark
- **Architecture:** `SparkRenderer` gathers splats from every `SplatMesh` in the three.js scene graph and draws them in one instanced call. — [Spark System Design](https://sparkjs.dev/docs/system-design/)
- **SplatGenerator:** a `THREE.Object3D` that maps splat index to a Gsplat through a dyno shader-graph function. It can compute center, scales, quaternion and rgba, and can animate them over time. — [Spark System Design](https://sparkjs.dev/docs/system-design/)
- **`SplatEdit`:** supports colour editing and perturbations. **`SplatSkinning`:** dual-quaternion skeletal animation. **dyno:** a JS→GLSL shader-graph system. — [Spark System Design](https://sparkjs.dev/docs/system-design/)
- **Spark 2.0** (World Labs blog dated 2026-04-14):
  - Continuous LoD streaming from `.RAD` files, with a splat budget of 500K–2.5M depending on device.
  - Several splat objects sorted together in one scene.
  - Animation, including 4DGS and interpolation between frames.
  - A per-object programmable GPU pipeline (GLSL or node graph) that can recolour, change opacity and do SDF-based clipping.
  - Built on three.js, renders through WebGL2, and runs in VR. Developed alongside Marble.
  - [World Labs, "Spark 2.0"](https://worldlabs.ai/blog/spark-2.0)
- **Current version** is 2.1 (2.1.0 on npm). — [Spark landing](https://sparkjs-landing.vercel.app/); [jsDelivr @sparkjsdev/spark@2.1.0](https://cdn.jsdelivr.net/npm/@sparkjsdev/spark@2.1.0/dist/types/OldSparkRenderer.d.ts)
- **SDF edit shapes:** sphere, box, plane, ellipsoid, cylinder, capsule and cone. This comes from a community Claude Code skill that documents Spark's API. The same skill covers SparkRenderer, SplatMesh, SDF editing, LoD streaming, dyno shaders and "117+ stdlib functions". — [shi3z/sparkjs-skill](https://github.com/shi3z/sparkjs-skill); [X post](https://x.com/shi3z/status/2044202378140995643)
- **Limitation:** an SDF edit is evaluated at each splat's center, not per fragment. A community project (splatcarve) is experimenting with per-fragment SDF evaluation through three.js `onBeforeCompile`. — [splatcarve](https://github.com/stevekwon211/splatcarve)
- **Community example:** Gausseous, a browser splat "manipulator and animator", runs on Spark 2.1.0. It uses dyno blocks as object modifiers and per-splat SDF masks for cut, crop and colourize. — [quixbrics/gausseous](https://github.com/quixbrics/gausseous)
- **Migration path:** the mkkellogg GaussianSplats3D README recommends Spark as an alternative under active development. A secondary tutorial calls GaussianSplats3D "dormant", with its last release in January 2025 (not independently verified). — [GaussianSplats3D README](https://raw.githubusercontent.com/mkkellogg/GaussianSplats3D/main/README.md); [Three.js From Zero s11-10](https://masterallarts.pages.dev/learn/threejs-from-zero/s11-10-spark-splat-renderer/)

**PlayCanvas Engine (open source, JS/TS, WebGL2 + WebGPU).** https://github.com/playcanvas/engine
- **Shader-chunk overrides:** custom splat shaders work by overriding chunks on the scene-wide `app.scene.gsplat.material`. — [PlayCanvas Custom Shaders](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/custom-shaders/)
- **Per-splat hooks:**
  - `gsplatModifyVS` runs once per splat and can change position, rotation, scale, colour and opacity.
  - `gsplatModifyPS` runs per covered pixel.
  - `GSplatVaryings` passes custom per-splat values from the vertex chunk to the fragment chunk.
  - [Vertex Stage](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/custom-shaders/vertex/); [Varying Streams](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/custom-shaders/varyings/); [GSplatVaryings API](https://api.playcanvas.com/engine/classes/GSplatVaryings.html)
- **Per-component work-buffer modifier:** `setWorkBufferModifier()`. — [Splat Processing](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/unified-rendering/splat-processing)
- **`GSplatProcessor`:** a GPU tool that marks, selects or transforms splat data. It is beta and needs unified rendering mode. — [GSplatProcessor API](https://api.playcanvas.com/engine/classes/GSplatProcessor.html)
- **Version churn:** API references exist for v2.18.1, v2.21.x and v2.24.0, and names and pages have moved between versions. — [GSplatProcessor API](https://api.playcanvas.com/engine/classes/GSplatProcessor.html); [GSplatParams](https://api.playcanvas.com/engine/classes/GSplatParams.html)

**SuperSplat Editor (PlayCanvas; MIT; browser).** https://superspl.at , https://github.com/playcanvas/supersplat
- **3.0.0 (2026-09-08):** rebuilt on WebGPU, and WebGPU-only from then on. The 2.x WebGL2 line (last release 2.32.5) stays on the v2 branch. Adds a Sphere Brush for painting selections onto surfaces and a Stochastic Alpha render mode. — [PlayCanvas blog: Editor 3.0](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/); [CG Channel](https://www.cgchannel.com/2026/09/playcanvas-releases-supersplat-editor-3-0/); [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat)
- **3.7.0 (2026-10-26):** registers **24 WebMCP tools** through a new typed `window.editor` API, so an AI agent can work in the open editor tab.
  - Tools let an agent inspect the scene, select splats by region or by property range, delete, hide, duplicate, transform and recolour them, import a splat from a URL, and export.
  - Each edit is one undo step in the shared history.
  - PlayCanvas labels WebMCP experimental.
  - [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat)
- **3.8.0 (2026-11-11):** extends WebMCP to the timeline, camera keyframes, rendered-view capture, layer instancing and generator layers. Adds anti-aliased rendering. Moves to Engine 2.24. — [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat)
- **3.9.0 (2026-11-17):** imports GSAF animated (4D) splats as timeline sequences. **3.9.1 (2026-11-19):** scenes of 1M+ splats always publish with LOD. — [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat); [GitHub release v3.9.1](https://github.com/playcanvas/supersplat/releases/tag/v3.9.1)
- **SuperSplat Viewer** (separate open-source viewer):
  - 1.37.0 (2026-10-02): two-handed VR/AR grab.
  - 1.41.0: plays GSAF sequences on WebGPU.
  - 1.43.0 (2026-11-10): loads LCC2 and SPZ files.
  - [supersplat-viewer](https://github.com/playcanvas/supersplat-viewer); [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat)

**Babylon.js (open source).** https://doc.babylonjs.com/features/featuresDeepDive/mesh/gaussianSplatting
- The splat loader's `keepInRam` option keeps the splat data in memory so it can be edited. `updateData` then pushes the change to the GPU. This is CPU-side buffer editing, coarser than a shader hook. The docs also point to SplatTransform. — [Babylon.js Gaussian Splatting docs](https://doc.babylonjs.com/features/featuresDeepDive/mesh/gaussianSplatting)

**Python-side tools:**
- **gsplat, nerfstudio, Viser:** nerfstudio is client-server. The gsplat library renders on a Python backend and streams frames to a web front end built on Viser. — [SplatBus arXiv 2601.15431](https://arxiv.org/html/2601.15431v1)
- **Viser** supports real-time NeRF/3DGS rendering, training visualisation and camera paths. No dedicated splat-editing feature was found. — [Viser paper](https://arxiv.org/html/2507.22885v1); [viser GitHub](https://github.com/nerfstudio-project/viser)
- **nerfstudio "GsplatViewer":** lets you use the nerfstudio viewer UI with gsplat alone. The article's date is unreliable. — [radiancefields](https://radiancefields.com/nerfstudio-releases-gsplatviewer)
- **splatviz:** "real time editing of the gaussian python object during runtime"; it can attach to a running 3DGS training. — [splatviz](https://github.com/Florian-Barthel/splatviz)
- **LichtFeld Studio** (native desktop): Gaussian selection, transforms, undo/redo. Exposes MCP resources, MCP tools and embedded Python for automation. The link found is a fork; the upstream is reportedly MrNeRF/LichtFeld-Studio (not checked). — [LichtFeld-Studio (fork)](https://github.com/Gmingxin/LichtFeld-Studio)
- **gsplat.js** (Hugging Face): web library with an editor demo and real-time updates. — [huggingface/gsplat.js](https://github.com/huggingface/gsplat.js/)

**Game engines:**
- **Unity:** aras-p's UnityGaussianSplatting is the reference plugin (MIT). Editing covers select/delete, group transforms and merging. Boolean and semantic editing are still research. — [radiancefields engine support](https://radiancefields.com/3d-gaussian-splatting-engine-support); [top3d.ai 2026](https://www.top3d.ai/learn/gaussian-splatting-playable-game-engines-2026); repo: https://github.com/aras-p/UnityGaussianSplatting
- **Unreal:**
  - Postshot's free plugin works only with Postshot captures.
  - NanoGS is free, MIT-licensed, UE 5.6+, with Nanite-style LoD.
  - Volinga (paid) and Luma (free) plugins are also listed.
  - [radiancefields engine support](https://radiancefields.com/3d-gaussian-splatting-engine-support); [top3d.ai 2026](https://www.top3d.ai/learn/gaussian-splatting-playable-game-engines-2026)

**Postshot (Jawset):** desktop trainer with basic editing: ROI learning, masking, deletion and interactive artifact removal. Pricing sources conflict: free with no PLY export, a paid Indie tier, or "free post-beta" depending on the source. — [thefuture3d review](https://www.thefuture3d.com/software/postshot/); [HKU bookstack](https://bookstack.hku.nl/books/3d-scan/page/gaussian-splatting-online-and-local)

### Inferences
- The team's stack is three.js + gaussian-splats-3d, so Spark is the most direct upgrade. It stays in three.js, adds `SplatEdit`/SDF region edits, and adds per-splat dyno modifiers that a JS decision model could set every frame, e.g. by changing a uniform or SDF parameters.
- SDF edits work at splat-center granularity. That is fine for "delete or recolour everything in this box or sphere" (a room, a doorway, a corridor segment) but leaves ragged edges on fine cuts.
- PlayCanvas/SuperSplat is the other strong path. The 24 WebMCP tools already give an agent a tested select/delete/transform/recolour vocabulary, but they live inside the SuperSplat editor (WebGPU-only since 3.0), not inside the team's viewer.
- For Python-side decision models, gsplat + Viser or splatviz let a model change Gaussian tensors directly and re-render. The latency is server-render-and-stream, not client GPU.

### Gaps
- I did not verify exact Spark method names for per-splat CPU read/write (e.g. `forEachSplat`/`setSplat` on `PackedSplats`), the `SplatEditSdf` blend modes, or the licence; the system-design page doesn't list them. Check the docs at https://sparkjs.dev/docs/ . The licence is believed to be MIT, but this was not checked this session.
- The per-tool list for SuperSplat's 24 WebMCP tools came from an aggregator summary, not the PlayCanvas changelog. The source article is https://radiancefields.com/supersplat-editor-3-7-lets-ai-agents-edit-splats (not fetched).
- Not checked this session (homepages listed for completeness): Volinga (https://volinga.ai), the XVERSE UE plugin (https://github.com/xverse-engine/XV3DGS-UEPlugin), and Blender add-ons such as KIRI's 3DGS Render add-on (https://github.com/Kiri-Innovation/3dgs-render-blender-addon). A 2026 Blender workflow write-up exists: [xanathon, Oct 2026](https://xanathon.com/2026/10/gaussian-splatting-what-is-it-and-how-to-use-in-blender/).

---

## Q2. Which offer AI/text-driven edits today, and how live are they?

### Takeaway
"AI-driven" splat editing comes in three kinds, from most to least live:
1. **Agent tool-calling on an existing splat:** SuperSplat WebMCP, LichtFeld MCP. These are near-instant because they are deterministic selection and transform operations, with the LLM only choosing the calls.
2. **AI coding assistants writing splat apps:** "vibe coding" with SuperSplat's Vite starter or the Spark Claude skill. Changes appear on reload.
3. **Generative re-synthesis:** World Labs Marble/Chisel/pano edit, SpAItial Echo-2 MCP. These take minutes per change and produce a new world, not an in-place edit.

No product found does fast, text-prompted, semantic in-place edits ("make this wall red") on a captured indoor splat.

### Cited Findings
- **SuperSplat 3.7.0 (2026-10-26):** WebMCP tools let an AI agent inspect, select, edit, transform and export splats in the open browser tab. Each edit is a single undo step. — [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat)
- **SuperSplat 2.29.0 + splat-transform 3.0 (2026-07-09):**
  - Every downloadable splat gets a one-click "Vite project" starter (PlayCanvas Engine + Vite + TypeScript, with viewer logic in `src/main.ts`), pitched for AI coding assistants like Cursor and Claude Code. The demo is a snow globe.
  - The post itself describes no built-in AI features.
  - splat-transform 3.0 streams in chunks, handles 100M+ Gaussians, and runs about 7× faster than 2.x.
  - [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-vibe-code-splat-apps/)
- **Spark Claude Code skill:** a community skill that teaches Claude Code the Spark API, including SDF editing and dyno. — [shi3z/sparkjs-skill](https://github.com/shi3z/sparkjs-skill)
- **SpAItial MCP server and Claude plugin:**
  - Hosted at `mcp.spaitial.ai/mcp`. Tools include `create_world` (from a prompt, image or 360° pano), `edit_panorama`, `get_world_status` and mesh export.
  - Generation takes about 5–10 minutes on Echo 2 Standard, so the agent has to poll.
  - Edits are not in place: `edit_panorama` returns a pano you iterate on, and accepting it regenerates a new world.
  - The article shows two dates (2026-06-23 byline vs. 2026-11-27 metadata).
  - [radiancefields](https://radiancefields.com/spaitial-ships-claude-plugin-and-hosted-mcp-server-for-gaussian-splatting-worlds); [plugin repo](https://github.com/spaitial-ai/spaitial-ai-plugin); [MCP docs](https://docs.spaitial.ai/api/mcp-server)
- **World Labs Marble:**
  - Generally available 2025-11-12, launched with Chisel, an experimental editing mode where coarse 3D boxes and planes are filled in by AI. Pano editing costs 150 credits. — [World Labs Marble blog](https://www.worldlabs.ai/blog/marble-world-model); [The Batch](https://www.deeplearning.ai/the-batch/world-labs-makes-its-marble-generative-world-model-public-adds-chisel-editing-tool); [Marble release notes](https://docs.worldlabs.ai/marble/release-notes)
  - The World API launched 2026-01-21; generation is asynchronous. — [World Labs, Announcing the World API](https://worldlabs.ai/blog/announcing-the-world-api)
  - Marble 1.1 shipped in April 2026. On 2026-11-12, World Labs widened access to its Atlas platform: Viewfinder, Chisel, mesh conversion, relighting and six API endpoints. Whether Chisel is exposed through the API is unconfirmed. — [vr.org](https://vr.org/articles/world-labs-atlas-six-api-endpoints-splats-to-mesh-open-access-2026); [eWeek](https://www.eweek.com/news/world-labs-atlas-3d-tools/)
- **Niantic Spatial:**
  - Gaussian Splat Relighting (beta, Sept 2026): new lighting and weather variants via aligned meshes. — [Niantic Spatial blog](https://www.nianticspatial.com/blog/introducing-gaussian-splat-relighting)
  - Places Library (Oct 2026): 100 environments, each a splat plus a collision mesh, for Isaac Sim. — [radiancefields Oct 2026 roundup](https://radiancefields.substack.com/p/gaussian-splatting-in-october-2026)
  - Object Interaction beta (mid-Nov 2026): extracts movable objects with collision. — [radiancefields Nov roundup](https://radiancefields.substack.com/p/november-in-gaussian-splatting-industry); [Lukas Ziegler on X](https://x.com/lukas_m_ziegler/status/2122657138853958090)
  - Niantic Studio supports splats. — [Niantic Studio splats](https://info.nianticspatial.com/blog/introducing-gaussian-splats-niantic-studio)
- **Luma AI:** status is unclear and sources conflict.
  - One radiancefields piece says Luma's site no longer lists Interactive Scenes or Genie, and that those URLs redirect to its generative pages.
  - An older piece on the Flythroughs shutdown (2026-01-01) said Interactive Scenes would keep running.
  - [radiancefields Luma](https://radiancefields.com/luma-ai); [Flythroughs sunset](https://radiancefields.com/luma-ai-to-sunset-flythroughs-on-january-1-2026); [Luma Interactive Scenes page](https://lumalabs.ai/interactive-scenes)
- **Research demos of LLMs driving splats** (not products):
  - LIVE-GS: an LLM drives physics-aware Gaussian splats in VR. — [arXiv 2412.09176](https://arxiv.org/pdf/2412.09176)
  - NLI4VolVis: LLM multi-agents plus editable 3DGS for volume visualisation. — [arXiv 2507.12621](https://arxiv.org/pdf/2507.12621)
  - SIMSplat: an LLM agent edits language-aligned 4D driving scenes. — [arXiv 2510.02469](https://arxiv.org/pdf/2510.02469)
  - GaussianEditor: text-guided 3DGS editing, offline and on the order of minutes. — [arXiv 2311.14521](https://arxiv.org/pdf/2311.14521)

### Inferences
- An LLM or agent driving a real browser splat in real time already exists as a shipped product: SuperSplat 3.7+ with WebMCP. It is the clearest precedent for "a model drives live splat changes". The model chooses tool calls; the edits are geometric and colour operations, not generative.
- Generative world models (Marble, Echo-2, Genie 4) are too slow for a "fast decision model" loop of minutes per edit, and they replace the scene rather than edit the team's reconstructed Grimes or Gateway splat.

### Gaps
- No source found for a shipped text-to-semantic-edit inside a viewer that resolves "the chairs" or "the north wall" to Gaussian subsets in real time. The research papers do it offline.
- Google DeepMind Genie 4 was noted only via a headline ([radiancefields](https://radiancefields.com/google-deepmind-announces-genie-4-real-time-world-model)). It was not checked, and it is a pixel world model, not a splat editor.
- Luma Ray3 status: no source found.

---

## Q3. Which are open source and easiest for a student team to hook a decision model into (JS in browser, Python)?

### Takeaway
1. **Spark** (open source, three.js, npm `@sparkjsdev/spark`) is the lowest-friction path for this team. It replaces gaussian-splats-3d in the existing three.js viewer and exposes `SplatEdit`/SDF and dyno hooks a JS model can drive each frame.
2. **PlayCanvas Engine + SuperSplat** (MIT) is the best choice for a ready-made agent tool API (WebMCP / `window.editor`), at the cost of switching engine and needing WebGPU.
3. **gsplat + Viser** or **splatviz** suit a Python model that edits Gaussian tensors on a server.

### Cited Findings
- **Spark:**
  - Built on three.js, WebGL2, multiple `SplatMesh`es per scene, per-object programmable pipelines. — [World Labs Spark 2.0](https://worldlabs.ai/blog/spark-2.0); [Spark System Design](https://sparkjs.dev/docs/system-design/)
  - A secondary tutorial says Spark "prefers WebGPU" and its WebGL fallback is slower. This conflicts with World Labs' own statement that it renders through WebGL2. — [Three.js From Zero](https://masterallarts.pages.dev/learn/threejs-from-zero/s11-10-spark-splat-renderer/); contradicted by [World Labs](https://worldlabs.ai/blog/spark-2.0)
- **SuperSplat:**
  - MIT-licensed and forkable; GigaSplat is a known fork. — [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat)
  - WebGPU-only from 3.0 (2026-09-08). — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-editor-3-0-rebuilt-on-webgpu/)
  - The Vite/TypeScript starter is meant for AI-assisted coding. — [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-vibe-code-splat-apps/)
- **Babylon.js:** `keepInRam` + `updateData` allows CPU-side per-splat edits in JS. — [Babylon docs](https://doc.babylonjs.com/features/featuresDeepDive/mesh/gaussianSplatting)
- **Python options:**
  - nerfstudio/gsplat backend + Viser front end. — [SplatBus arXiv](https://arxiv.org/html/2601.15431v1)
  - splatviz edits the Gaussian Python object at runtime. — [splatviz](https://github.com/Florian-Barthel/splatviz)
  - LichtFeld exposes MCP + embedded Python. — [LichtFeld-Studio](https://github.com/Gmingxin/LichtFeld-Studio)
- **Community Spark editors to borrow from:** Gausseous (SDF masks: cut, crop, colourize) and splatcarve (voxel carving). — [gausseous](https://github.com/quixbrics/gausseous); [splatcarve](https://github.com/stevekwon211/splatcarve)
- **Format and compression:** SPZ (open-sourced by Niantic) is about 90% smaller than PLY. SuperSplat exports it (2.29.0) and SuperSplat Viewer 1.43 loads it. — [radiancefields Nov roundup](https://radiancefields.substack.com/p/november-in-gaussian-splatting-industry); [PlayCanvas blog](https://blog.playcanvas.com/new-in-supersplat-vibe-code-splat-apps/)

### Inferences
- **Practical hook pattern in Spark:**
  1. Keep the graph and labels in the splat-metre frame.
  2. The decision model emits `{region: SDF box/sphere, op: hide|tint|shift|animate}`.
  3. Map each command to a Spark `SplatEdit` or a dyno uniform on the `SplatMesh`.
  4. Broadcast the same command through the existing Firebase channel (as graffiti does), so all clients apply the same edit to their local splat.
  - Sending small commands instead of Gaussian data is cheap. This is my inference, not something a tool documents.
- The WebMCP tool list in SuperSplat (select by region or property range, delete, hide, duplicate, transform, recolour) is a good template for the team's own command vocabulary.

### Gaps
- Spark's per-frame edit cost at about 1–3M splats on a laptop and its exact licence were not checked this session.
- I could not confirm whether the gaussian-splats-3d version the team uses (0.4.7) supports any runtime per-splat edit API beyond scene and mesh transforms. That needs a code check.

---

## Q4. Gaps: what can't current tools do for live, model-driven changes in a reconstructed indoor building?

### Takeaway
Current tools edit Gaussians by geometry (boxes, SDFs, brushes, property ranges) or by regenerating whole worlds. What's missing for an indoor-building use case:
- semantic object identity (which Gaussians are "door 3" or "the chair"),
- physically consistent edits (removing an object leaves a hole, with no inpainting behind it),
- live relighting tied to edits,
- multi-user sync of edits (only per-tab undo history exists),
- any built-in link to a navigation graph.

### Cited Findings
- Per-splat SDF edits are evaluated at the splat center, so cuts are not pixel-accurate. — [splatcarve](https://github.com/stevekwon211/splatcarve)
- Boolean and semantic editing remain research topics; mainstream engines offer only select, delete, transform and merge. — [top3d.ai 2026](https://www.top3d.ai/learn/gaussian-splatting-playable-game-engines-2026)
- A captured splat is "frozen: one photoreal snapshot, with no separate objects, no collisions, no physics". Niantic's Object Interaction beta (Nov 2026) is an early commercial attempt to extract movable objects with collision. — [Lukas Ziegler on X](https://x.com/lukas_m_ziegler/status/2122657138853958090); [radiancefields Nov roundup](https://radiancefields.substack.com/p/november-in-gaussian-splatting-industry)
- Relighting splats needs aligned meshes and is beta. — [Niantic Spatial relighting](https://www.nianticspatial.com/blog/introducing-gaussian-splat-relighting)
- Generative edits are slow and non-local: Echo-2 takes about 5–10 minutes per world, and Marble pano edits cost credits and produce a new world. — [radiancefields SpAItial](https://radiancefields.com/spaitial-ships-claude-plugin-and-hosted-mcp-server-for-gaussian-splatting-worlds); [Marble release notes](https://docs.worldlabs.ai/marble/release-notes)
- The SuperSplat agent tools record edits in a per-tab shared undo history. The source covers no multiplayer or real-time collaboration. — [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat)
- **Live 4D and volumetric streaming exists, but only for playback, not editing:**
  - Gracia streams 4DGS (launched March 2026) at about 75–80 Mbps for roughly 120K splats per frame, with a lower 17 Mbps mode. It has SDKs for web, Unity, Apple, Python and C/C++, and an Apple Vision Pro app (2026-06-22). — [UploadVR](https://www.uploadvr.com/gracia-moving-volumetric-captures-now-streamable/); [MacTech](https://www.mactech.com/2026/06/22/gracia-launches-first-4d-gaussian-splatting-app-for-the-apple-vision-pro/); [radiancefields Gracia](https://radiancefields.com/platforms/gracia); [heise](https://heise.de/-11244208)
  - SuperSplat 3.9 and Viewer 1.41 play GSAF 4D sequences. — [radiancefields SuperSplat](https://radiancefields.com/platforms/supersplat)
- **Meta Horizon Hyperscape:** splat-based photoreal spaces with Quest 3 capture. These are for viewing and visiting; no public editing API was found. — [radiancefields Hyperscape](https://radiancefields.com/meta-announces-hyperscapes); [Lowpass](https://www.lowpass.cc/p/meta-horizon-photoreal-gaussian-splatting)

### Inferences
- **Indoor-specific problems no tool solves out of the box:**
  - Glass and reflective floors. The team's splat has a reflection layer about 0.5 m below the floor, which region edits would also catch.
  - Sparse floor Gaussians, so a deleted object leaves see-through holes.
  - Split-level floors, where axis-aligned boxes cut across levels.
  - Each of these needs project-specific masks, e.g. the team's per-region floor heights and occupancy grid.
- **Semantic grounding has to come from the team's own pipeline:** the VLM labels re-projected to splat-metre space, plus a per-Gaussian label or cluster ID. Then "change object X" becomes an index-set edit that Spark, PlayCanvas or SuperSplat can apply live.
- **The opening for the project:** a fast decision model that outputs small, structured edit commands (region or label + op), synced over Firebase and tied to the navigation graph. Examples are highlighting the route, fading walls on the path, or tinting closed areas. No surveyed product does this.

### Gaps
- Not checked this session (URLs given for follow-up):
  - Polycam (https://poly.cam)
  - KIRI Engine (https://www.kiriengine.app)
  - Teleport by Varjo (https://teleport.varjo.com)
  - Arrival Space (https://arrival.space)
  - Android XR / Google splat support (https://developer.android.com/xr)
  - Apple visionOS splat support
  - Niantic Scaniverse's 2026 feature set (https://scaniverse.com)
  - XVERSE and Volinga plugin updates
  - None of these appeared in this session's searches with editing or API details, so whether any offers live programmatic edits is unknown.
- No source found for any multiplayer or collaborative splat editor beyond the team's own Firebase graffiti app.
