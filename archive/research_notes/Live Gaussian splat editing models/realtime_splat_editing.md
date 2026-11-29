# Real-time, Interactive, and Language/Agent-Driven Editing of Gaussian Splat (3DGS) Scenes

Context: UC Berkeley CS 280A team with nerfstudio `splatfacto` PLYs of indoor rooms plus 360° panos, who want "live" splat changes driven by a fast decision model. Research date: 2026-11-27.

Provenance markers:
- **[verified]**: the arXiv/project page was fetched or surfaced in search this session.
- **[from memory, not re-verified]**: the item is well known, but its ID, link or numbers were not re-checked this session. The report writer should confirm these before quoting numbers.

---

## Q1. Which methods edit in < 1 s or at interactive frame rates, and which take minutes? (Catalogue by speed tier)

### Takeaway
Speed depends on what kind of edit it is:
- **Under a second / real time:** edits that only select, delete, move or recolour existing Gaussians. Examples are language-field queries, SAGA-style segmentation, palette recolouring, and per-splat shader edits in web renderers like Spark.
- **A few seconds:** a new wave of feed-forward editors (2025–2026). They mostly run on objects or small scenes, and code is mostly unreleased.
- **Minutes:** generative edits that invent new appearance or geometry, such as text-instructed restyling or inpainting a hole after removal. These still need per-scene diffusion-guided optimisation.

### Cited Findings

