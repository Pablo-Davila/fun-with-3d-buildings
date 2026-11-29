# Interactive world models and their relation to Gaussian splats and real captured scenes (state as of 2026-11-27)

Note on sourcing: items marked "(prior knowledge, pre-mid-2026)" come from the researcher's background knowledge and were not re-fetched in this session; the URL is the canonical page, and these should be spot-checked before quoting exact numbers. Everything else was verified with a search or page fetch on 2026-11-27.

## Q1. Which world models can start from a real captured scene (photos, 360 panos, or an existing splat) and then change it live in response to an action or text?

### Takeaway
As of late Nov 2026, the only systems that both (a) start from a user's real photo / 360 pano and (b) change the scene live from text are video-frame world models: Google Project Genie (Genie 3 now accepts 360 panorama seeds plus real-time promptable events; Genie 4 adds live text edits, released Nov 18-19, 2026) and Dynamics Lab Mirage 2 (photo upload + chat edits). World Labs (Atlas/Viewfinder/Frameboy, Marble) reconstructs or generates from real photos and outputs splats, but its live mode is camera navigation, not live text-driven change. No system found starts from an existing user splat (e.g., a nerfstudio .ply) and edits it live with a generative world model.

### Cited Findings
**Google DeepMind Genie line**
- Genie 2 (Dec 4, 2024): foundation world model generating playable 3D-looking worlds from a single image prompt; research only (prior knowledge, pre-mid-2026) — [DeepMind blog](https://deepmind.google/discover/blog/genie-2-a-large-scale-foundation-world-model/)
- Genie 3 (announced Aug 5, 2025): real-time 720p at 24 fps, consistency for a few minutes, "promptable world events" via text (prior knowledge, pre-mid-2026) — [DeepMind blog](https://deepmind.google/discover/blog/genie-3-a-new-frontier-for-world-models/)
- Project Genie launched Jan 29, 2026 to US Google AI Ultra subscribers (18+), built on Genie 3; generations limited to 60 s; promptable mid-exploration events were not yet included at launch — [Google blog](https://blog.google/innovation-and-ai/models-and-research/google-deepmind/project-genie/); [TechCrunch, Jan 29 2026](https://techcrunch.com/2026/01/29/i-built-marshmallow-castles-in-googles-new-ai-world-generator-project-genie)
- Project Genie help page says users can upload an image in addition to a text prompt — [Google Labs Help](https://support.google.com/labs/answer/16875695?hl=en)
- Nov 18, 2026 Project Genie update: Genie 3 sessions up to 3 min (from 60 s), world chaining, **360-degree panorama images can seed new worlds**, real-time in-world events triggered by natural-language prompts; Genie 4 lets you edit a world in real time by typing prompts mid-session (weather, add character, redirect action) with native audio; mentions a "Living Memory" gallery world that turns personal photos into explorable spaces; rolling out to Google AI Ultra, Pro on waitlist; no 3D export mentioned — [Google blog, Nov 18 2026](https://blog.google/innovation-and-ai/models-and-research/google-deepmind/genie-4-now-available-project-genie/)
- Genie 4 first announced in research preview ~Oct 27, 2026 (audio, more realistic worlds, real-time steering) — [TechCrunch, Oct 27 2026](https://techcrunch.com/2026/10/27/googles-genie-4-world-model-adds-audio-more-realistic-worlds-and-real-time-steering/)

**Dynamics Lab Mirage 2 (Aug 2025)**
- Real-time generative world engine; users upload an image (sketch, concept art, photo) plus text and get a playable world; worlds can be modified via chat during play; ~200 ms latency; sessions >10 min; weak control precision and occasional sudden scene changes; public browser demo — [The Decoder](https://the-decoder.com/mirage-2-allows-users-to-turn-sketches-and-photos-into-interactive-game-worlds/); [Gigazine](https://www.gigazine.net/gsc_news/en/20250825-ai-generative-world-mirage-2)

**World Labs (now part of AMD, announced Sep 28, 2026)**
- RTFM (Oct 16, 2025): research preview of a real-time frame model that generates video as you interact — [World Labs blog](https://www.worldlabs.ai/blog/rtfm). Sources conflict on whether RTFM was integrated into Marble: [Contrary Research](https://research.contrary.com/reports/world-labs) says yes; TechCrunch describes it as separate from Marble — [TechCrunch](https://techcrunch.com/?p=3066962)
- Atlas (intro Sep 1, 2026; release Nov 12, 2026): "generate and reconstruct worlds"; **Viewfinder** reconstructs a scene from photos (real or generated); **Chisel** for controllable scene building/grayboxing; **Relight** changes lighting of splats; **Splats to Mesh**; Developer API and Blender integration; try at atlas.worldlabs.ai; no open weights or pricing mentioned — [World Labs Atlas page](https://www.worldlabs.ai/atlas); [Blog index](https://www.worldlabs.ai/blog)
- Frameboy (Nov 5, 2026): research-preview real-time Atlas variant, **up to 15 fps** streamed from cloud GPUs to browser; interaction is camera movement; Atlas can use multiview captures of real places; scenes built in Viewfinder (closed beta, waitlist) can seed a Frameboy session; no text-prompting within Frameboy described — [World Labs blog](https://www.worldlabs.ai/blog/atlas-realtime)
- World API (Jan 21, 2026): public API generating explorable 3D worlds from text, images, and video — [World Labs blog](https://www.worldlabs.ai/blog/announcing-the-world-api)
- Marble GA Nov 12, 2025; Marble 1.1 / 1.1 Plus Apr 2, 2026 (auto-expanding worlds) — [World Labs blog](https://www.worldlabs.ai/blog/marble-world-model); [NYU Shanghai RITS](https://rits.shanghai.nyu.edu/ai/world-labs-releases-marble-1-1-auto-expanding-3d-world-generation)

**Tencent**
- HY-World 2.0 (Apr-May 2026, open): world *reconstruction* mode — WorldMirror 2.0 (~1.2B) predicts depth, normals, cameras, point clouds and 3DGS in one forward pass from **multi-view images or video**; world *generation* from text/single image via HY-Pano 2.0 (~80B) -> WorldNav -> WorldStereo 2.0 (~17B) -> WorldMirror 2.0 + 3DGS; first/third-person navigation with physics collision; "HY World 2.1" announced July 2026 with no details — [GitHub](https://github.com/Tencent-Hunyuan/HY-World-2.0); [HF](https://huggingface.co/tencent/HY-World-2.0); [Tech report PDF](https://3d-models.hunyuan.tencent.com/world/world2_0/HY_World_2_0.pdf)
- HunyuanWorld 1.0 (Jul 2025): panorama-centric text/image-to-3D-world (layered meshes) — [arXiv 2507.21809](https://arxiv.org/abs/2507.21809)

**Other video world models (image-start, action-driven)**
- Odyssey-2 (Oct 2025): general-purpose interactive video world model, new frame every ~50 ms (~20 fps); Odyssey-2 Pro 720p/22 fps via API with WebRTC streaming, JS/Python SDKs — [Odyssey](https://odyssey.ml/introducing-odyssey-2); [eWeek](https://www.eweek.com/news/interactive-world-model-apis-neuron/). Odyssey-1 (May 2025) was trained on real-world captures from a backpack camera rig — [TechCrunch](https://techcrunch.com/2025/05/28/odysseys-new-ai-model-streams-3d-interactive-worlds). Odyssey-2 Max (~50 ms/frame, private beta Apr 2026) only in a single unofficial blog — [noqta.tn](https://noqta.tn/en/blog/odyssey-2-max-world-models-real-time-simulation-2026) (unverified)
- Decart: Oasis (Oct 2024, real-time Minecraft-like world model, open 500M weights) (prior knowledge) — [Oasis project](https://oasis-model.github.io/); Mirage/LSD (Jul 2025) real-time autoregressive video-to-video transformation of live video/game feeds (prior knowledge) — [Decart Mirage](https://about.decart.ai/publications/mirage); Oasis 3 (Jun 2026) photorealistic driving world model via API at $0.02/s, degrades over long horizons — [TechCrunch, Jun 10 2026](https://techcrunch.com/2026/06/10/decarts-new-world-model-can-simulate-hours-of-photorealistic-driving-with-some-caveats/)
- Matrix-Game 2.0 (Skywork, Aug 2025): open weights/code, autoregressive interactive video from an input image at 25 fps, keyboard/mouse actions — [arXiv 2508.13009](https://arxiv.org/abs/2508.13009v2); [HF papers](https://huggingface.co/papers/2508.13009)
- LingBot-World (Robbyant/Ant Group, Jan 2026): open-sourced world simulator from video generation, code + weights released, general-domain, long-horizon — [arXiv 2601.20540](https://arxiv.org/html/2601.20540); [HF checkpoints](https://huggingface.co/robbyant/lingbot-world)
- Yan (Tencent, Aug 2025): "Foundational Interactive Video Generation"; claims real-time 1080p/60 fps AAA-game-style simulation with text-driven multimodal editing mid-play (prior knowledge, pre-mid-2026; weights status not verified) — [arXiv 2508.08601](https://arxiv.org/abs/2508.08601)
- Hunyuan-GameCraft (Jun 2025): action-controllable game video from an image (prior knowledge) — [arXiv 2506.17201](https://arxiv.org/abs/2506.17201); HY-WorldPlay (Dec 2025) real-time streaming world model with memory, open (prior knowledge) — [GitHub](https://github.com/Tencent-Hunyuan/HY-WorldPlay)
- Microsoft Muse / WHAM (Feb 2025): gameplay world-and-human-action model trained on Bleeding Edge; weights released on Azure AI Foundry / HF; game-specific, low-res (prior knowledge) — [Microsoft Research blog](https://www.microsoft.com/en-us/research/blog/introducing-muse-our-first-generative-ai-model-designed-for-gameplay-ideation/); [HF microsoft/wham](https://huggingface.co/microsoft/wham)
- NVIDIA Cosmos (Jan 2025 onward): open world foundation models (Predict/Transfer/Reason) for physical AI; Transfer can restyle/re-simulate real videos with control inputs (depth, segmentation); not real-time interactive (prior knowledge) — [GitHub nvidia-cosmos](https://github.com/nvidia-cosmos)
- Wayve GAIA-2 (Mar 2025): driving-scene generative world model conditioned on ego actions, agents, weather; not public (prior knowledge) — [arXiv 2503.20523](https://arxiv.org/abs/2503.20523)

### Inferences
- For the team's 360 panos of Grimes/Gateway, Project Genie (Genie 3 with panorama seed + promptable events) is the most direct "real pano -> live text-driven change" path today, but it outputs video only, so the change cannot be written back into the splat.
- World Labs Viewfinder/Atlas is the closest "real photos -> persistent splat" product with live (camera-only) exploration; its editing tools (Chisel, Relight) are authoring tools, not agent-driven live edits.
- HY-World 2.0's WorldMirror 2.0 is the most accessible open model that turns the team's own multi-view photos/video into 3DGS, but it is reconstruction, not live change.

### Gaps
- Whether the Genie 4 Gemini API accepts an image or 360 panorama as a starting frame (only Project Genie's consumer UI is documented to) — not confirmed.
- Whether Marble/World API accept 360 equirectangular panoramas directly — not confirmed in fetched pages.
- Whether Atlas Viewfinder accepts an existing user splat (.ply) as input — Atlas page mentions photos only.
- Wayve GAIA-3 or any 2026 Wayve release — not found.

## Q2. Which output persistent 3D (splats/meshes) vs. only video frames? What latency / frame rate?

### Takeaway
Two families: (1) frame-streaming world models (Genie 3/4, Odyssey, Decart, Mirage 2, Matrix-Game, LingBot, Yan, Muse, RTFM, Frameboy) give 15-25 fps (Yan claims 60) at ~720p but no exportable 3D; (2) 3D generators/reconstructors (Marble, Atlas, HY-World 2.0, Lyra, WonderWorld, SHARP, WorldMirror) output splats/meshes in seconds to minutes, then render at real-time rates in a standard splat viewer. A third, newer research family uses splats as *internal memory* for a video world model (L3G-World, 9 fps), which hints at bridging the two.

### Cited Findings
**Video-only (no persistent 3D export)**
- Genie 4 via Gemini API: continuous 720p at 24 fps with audio, keyboard + live text steering, WebRTC/WebSocket, model `models/genie-4` on v1beta Interactions API (Nov 19, 2026) — [Google developers blog](https://blog.google/innovation-and-ai/technology/developers-tools/genie-4-in-gemini-api/); [ai-tldr summary](https://ai-tldr.dev/releases/google-genie-4-gemini-api/)
- Project Genie update page mentions no 3D export — [Google blog](https://blog.google/innovation-and-ai/models-and-research/google-deepmind/genie-4-now-available-project-genie/)
- Odyssey-2: ~50 ms/frame (~20 fps); Pro 720p/22 fps — [Odyssey](https://odyssey.ml/introducing-odyssey-2); [eWeek](https://www.eweek.com/news/interactive-world-model-apis-neuron/)
- Matrix-Game 2.0: 25 fps — [arXiv 2508.13009](https://arxiv.org/abs/2508.13009v2)
- Mirage 2: ~200 ms latency — [The Decoder](https://the-decoder.com/mirage-2-allows-users-to-turn-sketches-and-photos-into-interactive-game-worlds/)
- Frameboy (Atlas real-time): up to 15 fps, cloud GPU, frames carry color + depth and are "3D-consistent" but no export described — [World Labs](https://www.worldlabs.ai/blog/atlas-realtime)
- RTFM: real-time on a single H100 (per Contrary) — [Contrary Research](https://research.contrary.com/reports/world-labs); [World Labs RTFM](https://www.worldlabs.ai/blog/rtfm)

**Persistent 3D output**
- Marble: exports Gaussian splats (.spz compressed native, .ply), meshes, or video — [NYU Shanghai RITS](https://rits.shanghai.nyu.edu/ai/world-labs-releases-marble-1-1-auto-expanding-3d-world-generation); [Contrary](https://research.contrary.com/reports/world-labs)
- Atlas: jointly generates views and geometry; outputs images, video, point clouds, or Gaussian splats; early access Sep 1, 2026 — [Sacra](https://sacra.com/c/world-labs/); Atlas tools output splats and meshes — [World Labs Atlas](https://www.worldlabs.ai/atlas)
- Spark (World Labs, open source, MIT): Three.js Gaussian splat renderer; Spark 2.0 (Apr 14, 2026) adds streamable level-of-detail 3DGS on the web — [World Labs blog](https://worldlabs.ai/blog/spark-2.0); repo (prior knowledge) [github.com/sparkjsdev/spark](https://github.com/sparkjsdev/spark)
- HY-World 2.0: meshes, 3DGS, point clouds, importable into Blender/Unity/Unreal/Isaac Sim; claims real-time rendering on consumer GPUs — [GitHub](https://github.com/Tencent-Hunyuan/HY-World-2.0)
- NVIDIA Lyra (arXiv Sep 23, 2025; ICLR 2026): self-distills a camera-controlled video diffusion model (Cosmos/GEN3C) into a feed-forward 3DGS decoder; single image or text -> 3D scene for real-time rendering; extends to 4D from monocular video; limited by teacher capacity; may fail on out-of-distribution real video; NVIDIA Open Model License on HF — [Project page](https://research.nvidia.com/labs/toronto-ai/lyra); [arXiv 2509.19296](https://arxiv.org/abs/2509.19296v1); [HF](https://huggingface.co/nvidia/Lyra/blob/refs%2Fpr%2F2/README.md)
- Apple SHARP (Dec 2025; ICLR 2026): single photo -> metric 3D Gaussians in <1 s on an A100 via one feed-forward pass; renders in real time from *nearby* viewpoints; code + checkpoint public (Apple AMLR license); `sharp predict` outputs .ply; prediction runs on CPU/CUDA/MPS — [arXiv 2512.10685](https://arxiv.org/html/2512.10685v1); [GitHub apple/ml-sharp](https://github.com/apple/ml-sharp); [HF apple/Sharp](https://huggingface.co/apple/Sharp)
- WonderWorld (CVPR 2025): interactive 3D scene generation from a single image; user-guided extension, ~10 s per new scene chunk using FLAGS (fast layered Gaussian surfels) (prior knowledge) — [arXiv 2406.09394](https://arxiv.org/abs/2406.09394)
- WonderPlay (ICCV 2025): single image + user actions (forces, wind, etc.) -> dynamic 3D scene via hybrid physics simulator + video generator, output in Gaussian-based representation (prior knowledge) — [arXiv 2505.18151](https://arxiv.org/abs/2505.18151)
- HunyuanWorld-Voyager (Sep 2025): world-consistent RGB-D video / 3D point-cloud sequences from a single image along a user-defined camera path; custom license; no splat export found — [CGWORLD](https://cgworld.jp/flashnews/01-202511-HunyuanWorld-Mirror.html); (prior knowledge) [arXiv 2506.04225](https://arxiv.org/abs/2506.04225)
- AnySplat (2025): feed-forward 3DGS from unposed multi-view images (prior knowledge) — [arXiv 2505.23716](https://arxiv.org/abs/2505.23716)

**Splats (or 3D) as memory for video world models**
- L3G-World (arXiv 2610.40614, Oct 29, 2026, KAIST): interactive action-conditioned world model with Latent 3D Gaussian Memory; each Gaussian stores a VAE latent and is rendered directly into the DiT latent space; adds Gaussians only in newly observed regions; up to 38.6x fewer primitives, 3.2x faster memory updates, 359x faster memory rendering than the best prior 3D-memory baseline; **real-time at 9 fps**; code release not stated — [arXiv](https://arxiv.org/abs/2610.40614); [project page](https://cvlab-kaist.github.io/L3G-World/)
- VMem (2025): surfel-indexed view memory for consistent scene exploration with video diffusion (prior knowledge) — [arXiv 2506.18903](https://arxiv.org/abs/2506.18903)
- DSG-World (Jun 2025): 3D Gaussian world model learned from dual-state videos — [arXiv 2506.05217](https://arxiv.org/pdf/2506.05217)
- Visionary (Dec 2025): WebGPU Gaussian splatting platform positioned as a "world model carrier" — [arXiv 2512.08478](https://arxiv.org/pdf/2512.08478)
- SIGGRAPH 2026 course "Powered By Gaussian Splats: From World Models to 3D Interactive Worlds" — [ACM DL](https://dl.acm.org/doi/10.1145/3799820.3820876)

### Inferences
- The fastest live-change loop that keeps a persistent splat is not a world model but a feed-forward splat generator (SHARP <1 s, WorldMirror one forward pass) fed by a frame from a world model or an edited image, then merged into the existing splat. This "generate frame -> lift to splats -> insert" pattern is buildable from open parts.
- Video world models run at 15-25 fps but do not leave an asset behind; splat generators leave an asset but take seconds or more. L3G-World (9 fps, Gaussian memory) is the first clear research step toward both at once.

### Gaps
- Exact Atlas/Viewfinder generation time and pricing — not published on fetched pages.
- Latency (vs. frame rate) figures for Genie 4 and Frameboy — not given.
- Whether L3G-World code/weights are released — not stated in abstract.

## Q3. Which are accessible (open weights, API, web demo) for a student team in a few weeks?

### Takeaway
Most practical in a few weeks: (a) open weights/code — Apple SHARP, HY-World 2.0 / WorldMirror 2.0, Lyra, Matrix-Game 2.0, LingBot-World, Spark renderer; (b) paid APIs — Genie 4 (Gemini API, paid tier, ~$0.10/s reported), World Labs World API / Atlas Developer API, Odyssey API, Decart API; (c) consumer/web demos — Project Genie (Google AI Ultra, US), Mirage 2 demo, Frameboy, Marble. The large open world-generation models (HY-Pano 2.0 ~80B, WorldStereo 2.0 ~17B) likely need data-center GPUs.

### Cited Findings
- Genie 4 in Gemini API (Nov 19, 2026): via Interactions API and Google AI Studio; paid-tier key required, not on free tier; ~$0.10 per second of streamed video reported by secondary sources; prompts with real people/brand IP may be blocked — [Google developers blog](https://blog.google/innovation-and-ai/technology/developers-tools/genie-4-in-gemini-api/); [TestingCatalog](https://www.testingcatalog.com/google-opens-genie-4-world-model-to-developers-in-gemini-api/); [ai-tldr](https://ai-tldr.dev/releases/google-genie-4-gemini-api/)
- Project Genie: Google AI Ultra (US) at labs.google/projectgenie; Pro waitlist — [Google blog](https://blog.google/innovation-and-ai/models-and-research/google-deepmind/genie-4-now-available-project-genie/)
- World Labs: World API (Jan 2026) — [blog](https://www.worldlabs.ai/blog/announcing-the-world-api); Atlas at atlas.worldlabs.ai with Developer API; Viewfinder closed beta; Frameboy public at frameboy.worldlabs.ai — [Atlas](https://www.worldlabs.ai/atlas); [Frameboy](https://www.worldlabs.ai/blog/atlas-realtime)
- Spark 2.0 is MIT-licensed on GitHub — [World Labs blog](https://worldlabs.ai/blog/spark-2.0)
- Odyssey API: interactive/viewable streams and async simulations over WebRTC, JS and Python SDKs — [eWeek](https://www.eweek.com/news/interactive-world-model-apis-neuron/); [apis.io listing](https://apis.io/providers/odyssey/)
- Decart Oasis 3 API at $0.02/s — [TechCrunch](https://techcrunch.com/2026/06/10/decarts-new-world-model-can-simulate-hours-of-photorealistic-driving-with-some-caveats/)
- HY-World 2.0 open code/weights (Apr 16, May 11, May 18, 2026), CUDA 12.8, Python 3.11+, FlashAttention; model sizes WorldMirror 2 ~1.2B, HY-Pano-2 ~80B, WorldStereo-2 ~17B; license in License.txt (one blog calls it MIT-style; unverified) — [GitHub](https://github.com/Tencent-Hunyuan/HY-World-2.0); [dev.to](https://dev.to/_46ea277e677b888e0cd13/tencent-hyworld-20-open-source-ai-that-turns-a-single-image-into-an-editable-3d-world-gek)
- SHARP: runs prediction on CPU/CUDA/Apple MPS; outputs standard .ply — [GitHub](https://github.com/apple/ml-sharp)
- Lyra: HF model card says NVIDIA Open Model License; GitHub README says Apache 2.0 (conflict) — [HF](https://huggingface.co/nvidia/Lyra/blob/refs%2Fpr%2F2/README.md); [GitHub README](https://raw.githubusercontent.com/nv-tlabs/lyra/main/README.md)
- Matrix-Game 2.0 and LingBot-World release weights — [arXiv 2508.13009](https://arxiv.org/abs/2508.13009v2); [HF robbyant/lingbot-world](https://huggingface.co/robbyant/lingbot-world)
- Mirage 2 has a public browser demo — [The Decoder](https://the-decoder.com/mirage-2-allows-users-to-turn-sketches-and-photos-into-interactive-game-worlds/)
- Muse/WHAM weights public (game-specific) (prior knowledge) — [HF microsoft/wham](https://huggingface.co/microsoft/wham)

### Inferences
- The team's existing viewer uses gaussian-splats-3d 0.4.7; Spark (Three.js, MIT, supports .ply/.spz and programmatic splat edits) is a natural drop-in for live splat manipulation in the browser.
- SHARP (works on Mac MPS) and WorldMirror 2.0 (~1.2B) are the only splat-producing models here that look feasible on student hardware; the full HY-World generation stack and Lyra likely need large NVIDIA GPUs (VRAM not stated).
- Genie 4 API is the lowest-effort "live text edit" demo, but cost (~$0.10/s reported) and video-only output limit it to a side-by-side showcase, not a splat edit.

### Gaps
- VRAM requirements for HY-World 2.0, Lyra, LingBot-World — not stated in fetched sources.
- World Labs API pricing post-AMD acquisition — not found.
- Odyssey current pricing/free tier — not found.

## Q4. Is there any work combining a fast decision model / agent with a world model to drive live edits of a splat? What gaps exist?

### Takeaway
No source found combines a fast decision model (like TypeSafe's Jev) with a generative world model to edit a Gaussian splat live. Adjacent work exists on three sides: LLM-agent-driven splat editing (NLI4VolVis, Chat-Edit-3D++, MorphoSim, Realm), text-steerable video world models (Genie 4, Mirage 2, Yan), and splat-memory world models (L3G-World). The gap — a closed loop where a fast typed-decision model picks an edit, a generator produces it, and it is written back into a persistent, real-captured splat at interactive rates — appears open.

### Cited Findings
- TypeSafe AI came out of stealth Sep 15, 2026 ($40M seed) with Jev, a "System One" decision model that returns typed answers (yes/no, choice, score) with calibrated probabilities, not text; schema-conformant outputs (structure guaranteed, not correctness); targeted 70-500 ms end-to-end latency and ~$0.042/1M input tokens per an aggregator (verify); architecture largely undisclosed — [AIML API docs](https://docs.aimlapi.com/api-references/decision-models/typesafe/jev); [Zapier](https://zapier.com/blog/jev.md); [Vercel](https://vercel.com/i/what-is-jev); [HackerNoon](https://hackernoon.com/inside-jev-how-decision-models-trade-text-generation-for-typed-calibrated-answers); [Flavio Copes](https://flaviocopes.com/jev.md)
- NLI4VolVis (IEEE TVCG 2026): LLM multi-agents call tools to drive an editable 3D Gaussian engine with open-vocabulary querying and real-time editing — for volume visualization, not real scenes — [PubMed](https://pubmed.ncbi.nlm.nih.gov/41269837/)
- Chat-Edit-3D++ (arXiv Aug 2026): interactive 3D/4D scene editing via LLMs (real-time status unverified) — [arXiv 2608.29137](https://arxiv.org/pdf/2608.29137)
- MorphoSim (Oct 2025): interactive, controllable, editable language-guided 4D world simulator — [arXiv 2510.04390](https://arxiv.org/pdf/2510.04390)
- ArtisanGS (Feb 2026): interactive AI + human-in-the-loop Gaussian splat selection — [arXiv 2602.10173](https://arxiv.org/pdf/2602.10173); SplatPainter (Dec 2025): authoring 3D Gaussians from 2D edits via test-time training — [arXiv 2512.05354](https://arxiv.org/pdf/2512.05354)
- GaussianEditor (2023): fast text-controlled 3DGS editing (foundational) — [arXiv 2311.14521](https://arxiv.org/pdf/2311.14521)
- Genie 4 and Gemini agents: secondary coverage discusses Gemini agents with Genie 4 — [aicybr](https://aicybr.com/blog/google-genie-4-world-model-gemini-agent-access-limitations) (secondary, unverified detail)
- World Labs "Functional Taxonomy of World Models" (Jun 3, 2026) frames renderers, simulators, planners and the loop connecting them — [World Labs blog](https://www.worldlabs.ai/blog/taxonomy-of-world-models)
- World Labs real-to-sim-to-real (Jul 28, 2026): reconstructed real worlds used to train/evaluate robot policies — [World Labs blog](https://www.worldlabs.ai/blog/real-to-sim-to-real)

### Inferences
- A feasible CS 280A design: Jev (or any fast classifier) picks from a fixed, typed menu of edits (e.g., which object/region, which action: remove, recolor, insert prop, open door, relight) based on state/events; each edit maps to a fast splat operation — masking/deleting Gaussians, transforming a segmented group, recoloring SH coefficients, or inserting a pre-generated splat object (SHARP/Marble/WorldMirror output) — rendered live in Spark. A generative world model (Genie 4, Mirage 2) can be shown alongside as a "video preview" of the edit, since its output cannot be written back.
- The typed-output nature of Jev fits well as a controller for discrete, pre-defined splat operations; it is unsuitable for producing geometry itself.
- Key gaps the team could claim: (1) world-model-driven edits that persist in a real captured splat; (2) consistency between video-model predictions and splat geometry (L3G-World-style memory is only on generated scenes); (3) indoor real scans with glass/low-texture floors (as in Grimes) are out-of-distribution for most generators (Lyra's model card warns about OOD real video).

### Gaps
- No primary source found for any system that uses Jev with 3D graphics or world models.
- Realm (CVPR 2026, MLLM agent for 3DGS reasoning segmentation and editing) was only seen cited in a survey — no direct page fetched.
- No benchmark found for end-to-end latency of "decision -> splat edit -> render" loops.
