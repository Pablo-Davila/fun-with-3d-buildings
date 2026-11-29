# Nobody has wired Jev to a splat yet

**Nothing found uses Jev, or any other "System 1" fast-decision model, to make live changes to a Gaussian splat scene.** Jev (TypeSafe AI, early access since 2026-09-15) has only been shown on games and simple simulators. In every demo it read text state and picked from a small set of actions. The pieces of the idea do exist, spread over four groups. **Web splat engines** (Spark, PlayCanvas) can already edit individual splats every frame, and **SuperSplat 3.7** ships 24 tools an AI agent can call to select, delete, move and recolour splats. **Research LLM-agent editors** (AgentEditor, REALM, SIMSplat, LIVE-GS) run one request at a time, not as a continuous loop. **World models** (Genie 4, Mirage 2, Odyssey-2) change a scene seeded from a real photo or 360° pano live at 15–25 fps, but they output only video. **Splat-based robot simulators** (GaussGym, NavGSim, DISCOVERSE, Real-is-Sim) run fast policies inside splat worlds, but the "world update" there is just pre-cut objects moved by a physics engine. Nobody has closed the loop: a fast typed-decision model choosing edits that are applied live, and shared between users, in a real captured indoor splat. The team already has most of that loop: a three.js splat viewer, Firebase multiplayer from graffiti, and a navigation graph. Most Jev performance numbers come only from the vendor, and no independent benchmark exists.

Tags used below: **[vendor]** = claim only from the company or its investors. **[unverified]** = from a secondary source or search snippet, or a link the researchers did not re-check.

## Jev is a 70–500 ms typed-decision API, demoed only on games