#### (a) Slow, optimisation-based text editing (minutes to tens of minutes)
- **GaussianEditor (Chen et al., CVPR 2024).**
  - Calls itself "swift" and "rapid". Supports object removal and integration with 2D diffusion guidance.
  - The arXiv abstract gives no timing.
  - Code: https://github.com/buaacyw/GaussianEditor. Project: https://buaacyw.github.io/gaussian-editor/ [verified]
  - Source: [arXiv 2311.14521](https://arxiv.org/abs/2311.14521)
- **DGE (Direct Gaussian Editor, ECCV 2024).**
  - About 4 minutes per edit on average, with over 20 GB peak GPU memory on an RTX 3060 in ReCoGS's tests. [verified via ReCoGS]
  - Paper: [arXiv 2404.18929](https://arxiv.org/abs/2404.18929) [from memory, not re-verified]
  - Source: [ReCoGS related work](https://arxiv.org/html/2511.18441)
- **EditSplat (CVPR 2025).** Diffusion-based and text-prompted, about 6 minutes on an RTX A6000. [verified via ReCoGS]
  - Source: [ReCoGS](https://arxiv.org/html/2511.18441)
  - Paper: [arXiv 2412.11520](https://arxiv.org/abs/2412.11520) [from memory, not re-verified]
- **ICE-G.** SAM segmentation plus DINO matching, then retraining. About 21 minutes on an A40, no code.
  - Source: [ReCoGS](https://arxiv.org/html/2511.18441)
- **Cited by ReCoGS as diffusion-based editors, without speeds:** TIP-Editor, VcEdit, GaussCtrl.
  - Source: [ReCoGS](https://arxiv.org/html/2511.18441)
  - GaussCtrl (ECCV 2024): [arXiv 2403.08733](https://arxiv.org/abs/2403.08733) [from memory, not re-verified]
  - TIP-Editor (SIGGRAPH 2024): [arXiv 2401.14828](https://arxiv.org/abs/2401.14828) [from memory, not re-verified]
- **Instruct-GS2GS.**
  - The Gaussian-splat version of Instruct-NeRF2NeRF. It ships as a nerfstudio method and edits a trained splatfacto model by iterative dataset updates with InstructPix2Pix.
  - Runtime is tens of minutes on one GPU.
  - Source: [nerfstudio docs, igs2gs](https://docs.nerf.studio/nerfology/methods/igs2gs.html); code: https://github.com/cvachha/instruct-gs2gs [from memory, not re-verified]
- **GaussianEditor (Fang et al., "Editing 3D Gaussians delicately with text instructions").**
  - Source: [arXiv 2311.16037](https://arxiv.org/abs/2311.16037) [from memory, not re-verified]
- **TIGER (Text-Instructed 3D Gaussian Retrieval and Coherent Editing).** Text-instructed retrieval plus editing.
  - Source: [arXiv 2405.14455](https://arxiv.org/pdf/2405.14455) [verified exists]
- **Inpaint360GS (Nov 2025).**
  - Object-aware 3D inpainting for 360° scenes. Each Gaussian gets an object ID, so removal can be driven by a click or a text prompt.
  - Inpainting and total time are reported in **minutes**.
  - Source: [arXiv 2511.06457](https://arxiv.org/abs/2511.06457) [verified]
- **Other object-removal papers (runtime not found):**
  - OVR-GS: open-vocabulary, instruction-driven removal for indoor and outdoor clutter in pre-trained 3DGS ([PubMed](https://pubmed.ncbi.nlm.nih.gov/42655566/)).
  - Semantic-Guided Progressive Object Removal ([arXiv 2607.04144](https://arxiv.org/pdf/2607.04144)).
  - Learning 3D Geometry and Feature Consistent GS for Object Removal, ECCV 2024 ([ECVA PDF](https://www.ecva.net/papers/eccv_2024/papers_ECCV/papers/00294.pdf)). [verified exist]

#### (b) Fast / feed-forward editing (sub-second to a few seconds; mostly 2025–2026, mostly object-level)
- **VF-Editor ("Variation-aware Flexible 3D Gaussian Editing", arXiv Feb 2026).**
  - Edits the Gaussian primitives directly. A feed-forward variation predictor, distilled from 2D editors, predicts per-Gaussian attribute changes.
  - Speed: a search snippet said ~0.3 s per edit, but the abstract page gave no number. The same snippet said out-of-domain instructions need roughly 10–20 hours of fine-tuning.
  - No code linked. Scene scale not stated.
  - Source: [arXiv 2602.11638](https://arxiv.org/abs/2602.11638) [verified abstract; the 0.3 s figure is from a search snippet only]
- **VGGT-Edit (May 2026).**
  - Feed-forward, text-conditioned native 3D scene editing on a VGGT backbone. A residual head predicts 3D displacements. New DeltaScene dataset.
  - The abstract claims "near-instant inference". A search snippet gave ~2–5 s per scene, and the two passages disagree.
  - No code linked. Project: https://chriszkxxx.github.io/VGGT-Edit/
  - Source: [arXiv 2605.15186](https://arxiv.org/abs/2605.15186) [verified]
- **SplatPainter (Dec 2025).**
  - A "state-aware feedforward model" with test-time training. It updates Gaussian attributes from the user's 2D view edits (detail refinement, paint-over, global recolouring) at "interactive speeds".
  - Framed around 3D assets, not scenes. No code linked. Project: https://y-zheng18.github.io/SplatPainter/
  - Source: [arXiv 2512.05354](https://arxiv.org/abs/2512.05354) [verified]
- **Other feed-forward 3D editors found but not inspected:**
  - "Feedforward 3D Editing via Text-Steerable Image-to-3D" ([arXiv 2512.13678](https://arxiv.org/pdf/2512.13678))
  - "Feedforward 3D Editing Learns from Semantic-Part Transformation" ([arXiv 2605.27351](https://arxiv.org/pdf/2605.27351))
  - VidEdit3D (video-diffusion 3DGS editing, [arXiv 2610.35756](https://arxiv.org/pdf/2610.35756))
  - UMAS3D (mask-free 3D editing, [arXiv 2610.15533](https://arxiv.org/pdf/2610.15533))
  - "Edit in 2D, Verify in 3D" (RL for multi-view-consistent scene editing, [arXiv 2603.03143](https://arxiv.org/pdf/2603.03143)) [verified exist; speeds unknown]
- **Shap-Editor.** Feed-forward editing in a latent 3D shape space (not Gaussians), about 1 s per edit.
  - Source: [HF papers search](https://huggingface.co/papers?q=instruction-guided+3D+editing)

#### (c) Real-time / interactive editing (drag, move, delete, recolour, physics, brushes)
- **ReCoGS (Nov 2025).**
  - Real-time recolouring of pretrained 3DGS, with an interactive selection-and-recolour tool in C++/CUDA on the original rasteriser.
  - Tested on an RTX 3090 with MipNeRF360 bicycle, kitchen and stump. Peak memory is about 10 GB on bicycle.
  - Latency appears only in a figure. It grows with scene size and when the edited region is rare in the training views.
  - Code: https://github.com/loryruta/recogs
  - Source: [arXiv 2511.18441](https://arxiv.org/html/2511.18441) [verified]
- **PaintSplat.** 3D Gaussian splat brushes. The authors claim real-time latency, but no code has been released.
  - Source: cited in [ReCoGS](https://arxiv.org/html/2511.18441)
- **Palette-based colour/luminance editing (Sep 2026).** Real-time.
  - Reparametrises a pretrained 3DGS's spherical harmonics for palette-based colour and luminance edits. The result can be baked back into vanilla 3DGS.
  - Source: [arXiv 2609.03897](https://arxiv.org/abs/2609.03897) [verified via search snippet]
- **3DSceneEditor (WACV 2026).**
  - Edits Gaussians directly: add, reposition, recolour, replace, remove. It claims "interactive-rate" editing but gives no seconds figure.
  - Uses CLIP zero-shot grounding plus a pre-trained instance segmentation model. No LLM.
  - No code linked. Project: https://ziyangyan.github.io/3DSceneEditor
  - Source: [arXiv 2412.01583](https://arxiv.org/abs/2412.01583) [verified]
- **Point'n Move (2023).** Interactive translate, rotate or remove of objects in 3DGS, with inpainting of the exposed regions.
  - Source: [arXiv 2311.16737](https://arxiv.org/pdf/2311.16737) [verified exists]
- **ArtisanGS (Feb 2026).** Interactive tools for selecting Gaussian splats, with AI and a human in the loop. It is a selection front end, not a full editor.
  - Source: [arXiv 2602.10173](https://arxiv.org/pdf/2602.10173) [verified exists]
- **Super-Gaussian (2026).** Interactive scene editing for 3DGS in VR, with natural-language-interface agents.
  - Source: [arXiv 2608.04475](https://arxiv.org/html/2608.04475) [verified exists]
- **Spark (World Labs; open source, three.js/WebGL2).**
  - A dynamic 3DGS renderer. Each splat's centre, scale, rotation, opacity and colour can be edited on the GPU every frame through a shader-graph system ("dyno"). Supports real-time colour editing, displacement and skeletal animation.
  - Spark 2.0 adds LOD and streaming for huge scenes. Reads .PLY, .SPZ, .SPLAT, .KSPLAT and .SOG.
  - npm `@sparkjsdev/spark` 2.1.0 targets three.js 0.180.
  - These claims come from the maintainers; no independent benchmarks were found.
  - Sources: [GitHub](https://github.com/sparkjsdev/spark), [docs](https://sparkjs.dev/docs/overview/), [Spark 2.0 blog](https://www.worldlabs.ai/blog/spark-2.0) [verified]
- **SuperSplat (PlayCanvas).** A free, open-source browser 3DGS editor with select, delete and transform tools.
  - Source: [GitHub](https://github.com/playcanvas/supersplat) [verified via awesome list]
- **Physics-based interactive editing:**
  - VR-GS (SIGGRAPH 2024): physics-aware interactive Gaussian editing in VR ([arXiv 2401.16663](https://arxiv.org/abs/2401.16663)) [from memory, not re-verified]
  - PhysGaussian (CVPR 2024): MPM physics simulation of Gaussians ([arXiv 2311.12198](https://arxiv.org/abs/2311.12198)) [from memory, not re-verified]
  - Feature Splatting: language-driven, physics-based editing from Berkeley-adjacent authors ([arXiv 2404.01223](https://arxiv.org/abs/2404.01223)) [from memory, not re-verified]
- **Drag-based editing:**
  - Drag Your Gaussian ([arXiv 2501.18672](https://arxiv.org/abs/2501.18672)) [from memory, not re-verified]
  - 3DGS-Drag. Both are optimisation-based, so their drags take minutes, not milliseconds. [from memory; latency not verified]
- **Style:** StyleGaussian claims near-instant style transfer once features are embedded ([arXiv 2403.07807](https://arxiv.org/abs/2403.07807)) [from memory, not re-verified]

#### (e) Semantic / language-embedded splats (select by click or text, then edit)
- **LangSplatV2 (NeurIPS 2025).**
  - 476.2 FPS for high-dimensional feature splatting and 384.6 FPS for open-vocabulary 3D text queries.
  - That is 42× and 47× faster than LangSplat, which ran at 8.2 FPS on an A100.
  - Code and demos: https://langsplat-v2.github.io
  - Source: [arXiv 2507.07136](https://arxiv.org/abs/2507.07136) [verified]
- **SAGA (Segment Any 3D Gaussians, AAAI 2025).**
  - Segments a 3D target "within 4 ms" from 2D visual prompts, with multi-granularity segmentation via a scale gate.
  - The abstract page had no working code link; a repo is known to exist at https://github.com/Jumpat/SegAnyGAussians [repo URL from memory].
  - Source: [arXiv 2312.00860](https://arxiv.org/abs/2312.00860) [verified]
- **Earlier language-embedded splats** [from memory, not re-verified]:
  - LangSplat, CVPR 2024 ([arXiv 2312.16084](https://arxiv.org/abs/2312.16084))
  - Feature 3DGS, CVPR 2024 ([arXiv 2312.03203](https://arxiv.org/abs/2312.03203))
  - Gaussian Grouping, ECCV 2024: per-Gaussian identity encodings that support removal, inpainting and style edits per object ([arXiv 2312.00732](https://arxiv.org/abs/2312.00732))
- **ChatSplat (Dec 2024).** Conversational 3DGS, i.e. chatting about the scene's contents. It is for understanding, not editing.
  - Source: [arXiv 2412.00734](https://arxiv.org/pdf/2412.00734) [verified exists]
- **3D Vision-Language Gaussian Splatting.**
  - Source: [arXiv 2410.07577](https://arxiv.org/pdf/2410.07577) [verified exists]
- **GaussianDS (2026).** Zero-shot removal by pruning the Gaussians that match a text query, evaluated on 3D-OVS.
  - Source: [arXiv 2609.27850](https://arxiv.org/pdf/2609.27850) [verified exists]

### Inferences
- **Under a second / interactive:**
  - Selection and query: LangSplatV2 (about 2.6 ms per query) and SAGA (4 ms).
  - Deleting or transforming selected Gaussians: trivial, sub-frame in any renderer.
  - Recolouring: ReCoGS, the palette method.
  - Per-splat shader edits: Spark, SuperSplat.
  - Physics animation: VR-GS-style.
- **Seconds:** feed-forward generative editors (VF-Editor, VGGT-Edit, SplatPainter). None has public code confirmed this session.
- **Minutes:** diffusion-guided appearance or geometry changes (DGE about 4 min, EditSplat about 6 min, ICE-G about 21 min, GaussianEditor, GaussCtrl, Instruct-GS2GS, TIP-Editor) and inpainting after removal (Inpaint360GS).
- **Practical "live" architecture:**
  - Precompute a semantic field once (offline, minutes to hours).
  - At runtime, select with text or a click in milliseconds.
  - Apply the edit in the renderer: delete, move, recolour, hide, or drop in a pre-made asset.
  - Run slow generative refinement, such as filling holes, asynchronously in the background.

### Gaps
- No verified wall-clock numbers for: GaussianEditor, GaussCtrl, Instruct-GS2GS, TIP-Editor, VF-Editor (the 0.3 s figure is only a snippet), VGGT-Edit (2 s and 5 s conflict), SplatPainter, 3DSceneEditor, or the ReCoGS figure values.
- I did not re-verify the arXiv IDs marked [from memory], nor the latency of the drag methods.
- I could not get the MrNeRF awesome list's Editing section. The README links out to a database (https://mrnerf.github.io/awesome-3D-gaussian-splatting/) that I did not fetch. Source: [awesome-3D-gaussian-splatting](https://github.com/MrNeRF/awesome-3D-gaussian-splatting)

---

## Q2. Which systems let a language model / agent / decision model drive edits automatically, in a loop?

### Takeaway
Several 2025–2026 systems put an LLM or MLLM in charge of what to edit. Each one does it differently:
- AgentEditor: closed loop.
- REALM: an MLLM agent grounding over rendered views.
- SIMSplat: an LLM over a Gaussian scene graph.
- NLI4VolVis / Super-Gaussian: multi-agent function calling.
- An open-source room-rearrangement prototype.

In nearly all of them, the LLM picks targets and operations and the geometry is handled by conventional modules. None runs continuous, real-time, autonomous edits on a large real indoor building splat.

### Cited Findings
- **AgentEditor ("Instructable 3D Scene Editing via LLM-Driven Closed-Loop Gaussian Splatting", Computer Graphics Forum 2026).**
  - Combines 3DGS with LLMs for controllable editing and multimodal interaction.
  - Its LLM-driven loop measures semantic degradation after each edit and triggers adaptive local semantic fine-tuning when needed. This is the clearest closed loop found.
  - Full text was paywalled (HTTP 403), so latency and code status are unknown.
  - Source: [Wiley CGF 10.1111/cgf.70532](https://onlinelibrary.wiley.com/doi/10.1111/cgf.70532)
- **REALM (CVPR 2026).**
  - An MLLM-agent framework for open-world 3D reasoning segmentation on 3DGS.
  - "Global-to-local spatial grounding": several rendered global views go to the MLLM in parallel and the answers are aggregated. Close-up novel views are then rendered for fine segmentation.
  - Downstream edits: object removal, replacement, style transfer.
  - Benchmarks: LERF, 3D-OVS, and a new REALM3D. No latency reported. Project: https://ChangyueShi.github.io/REALM
  - Source: [arXiv 2510.16410](https://arxiv.org/abs/2510.16410) [verified]
- **SIMSplat (Oct 2025).**
  - Driving-scene editing on a Gaussian scene graph with rigid and non-rigid nodes.
  - An LLM agent finds target objects in the graph and edits them; it is language-aligned and "predictive".
  - Source: [arXiv 2510.02469](https://arxiv.org/pdf/2510.02469) [verified via search]
- **NLI4VolVis (2025).**
  - Uses VLMs and editable 3DGS to pull out and reconstruct semantic components of volumetric scenes.
  - Control layer: an LLM multi-agent system with function calling.
  - Source: [arXiv 2507.12621](https://arxiv.org/html/2507.12621v1)
- **Super-Gaussian (2026).**
  - Extends NLI4VolVis to VR, with agents for reasoning, intent parsing, and a function-calling agent for open-vocabulary querying, 3D scene editing and text labelling.
  - Source: [arXiv 2608.04475](https://arxiv.org/html/2608.04475)
- **gaussian-splats-to-3d-scenes (GitHub, open source).**
  - A Gaussian-splat room capture goes through SAM2 + VLM segmentation into an editable 3D scene graph of separate, measured objects. Users rearrange it by text or voice (React Three Fiber + FastAPI).
  - The LLM never outputs coordinates; it turns instructions into relations that a solver places.
  - Source: [GitHub Soorya2201/gaussian-splats-to-3d-scenes](https://github.com/Soorya2201/gaussian-splats-to-3d-scenes)
- **Earlier language-driven editors (not agentic loops):**
  - 3DSceneEditor: CLIP grounding, no LLM ([arXiv 2412.01583](https://arxiv.org/abs/2412.01583))
  - TIGER ([arXiv 2405.14455](https://arxiv.org/pdf/2405.14455))
  - Feature Splatting: language prompts select parts for physics edits ([arXiv 2404.01223](https://arxiv.org/abs/2404.01223)) [from memory, not re-verified]
  - Chat-Edit-3D / CE3D, a 2024 dialogue-driven 3D editing system [from memory; arXiv ID not re-verified, so not linked]
- **Related agent work (not editing):**
  - CinemaTraj: LLM agents composing camera trajectories in 3D scenes ([arXiv 2607.26910](https://arxiv.org/pdf/2607.26910))
  - Survey "LMMs Meet Object-Centric Vision" ([arXiv 2604.11789](https://arxiv.org/pdf/2604.11789)) [verified exist]

### Inferences
- **The common pattern is "LLM as planner, splat ops as tools":**
  - parse the instruction
  - ground the target with a language field, or with an MLLM over rendered views
  - call primitive tools: select, delete, transform, recolour, insert asset, inpaint
  - optionally render, check, and retry. AgentEditor and REALM's multi-view aggregation are the closest to this last step.
- **This fits the team's needs well.** A fast decision model could call cheap, millisecond-scale tools (LangSplatV2/SAGA selection plus Spark per-splat edits) every frame or every event. The minutes-scale generative tools would be kept for rare, offline changes.
- **The LLM should not emit raw coordinates.** The room-rearrangement prototype's lesson matches CLAUDE.md's rule that "LLM phrases directions but never computes routes": have the LLM emit symbolic actions or relations and let geometry code resolve them.

### Gaps
- No public code was confirmed for AgentEditor, REALM or SIMSplat. REALM's project page may link code but wasn't fetched.
- No latency figures for any agent loop.
- No system was found that runs an agent continuously, editing a live splat at frame rate.

---

## Q3. Which have public code a student team could run on a nerfstudio splatfacto PLY of an indoor building within a few weeks?

### Takeaway
The realistic options with public code:
- Spark (browser per-splat edits) or SuperSplat for live manipulation.
- SAGA, LangSplat/LangSplatV2, Gaussian Grouping or Feature 3DGS for semantic selection. These generally need retraining or extra feature training on the original images, not just the PLY.
- Instruct-GS2GS (native nerfstudio) or GaussianEditor / DGE / GaussCtrl for slow text edits.
- ReCoGS for recolouring.

Most 2025–2026 feed-forward and agentic papers had no code linked on their abstract pages.

### Cited Findings
- **Spark: open source, three.js, reads .PLY directly, live GPU per-splat edits.**
  - The team's viewer already uses three.js (with gaussian-splats-3d 0.4.7), so this is a drop-in renderer swap.
  - Sources: [GitHub](https://github.com/sparkjsdev/spark), [sparkjs.dev](https://sparkjs.dev/)
- **SuperSplat: open-source browser editor for manual select, delete and transform.**
  - Source: [GitHub](https://github.com/playcanvas/supersplat)
- **ReCoGS: code public. Evaluated on MipNeRF360 (including kitchen, an indoor scene) on an RTX 3090.**
  - Source: [GitHub loryruta/recogs](https://github.com/loryruta/recogs); [paper](https://arxiv.org/html/2511.18441)
- **LangSplatV2: "codes and demos" on the project page.**
  - Source: [langsplat-v2.github.io](https://langsplat-v2.github.io); [arXiv 2507.07136](https://arxiv.org/abs/2507.07136)
- **GaussianEditor: code public.**
  - Source: [GitHub buaacyw/GaussianEditor](https://github.com/buaacyw/GaussianEditor)
- **Instruct-GS2GS: a nerfstudio method, so it can edit splatfacto models in place.**
  - Source: [nerfstudio igs2gs docs](https://docs.nerf.studio/nerfology/methods/igs2gs.html) [from memory, not re-verified]
- **Room-scale LLM rearrangement prototype: public code, built for room captures.**
  - Source: [GitHub](https://github.com/Soorya2201/gaussian-splats-to-3d-scenes)
- **No code linked on the abstract page:** VF-Editor, VGGT-Edit, SplatPainter, 3DSceneEditor, REALM, and PaintSplat (code explicitly not released).
  - Sources: [2602.11638](https://arxiv.org/abs/2602.11638), [2605.15186](https://arxiv.org/abs/2605.15186), [2512.05354](https://arxiv.org/abs/2512.05354), [2412.01583](https://arxiv.org/abs/2412.01583), [2510.16410](https://arxiv.org/abs/2510.16410), [ReCoGS on PaintSplat](https://arxiv.org/html/2511.18441)

### Inferences
- **Lowest-risk path for "live, model-driven" changes on the Grimes / Gateway splats, in about 2–4 weeks:**
  1. Swap the viewer to Spark.
  2. Precompute per-Gaussian object IDs or language features offline. Use SAGA, Gaussian Grouping or LangSplat on the original training images, or lift 2D SAM / CLIP masks from the 360° panos onto Gaussians by projection.
  3. Expose a small tool API for the decision model: select(text or ID), hide/delete, translate/rotate, recolour, highlight, insert a pre-generated asset splat.
  4. Have an LLM or small policy issue tool calls.
- **This works with a plain PLY.** Selection by projecting masks onto Gaussian centres needs no retraining and uses the known Cupix poses.
- **Caveat on methods that need training views:** LangSplat, Feature 3DGS, Gaussian Grouping and SAGA retrain or extend the 3DGS with feature channels. CLAUDE.md says the team's PLY "contains no camera poses", so the training images and poses would have to come from the teammate's nerfstudio run.
- **Most papers were not tested on room-scale indoor scans.** They mostly use LERF, 3D-OVS, MipNeRF360 or object assets. Expect memory and quality problems on a 100 MB building splat with sparse, reflective floors.

### Gaps
- I didn't verify which semantic-splat codebases accept an external splatfacto PLY versus requiring their own training pipeline.
- I didn't confirm that gsplat/splatfacto exports load cleanly in each codebase. SH degree and attribute-name conventions differ.
- Indoor room-scale results (ScanNet++, Replica) were not confirmed for most methods.

---

## Q4. What is clearly NOT solved yet?

### Takeaway
None of the sources shows these four things together:
1. Continuous, agent-driven editing at frame rate on a large real indoor splat.
2. Generative edits (new content, hole filling) in under a second at scene scale.
3. Physically and semantically consistent edits: support, lighting, shadows, reflections.
4. Multi-user, live, shared splat editing.

Each piece exists separately, and integrating them is an open opportunity.

### Cited Findings
- **Generative scene edits still take minutes.** DGE takes about 4 min, EditSplat about 6 min and ICE-G about 21 min, and Inpaint360GS reports inpainting time in minutes.
  - Sources: [ReCoGS](https://arxiv.org/html/2511.18441), [Inpaint360GS](https://arxiv.org/abs/2511.06457)
- **Feed-forward editors that reach seconds mostly target objects or small scenes, and need heavy training.**
  - VF-Editor reportedly needs about 10–20 h of fine-tuning for out-of-domain instructions (search snippet).
  - SplatPainter is framed around assets.
  - Sources: [VF-Editor](https://arxiv.org/abs/2602.11638), [SplatPainter](https://arxiv.org/abs/2512.05354)
- **Even "real-time" recolouring slows on larger scenes and rare regions.** ReCoGS latency grows with scene size and when the edited region is rare in the training views, with about 10 GB peak memory on one MipNeRF360 scene.
  - Source: [ReCoGS](https://arxiv.org/html/2511.18441)
- **Agent loops only check the result in a coarse way.** AgentEditor re-measures semantic degradation and fine-tunes. REALM aggregates MLLM answers across views because a single view is viewpoint-sensitive. Neither reports interactive latency.
  - Sources: [AgentEditor](https://onlinelibrary.wiley.com/doi/10.1111/cgf.70532), [REALM](https://arxiv.org/abs/2510.16410)
- **Existing removal methods often need manual masks or category-limited detectors** (OVR-GS motivation).
  - Source: [OVR-GS](https://pubmed.ncbi.nlm.nih.gov/42655566/)
- **Multi-user editing.** No paper on multi-user live 3DGS editing was found. Spark/SuperSplat are single-user renderers and editors.
  - The team's own `graffiti/` app already does Firebase multiplayer painting on the mesh (repo commit "live multiplayer via Firebase"). This is project context, not literature.
  - Source: [Spark](https://github.com/sparkjsdev/spark)

### Inferences
- **Open gap 1: live, closed-loop agent editing of a large real indoor splat.**
  - The decision model reacts to events every frame or every second, and edits are grounded semantically.
  - Room-scale or building-scale, on sparse or reflective indoor captures.
  - No system found does this. AgentEditor, REALM and SIMSplat are offline or per-request, and SIMSplat is for driving scenes.
- **Open gap 2: physical consistency.**
  - Moved or removed objects leave holes; shadows and reflections stay baked in; inserted objects don't match the lighting.
  - Physics systems (PhysGaussian, VR-GS) handle dynamics, but not relighting or the whole scene. [from memory]
- **Open gap 3: multi-user, consistent live edits to one shared splat.** Needs conflict resolution and syncing of per-Gaussian edits as diffs.
- **Open gap 4: evaluation.** There is no benchmark for edit latency vs. quality on indoor room-scale splats.

### Gaps
- Not checked: whether any 2026 SIGGRAPH Asia / NeurIPS 2026 paper claims real-time generative scene editing. Search coverage of late-2026 venues was limited.
- Not checked: commercial tools (World Labs Marble, Luma, Polycam, Niantic Scaniverse) and whether they offer live AI edits.