Jev is a hosted, closed model that TypeSafe calls the first "System One Model". You send it unstructured `state` plus typed questions. It returns typed answers (Choice with up to 255 options, Score, a 0–1 true/false value, or an image Box), each with calibrated probabilities. It never generates free text ([TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev); [docs](https://docs.typesafe.ai/introduction)). The claimed numbers are **70–500 ms per call, 40–200× faster than frontier LLMs, and $0.042 per million input tokens** [vendor]. The launch post itself admits it "cannot prove" the price isn't subsidized. The only accuracy numbers are agreement with GPT-6 Astra and Fable 5.1 on TypeSafe's own workflows ([TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)). An independent survey confirms that no controlled benchmarks have been published ([arXiv 2610.33775](https://arxiv.org/abs/2610.33775)). The architecture ("parallel sampler", trained with "RLCD") is not disclosed. The company reportedly raised $40M, but sources disagree on the round: an [HPCwire headline](https://www.hpcwire.com/aiwire/2026/09/16/typesafe-ai-emerges-from-stealth-with-40m-in-funding-with-new-model-for-composable-ai/) [unverified, page blocked] versus a [Sequoia](https://sequoiacap.com/article/typesafe-the-jevolution) Series A post.

**Image input arrived after launch and is still beta.** It takes PNG/JPEG between 280 and 1568 px per side, needs a `TypeSafe-Danger-Zone-Images: true` header on every request, and the Box answer is labelled "Dreamer-ready", not production-ready ([Images docs](https://docs.typesafe.ai/images.md)). The Doom launch demo used text state, "not on images (yet…)". At 70–500 ms per call, one client gets about 2–14 decisions per second. That is fast enough to drive discrete scene edits, far too slow for frame-rate control, and Jev cannot produce geometry at all.

| Jev demo | What it controlled | Source |
|---|---|---|
| Doom, Wikiracing (official) | Text state, ~10 queries/s, ~$7/h [vendor] | [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev) |
| Doom E1M1 (community) | Combat actions while the game keeps running | [Featherless](https://featherless.ai/simple-jev/cool-demo/doom/) |
| Minecraft, Subway Surfers, driving sim, drone course | Text state, small action sets; numbers self-reported | [MindStudio](https://www.mindstudio.ai/blog/jev-real-time-game-demos) |
| Minecraft combat at ~24 ms/decision (Hao AI Lab) | [unverified, article unreadable] | [RuntimeWire](https://runtimewire.com/article/typesafe-jev-minecraft-24ms-demo) |
| RoboJEV | Franka arm in MuJoCo from simulator state (no camera); claims 10/10 pick-and-place | [GitHub](https://github.com/lykycy123/RoboJEV/wiki) |
| "Super Mario multiverses", news re-ranking | Mentioned only by an investor [vendor] | [Sequoia](https://sequoiacap.com/article/typesafe-the-jevolution) |

**Getting access is the main risk for a 3–4 week project.** You can call Jev through the direct REST API with Python/TS SDKs ([Quickstart](https://docs.typesafe.ai/quickstart)), [Vercel AI Gateway](https://vercel.com/changelog/typesafe-ai-jev-now-available-on-ai-gateway) (`typesafe-ai/jev`), or [OpenRouter](https://openrouter.ai/typesafe/jev-router) (`typesafe/jev-router`). Adapters exist for [TanStack AI](https://tanstack.com/ai/latest/docs/adapters/typesafe) and [Arize Phoenix](https://arize.com/docs/phoenix/integrations/llm-providers/typesafe.md), and there is an official [agent skill](https://github.com/typesafe-ai/skills/blob/main/skills/typesafe-ai/SKILL.md). On the other hand, one user reports a 403 on the free Vercel Hobby plan ([Vercel community](https://community.vercel.com/t/ai-gateway-jev-returns-403-no-providers-available-on-hobby-team/49885)), and one guide says direct signups are paused ([Hakky](https://book.st-hakky.com/en/data-science/jev-usage-openrouter-vercel)) [unverified]. Sequoia's claim that Jev was "fastest-adopted in Vercel AI Gateway history" is [vendor].

## Robotics "System 1" means 200 Hz motor control, not scene editing

In robotics, "System 1/System 2" means a slow vision-language planner (~7–10 Hz) feeding a small fast motor policy (120–200 Hz). None of these models has been used to edit scenes. They output robot actions.

| Model | System 1 / System 2 | Access | Source |
|---|---|---|---|
| Figure Helix | 80M policy at 200 Hz under a 7B VLM at 7–9 Hz | Closed | [Figure](https://www.figure.ai/news/helix) |
| NVIDIA GR00T N1 (later 1.7, 2) | Diffusion transformer at 120 Hz under an Eagle VLM | Open weights (N1-2B) | [arXiv 2503.14734](https://arxiv.org/abs/2503.14734); [GR00T info](https://developer.nvidia.com/isaac/gr00t/llm-info.md) |
| Physical Intelligence π0 / π0.5 + Hi Robot | π0 is the reactive S1; Hi Robot is the VLM planner | Open (openpi) | [openpi](https://github.com/Physical-Intelligence/openpi); [Hi Robot](https://pi.website/research/hirobot) |
| Gemini Robotics 1.5 + ER 1.5 | ER plans; the action model acts | ER 1.5 in the Gemini API (preview); action model partners only | [DeepMind](https://deepmind.google/discover/blog/gemini-robotics-15-brings-ai-agents-into-the-physical-world/); [API docs](https://ai.google.dev/gemini-api/docs/models/gemini-robotics-er-1.5-preview) |
| Gemini Robotics On-Device (2) | On-robot model | Trusted testers | [Model card](https://deepmind.google/models/model-cards/gemini-robotics-on-device-2/) |
| Liquid AI LFM2.5-VL-3B | Small open VLM for latency-sensitive tasks | Open weights (GGUF/ONNX/MLX) | [HF blog](https://huggingface.co/blog/LiquidAI/lfm2-5-vl-3b) |

The software meaning of "System 1", which is Jev's meaning, covers fast discrete decision functions: encoder classifiers, reward models, non-autoregressive decision engines, contrastive models and extraction models ([arXiv 2610.33775](https://arxiv.org/abs/2610.33775)). For "pick the next edit at a few Hz", this meaning fits better than the robotics one. A local open VLM or a CLIP-style classifier is a realistic fallback if Jev access fails.

## Live splat edits already exist, as long as they are geometric

What makes an edit fast is its type, not the AI model choosing it. **Selecting, deleting, moving and recolouring existing Gaussians takes milliseconds.** Edits that invent new content or fill holes still take seconds to minutes.

### Engines and editors that expose per-splat hooks

| Tool | Live-edit capability | Notes | Source |
|---|---|---|---|
| **Spark** (World Labs, three.js) | `SplatEdit`/SDF region edits, "dyno" GPU shader graphs, skinning, multiple `SplatMesh`es | MIT; reads .ply; npm 2.1.0 vs README 2.4.0 (conflict); SDF edits are evaluated at splat centres | [GitHub](https://github.com/sparkjsdev/spark); [System design](https://sparkjs.dev/docs/system-design/); [Spark 2.0](https://worldlabs.ai/blog/spark-2.0) |
| **SuperSplat 3.7+** (PlayCanvas) | **24 WebMCP agent tools** (3.7.0, 2026-10-26): select by region or property, delete, hide, duplicate, transform, recolour, export; 3.8 adds timeline/camera | MIT; WebGPU-only since 3.0; tool list comes from an aggregator [unverified] | [radiancefields](https://radiancefields.com/platforms/supersplat); [GitHub](https://github.com/playcanvas/supersplat) |
| PlayCanvas Engine | `gsplatModifyVS/PS` per-splat shader chunks; `GSplatProcessor` (beta) | APIs change between versions | [Custom shaders](https://developer.playcanvas.com/user-manual/gaussian-splatting/building/custom-shaders/); [GSplatProcessor](https://api.playcanvas.com/engine/classes/GSplatProcessor.html) |
| Babylon.js | `keepInRam` + `updateData` CPU buffer edits | Coarser than shader hooks | [Docs](https://doc.babylonjs.com/features/featuresDeepDive/mesh/gaussianSplatting) |
| splatviz / gsplat + Viser | Python edits to Gaussian tensors at runtime, server-rendered | For Python decision models | [splatviz](https://github.com/Florian-Barthel/splatviz); [Viser](https://github.com/nerfstudio-project/viser) |
| LichtFeld Studio | Selection, transforms, MCP tools + embedded Python | Only a fork was found | [Fork](https://github.com/Gmingxin/LichtFeld-Studio) |
| gsplat.js, Gausseous, splatcarve | Web editor demo; Spark-based SDF cut/colourize; per-fragment carving | Community projects | [gsplat.js](https://github.com/huggingface/gsplat.js/); [Gausseous](https://github.com/quixbrics/gausseous); [splatcarve](https://github.com/stevekwon211/splatcarve) |
| Unity / Unreal plugins | Select/delete/transform only | Semantic edits are still research | [radiancefields](https://radiancefields.com/3d-gaussian-splatting-engine-support); [Unity plugin](https://github.com/aras-p/UnityGaussianSplatting) |

The team's `gaussian-splats-3d` library points users to Spark in its own README, and a tutorial calls it dormant ([README](https://raw.githubusercontent.com/mkkellogg/GaussianSplats3D/main/README.md); [tutorial](https://masterallarts.pages.dev/learn/threejs-from-zero/s11-10-spark-splat-renderer/)) [unverified]. A community Claude Code skill documents Spark's edit API ([shi3z/sparkjs-skill](https://github.com/shi3z/sparkjs-skill)).

### Research editors sorted by speed

| Speed | Methods |
|---|---|
| **Milliseconds** (select/query) | LangSplatV2: 384.6 FPS text queries ([arXiv 2507.07136](https://arxiv.org/abs/2507.07136)); SAGA: segmentation "within 4 ms" ([arXiv 2312.00860](https://arxiv.org/abs/2312.00860)); Gaussian Grouping ([arXiv 2312.00732](https://arxiv.org/abs/2312.00732)) [unverified]; LangSplat ([arXiv 2312.16084](https://arxiv.org/abs/2312.16084)) [unverified]; Feature 3DGS ([arXiv 2312.03203](https://arxiv.org/abs/2312.03203)) [unverified] |
| **Real-time / interactive** (recolour, move, delete) | ReCoGS, code public ([arXiv 2511.18441](https://arxiv.org/html/2511.18441); [code](https://github.com/loryruta/recogs)); palette recolouring ([arXiv 2609.03897](https://arxiv.org/abs/2609.03897)); 3DSceneEditor, "interactive-rate" with no number ([arXiv 2412.01583](https://arxiv.org/abs/2412.01583)); Point'n Move ([arXiv 2311.16737](https://arxiv.org/pdf/2311.16737)); ArtisanGS selection ([arXiv 2602.10173](https://arxiv.org/pdf/2602.10173)); GaussianDS text-pruning removal ([arXiv 2609.27850](https://arxiv.org/pdf/2609.27850)); StyleGaussian ([arXiv 2403.07807](https://arxiv.org/abs/2403.07807)) [unverified] |
| **Seconds** (feed-forward generative, mostly object-scale, no code) | VF-Editor, ~0.3 s [unverified snippet] ([arXiv 2602.11638](https://arxiv.org/abs/2602.11638)); VGGT-Edit, "near-instant" vs 2–5 s (conflict) ([arXiv 2605.15186](https://arxiv.org/abs/2605.15186)); SplatPainter ([arXiv 2512.05354](https://arxiv.org/abs/2512.05354)); also [2512.13678](https://arxiv.org/pdf/2512.13678), [2605.27351](https://arxiv.org/pdf/2605.27351), [VidEdit3D](https://arxiv.org/pdf/2610.35756), [UMAS3D](https://arxiv.org/pdf/2610.15533), [Edit in 2D, Verify in 3D](https://arxiv.org/pdf/2603.03143) (speeds unknown) |
| **Minutes** (diffusion-guided) | DGE ~4 min, EditSplat ~6 min, ICE-G ~21 min (timings from [ReCoGS](https://arxiv.org/html/2511.18441)); GaussianEditor ([arXiv 2311.14521](https://arxiv.org/abs/2311.14521); [code](https://github.com/buaacyw/GaussianEditor)); Instruct-GS2GS, native to nerfstudio ([docs](https://docs.nerf.studio/nerfology/methods/igs2gs.html)) [unverified]; GaussCtrl ([arXiv 2403.08733](https://arxiv.org/abs/2403.08733)) [unverified]; TIP-Editor ([arXiv 2401.14828](https://arxiv.org/abs/2401.14828)) [unverified]; TIGER ([arXiv 2405.14455](https://arxiv.org/pdf/2405.14455)); Inpaint360GS ([arXiv 2511.06457](https://arxiv.org/abs/2511.06457)); OVR-GS ([PubMed](https://pubmed.ncbi.nlm.nih.gov/42655566/)) |

### LLM/agent-driven editors: planners calling splat tools, per request

| System | How the model drives edits | Live? | Source |
|---|---|---|---|
| AgentEditor (CGF 2026) | Closed loop: edits, measures semantic degradation, fine-tunes | Latency unknown (paywalled) | [Wiley](https://onlinelibrary.wiley.com/doi/10.1111/cgf.70532) |
| REALM (CVPR 2026) | MLLM grounds targets over rendered views, then removes/replaces/restyles | No latency reported | [arXiv 2510.16410](https://arxiv.org/abs/2510.16410) |
| SIMSplat | LLM agent edits a Gaussian scene graph (driving scenes) | Per request | [arXiv 2510.02469](https://arxiv.org/pdf/2510.02469) |
| NLI4VolVis / Super-Gaussian (VR) | Multi-agent function calling into editable 3DGS (volume visualization) | "Real-time editing" claimed | [arXiv 2507.12621](https://arxiv.org/html/2507.12621v1); [arXiv 2608.04475](https://arxiv.org/html/2608.04475) |
| LIVE-GS | LLM picks physics interactions in VR splats | LLM-speed | [arXiv 2412.09176](https://arxiv.org/pdf/2412.09176) |
| Chat-Edit-3D++, MorphoSim | LLM 3D/4D editing; language-guided 4D world simulator | Real-time status unverified | [arXiv 2608.29137](https://arxiv.org/pdf/2608.29137); [arXiv 2510.04390](https://arxiv.org/pdf/2510.04390) |
| gaussian-splats-to-3d-scenes | Room splat → SAM2+VLM objects; LLM emits relations, a solver places objects | Open code | [GitHub](https://github.com/Soorya2201/gaussian-splats-to-3d-scenes) |
| SpAItial MCP / Claude plugin | Agent creates or edits worlds from prompt or 360° pano | **5–10 min**; regenerates the world instead of editing it | [radiancefields](https://radiancefields.com/spaitial-ships-claude-plugin-and-hosted-mcp-server-for-gaussian-splatting-worlds); [MCP docs](https://docs.spaitial.ai/api/mcp-server) |

All of these share one pattern: **the model picks targets and operations, and ordinary geometry code carries them out**. The room-rearrangement project makes this explicit by never letting the LLM output coordinates. That matches the project's rule that the LLM never computes routes.

## World models change scenes live but leave no splat behind

World models split into two kinds. Video world models stream 15–25 fps from a real image and accept live text, but they export no 3D. Splat generators leave a persistent asset but take seconds to minutes and do not react live.

| System | Starts from real capture? | Output | Live speed | Access | Source |
|---|---|---|---|---|---|
| **Genie 4 / Project Genie** | Yes: photo, and **360° pano seeds** (Genie 3, Nov 2026) | Video only | 720p, 24 fps; live text edits mid-session | Gemini API paid tier, ~$0.10/s [unverified]; Project Genie needs AI Ultra (US) | [Google blog](https://blog.google/innovation-and-ai/models-and-research/google-deepmind/genie-4-now-available-project-genie/); [Dev blog](https://blog.google/innovation-and-ai/technology/developers-tools/genie-4-in-gemini-api/) |
| Mirage 2 (Dynamics Lab) | Yes: photo + chat edits | Video | ~200 ms latency | Browser demo | [The Decoder](https://the-decoder.com/mirage-2-allows-users-to-turn-sketches-and-photos-into-interactive-game-worlds/) |
| Odyssey-2 | Image | Video | ~20 fps (Pro 720p/22 fps) | API + SDKs | [Odyssey](https://odyssey.ml/introducing-odyssey-2) |
| Decart Oasis 3 / Mirage LSD | Driving; live video restyle | Video | Real-time | API, $0.02/s | [TechCrunch](https://techcrunch.com/2026/06/10/decarts-new-world-model-can-simulate-hours-of-photorealistic-driving-with-some-caveats/); [Mirage](https://about.decart.ai/publications/mirage) [unverified] |
| Matrix-Game 2.0; LingBot-World | Image | Video | 25 fps; long-horizon | Open weights | [arXiv 2508.13009](https://arxiv.org/abs/2508.13009v2); [HF](https://huggingface.co/robbyant/lingbot-world) |
| Yan, Hunyuan-GameCraft, HY-WorldPlay, Muse/WHAM, Cosmos, GAIA-2 | Various | Video | Yan claims 1080p/60 fps | Mixed | [Yan](https://arxiv.org/abs/2508.08601), [GameCraft](https://arxiv.org/abs/2506.17201), [WorldPlay](https://github.com/Tencent-Hunyuan/HY-WorldPlay), [WHAM](https://huggingface.co/microsoft/wham), [Cosmos](https://github.com/nvidia-cosmos), [GAIA-2](https://arxiv.org/abs/2503.20523) [all unverified] |
| World Labs RTFM / **Frameboy** | Viewfinder scenes from real photos | Frames with depth, no export | Up to 15 fps; camera movement only | Public preview | [RTFM](https://www.worldlabs.ai/blog/rtfm); [Frameboy](https://www.worldlabs.ai/blog/atlas-realtime) |
| World Labs **Marble / Atlas** | Photos (Viewfinder, closed beta) | **Splats** (.spz/.ply), meshes | Async; Chisel/Relight are authoring tools | World API, Atlas API | [Atlas](https://www.worldlabs.ai/atlas); [World API](https://www.worldlabs.ai/blog/announcing-the-world-api); [Marble](https://www.worldlabs.ai/blog/marble-world-model) |
| Tencent **HY-World 2.0** (WorldMirror 2.0) | Multi-view images/video | 3DGS, mesh, point cloud | One forward pass for reconstruction | Open | [GitHub](https://github.com/Tencent-Hunyuan/HY-World-2.0) |
| **Apple SHARP** | Single photo | Metric 3DGS .ply | **<1 s on A100**; runs on Mac MPS | Open | [arXiv 2512.10685](https://arxiv.org/html/2512.10685v1); [GitHub](https://github.com/apple/ml-sharp) |
| NVIDIA Lyra | Image/text | 3DGS | Feed-forward | Open (license conflict) | [arXiv 2509.19296](https://arxiv.org/abs/2509.19296v1) |
| WonderWorld, WonderPlay, AnySplat, Voyager | Single image / unposed views | Splats/surfels, RGB-D | ~10 s per chunk (WonderWorld) | Research | [WonderWorld](https://arxiv.org/abs/2406.09394), [WonderPlay](https://arxiv.org/abs/2505.18151), [AnySplat](https://arxiv.org/abs/2505.23716), [Voyager](https://arxiv.org/abs/2506.04225) [all unverified] |

**One research line connects the two kinds.** **L3G-World** (KAIST, 2026-10-29) is an action-conditioned world model that stores its memory as latent 3D Gaussians and runs in real time at 9 fps, but only on generated scenes and with no stated code release ([arXiv 2610.40614](https://arxiv.org/abs/2610.40614)). Related work includes VMem ([arXiv 2506.18903](https://arxiv.org/abs/2506.18903)) [unverified], DSG-World ([arXiv 2506.05217](https://arxiv.org/pdf/2506.05217)), Visionary as a WebGPU "world model carrier" ([arXiv 2512.08478](https://arxiv.org/pdf/2512.08478)), and a SIGGRAPH 2026 course on the topic ([ACM](https://dl.acm.org/doi/10.1145/3799820.3820876)). For the team's panos, Genie is the fastest way to show "real pano → live text change". Nothing it produces can be written back into the splat, though.

## Agents act inside splat worlds through physics proxies

Robotics has closed the loop between a fast policy and a splat world. The trick is the same everywhere: **physics runs on meshes or rigid bodies, and the Gaussians only render** them. The reconstructed room itself never changes.

| System | Loop | Speed | Source |
|---|---|---|---|
| **GaussGym** (UC Berkeley) | RL locomotion/navigation from pixels in 3DGS + IsaacGym; stair climbing transfers to a real robot | >100k steps/s (OpenReview TL;DR says >1M FPS, conflict) | [arXiv 2510.15352](https://arxiv.org/abs/2510.15352); [OpenReview](https://openreview.net/forum?id=w1xbvA3rBk) |
| **NavGSim** | Navigation sim on hierarchical 3DGS; navigable area extracted from the Gaussians; VLA fine-tuned in it | Hundreds of m² | [arXiv 2603.15186](https://arxiv.org/abs/2603.15186) |
| DISCOVERSE / GS-Playground | 3DGS rendering + MuJoCo physics | 650 FPS (5 RGB-D cameras); ~10⁴ FPS over 2048 envs | [arXiv 2507.21981](https://arxiv.org/pdf/2507.21981); [GitHub](https://github.com/discoverse-dev/DISCOVERSE); [arXiv 2604.25459](https://arxiv.org/html/2604.25459v1) |
| Real-is-Sim | Policy acts on a Gaussian digital twin synced to the real robot | 60 Hz | [arXiv 2504.03597](https://arxiv.org/abs/2504.03597) |
| SplatSim; RL-GSBridge; RoboGSim | Splat-rendered manipulation sims | SplatSim 86.25% zero-shot real success | [SplatSim](https://openreview.net/pdf?id=UPEkp5NCx4); [RL-GSBridge](https://arxiv.org/pdf/2409.20291); [RoboGSim](https://arxiv.org/pdf/2411.11839) |
| NVIDIA NuRec / Isaac Sim | Gaussian reconstruction → USD; a collider mesh is required | — | [NuRec](https://developer.nvidia.com/omniverse/nurec); [NVIDIA blog](https://developer.nvidia.com/blog/reconstruct-a-scene-in-nvidia-isaac-sim-using-only-a-smartphone/) |
| Mirage2Matter; RoboPearls; GS + Warp soft-body | Splat worlds for VLA data; editable video sim; 5–30 FPS soft-body | — | [arXiv 2602.00096](https://arxiv.org/html/2602.00096); [RoboPearls](https://openaccess.thecvf.com/content/ICCV2025/papers/Tao_RoboPearls_Editable_Video_Simulation_for_Robot_Manipulation_ICCV_2025_paper.pdf); [arXiv 2511.04665](https://arxiv.org/pdf/2511.04665) |
| VR-GS; GS-Verse; SplatXR | Interactive physics in VR (XPBD / mesh proxies / mesh colliders) | VR-GS 24–161 FPS | [VR-GS](https://arxiv.org/pdf/2401.16663); [GS-Verse](https://arxiv.org/pdf/2510.11878); [SplatXR](https://arxiv.org/pdf/2610.26338) |
| Marble + Spark + Rapier examples | Characters and physics in a browser splat via exported colliders | Browser real-time | [World Labs docs](https://docs.worldlabs.ai/api/interactive-world-examples) |
| Niantic Spatial | Object Interaction beta (movable objects with collision), splat relighting beta | — | [Nov roundup](https://radiancefields.substack.com/p/november-in-gaussian-splatting-industry); [Relighting](https://www.nianticspatial.com/blog/introducing-gaussian-splat-relighting) |

Per-Gaussian continuum physics gives the most realistic deformation, but it is **offline or near-interactive and object-scale**. Examples: PhysGaussian ([arXiv 2311.12198](https://arxiv.org/pdf/2311.12198)), OmniPhysGS ([code](https://github.com/wgsxm/omniphysgs)), PhysDreamer ([paper](https://physdreamer.github.io/papers/physdreamer_paper.pdf)) and PhysGen3D ([arXiv 2503.20746](https://arxiv.org/abs/2503.20746)). A scene-level variant exists only as a title ([arXiv 2606.21753](https://arxiv.org/pdf/2606.21753)) [unverified]. A curated index is [Awesome-Physically-Interactive-World-Models](https://github.com/HaoqinHong/Awesome-Physically-Interactive-World-Models). Live camera-driven splat updating (GS-SLAM) is a separate, heavier pipeline that needs depth or a CUDA GPU. GS-ICP SLAM reaches 107 FPS with RGB-D ([arXiv 2403.12550](https://arxiv.org/pdf/2403.12550)).

## What doesn't exist yet

| Gap | Closest existing work | Why it's still open |
|---|---|---|
| **A fast decision model (Jev-class) driving live splat edits** | Jev game demos; SuperSplat WebMCP (LLM-driven) | No source pairs them; Jev has never touched 3D |
| **Continuous agent editing of a large real indoor splat** | AgentEditor, REALM, SIMSplat | All run per request, on benchmark or driving scenes, with no latency reported |
| **World-model edits that persist in a captured splat** | Genie 4 (video only), L3G-World (generated scenes, 9 fps) | Video can't be written back; splat generators take seconds to minutes |
| **Multi-user live splat editing** | SuperSplat (per-tab undo only); the team's graffiti app | No paper or product found |
| **Semantic "change object X" in a viewer, in real time** | LangSplatV2/SAGA selection, offline | No shipped viewer maps names to Gaussian subsets live |
| **Physically consistent edits** (hole filling, shadows, lighting) | Inpaint360GS (minutes), Niantic relighting (beta) | Moved splats keep their baked-in lighting; per-Gaussian physics is too slow at room scale |
| **Tying edits to a navigation graph** | NavGSim (navigable areas, no edits) | Not found |
| **Benchmarks for decision → edit → render latency** | GaussianBench (physics fidelity only) ([arXiv 2610.10554](https://arxiv.org/pdf/2610.10554)) | Not found |

Indoor captures make every gap harder. Glass, sparse and shiny floors, floaters, and split-level floors (like Grimes, with its reflection layer 0.5 m below the floor) fall outside what most methods were tested on: LERF, MipNeRF360 and object assets.

## Conclusion

The bottleneck in this space is not the speed of the decision model. It is that **splats have no object identity, no collision and no editable lighting**. Every live system gets around this by keeping edits geometric and cheap (selecting, hiding, moving, tinting) or by moving the "change" into a video model that leaves nothing behind. So a fast model like Jev only becomes useful once a scene has a typed vocabulary of edits for it to choose from. Building that vocabulary for a real building (per-Gaussian labels, regions tied to graph nodes, a collider from the occupancy grid) is the actual research contribution, and the team's existing pipeline already produces most of it.

Jev's value here is speed and calibrated typed outputs, not intelligence: a few decisions per second over a fixed menu, with probabilities that can gate risky edits. Its access and accuracy are unproven, so any design should treat the decider as swappable (Jev, a local VLM, or an LLM with JSON output) and keep the edit execution deterministic.

## What exists, in brief

| Category | Exists? | Best examples |
|---|---|---|
| Jev / System-1 decision APIs | Yes, games and sims only | Jev Doom/Minecraft/RoboJEV demos |
| Robotics System-1 policies | Yes, robot control only | Helix, GR00T, π0, Gemini Robotics |
| Programmable live splat engines | Yes, open source | Spark, PlayCanvas, SuperSplat WebMCP |
| Fast splat selection/recolour | Yes, research code | LangSplatV2, SAGA, ReCoGS |
| Generative splat editing | Yes, but seconds to minutes | VF-Editor, VGGT-Edit, GaussianEditor, DGE |
| LLM-agent splat editors | Yes, per request | AgentEditor, REALM, SIMSplat, LIVE-GS |
| Live world models from real images/panos | Yes, video only | Genie 4, Mirage 2, Odyssey-2 |
| Fast image → splat generators | Yes | SHARP, HY-World 2.0, Marble/Atlas |
| Policies acting in splat worlds | Yes, via physics proxies | GaussGym, NavGSim, DISCOVERSE |
| **Fast decision model + live, shared edits to a real splat** | **No** | none |
