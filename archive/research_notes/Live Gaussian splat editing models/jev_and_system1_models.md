# Jev (TypeSafe AI) and "System 1" / fast-decision models

Research date: 2026-11-27. Note: most Jev facts are company claims; independent benchmarks are scarce.

## 1. What is Jev by TypeSafe AI exactly?

### Takeaway
Jev is real. It is TypeSafe AI's first public model, launched in early access on 2026-09-15 and marketed as the first "System One Model". It is a hosted, proprietary decision API: you send unstructured "state" and typed questions, and it returns typed answers (choice, score, true/false probability, or bounding box) with calibrated probabilities. It does not generate free text. It is not a robotics VLA and not a 3D or vision-generation model.

### Cited Findings
**Identity, launch, founders, funding**
- TypeSafe describes itself as "an AI lab building machine-native intelligence infrastructure for automation". The launch post "Introducing System One Models & Jev" is by founder Diogo Almeida, dated 2026-09-15. Almeida says he helped build the methods behind ChatGPT at OpenAI and spent 2 years in stealth — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Co-founders: Diogo Almeida, Sasha Sheng and Erik Spock Gafni. Almeida first conceived TypeSafe while working on InstructGPT/RLHF at OpenAI — [Sequoia, "TypeSafe: The Jevolution" (2026-10-10)](https://sequoiacap.com/article/typesafe-the-jevolution)
- Spelling conflict: some secondary sources write "Diego Almeida" — [MindStudio](https://www.mindstudio.ai/blog/jev-system-one-model-launch). The official blog uses "Diogo" — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Company profile: San Francisco, founded 2024 — [CB Insights](https://www.cbinsights.com/company/typesafe-ai/); [StartupHub](https://www.startuphub.ai/startups/typesafe-ai)
- The funding reports conflict:
  - HPCwire's headline (2026-09-16) reads "TypeSafe AI emerges from stealth with $40M in funding". I could not read the page (HTTP 403) — [HPCwire](https://www.hpcwire.com/aiwire/2026/09/16/typesafe-ai-emerges-from-stealth-with-40m-in-funding-with-new-model-for-composable-ai/)
  - Search snippets describe this as a $40M round led by DCVC — [HPCwire (snippet)](https://www.hpcwire.com/aiwire/2026/09/16/typesafe-ai-emerges-from-stealth-with-40m-in-funding-with-new-model-for-composable-ai/)
  - Sequoia (2026-10-10) describes a Series A in which Sequoia joins "behind our friends at a16z". It gives no amount — [Sequoia](https://sequoiacap.com/article/typesafe-the-jevolution)
  - The TypeSafe homepage links a post titled "TypeSafe A raises Series AI" whose TL;DR is that it "raised a lot of money" — [typesafe.ai](https://typesafe.ai/)
- Name: "System One" refers to Kahneman's *Thinking, Fast and Slow*. "Jev" refers to W. S. Jevons (Jevons paradox) — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Sequoia says Jev was the fastest-adopted model in Vercel AI Gateway history within 24 hours of launch. This is a vendor or investor claim — [Sequoia](https://sequoiacap.com/article/typesafe-the-jevolution)

**Architecture (as claimed)**
- TypeSafe claims a new model architecture, a "parallel sampler", and a new training method, "Reinforcement Learning for Calibrated Decisions" (RLCD). Jev generates all outputs in a single query instead of token by token. The post says it is "not just a smaller LLM" but does not disclose the design — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- The post frames Jev as "a frontier-intelligence function call: unstructured state in, typed probabilistic decisions out". It claims Jev "never makes type errors" and "can't hallucinate". The type-safety claim follows from schema matching, not from measurement — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Some commentators call it "non-autoregressive". Others note that TypeSafe has not confirmed the architecture — [MindStudio](https://www.mindstudio.ai/blog/jev-system-one-model-launch); [TrueFoundry](https://www.truefoundry.com/blog/typesafe-ai-jev)
- An independent arXiv survey groups "non-autoregressive decision engines" as one of 5 System-1 model families and discusses RLCD and calibration. The survey is "The Hitchhiker's Guide to System 1 Models" by Haggai Roitman, arXiv 2610.33775, submitted 2026-10-24 — [arXiv](https://arxiv.org/abs/2610.33775)

**Inputs and outputs (API)**
- Endpoint: `POST https://api.typesafe.ai/v1/systemone` with a Bearer key from console.typesafe.ai.
  - Body: `{state, model:"jev-latest", questions:{name:{type, instructions, criteria}}}`.
  - Response: `answers` with `choice`/`score`/`noul` values plus `probabilities` and `confidence`. The example response reports model `jev-1.14.0`.
  - SDKs: Python `typesafe-sdk` (Python 3.10+) and TypeScript `@typesafe-ai/sdk` (Node 22+) — [TypeSafe Quickstart](https://docs.typesafe.ai/quickstart)
- Question types: Choice, Score, Noul (a 0–1 truth value) and Box (`top/bottom/left/right` in an image). All questions in a request are evaluated in parallel against the same state, and adding questions "barely changes the response time" — [TypeSafe docs intro](https://docs.typesafe.ai/introduction)
- A Choice question allows up to 255 options — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Image input:
  - Formats: PNG or JPEG stills only.
  - Size: 280–1568 px per side, 16 MiB per image, 32 MiB per request.
  - Sending: base64 or multipart.
  - Images are off by default: each request needs the header `TypeSafe-Danger-Zone-Images: true`.
  - Billing: images are charged as input tokens.
  - Box requires Jev 1.14 and is labelled "Dreamer-ready", not production-ready.
  - The docs suggest sending a history of camera frames in the state to capture "motion over time".
  - Source: [TypeSafe Images docs](https://docs.typesafe.ai/images.md)
- Conflict: the launch post says the Doom demo used text state, "not on images (yet…)" — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev). The homepage describes no image support — [typesafe.ai](https://typesafe.ai/). The newer docs do support images — [Images docs](https://docs.typesafe.ai/images.md). Image support appears to have been added after launch.

**Latency, price and performance claims (vendor-reported)**
- End-to-end response time is 70–500 ms. TypeSafe claims 40–200× faster than frontier LLMs on "System One-shaped" queries. The speed tests were run from West Coast laptops — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- The homepage claims 193.6× faster and 444.6× cheaper. Its sample comparison is $0.000081 and 0.114 s for Jev vs $0.013880 and 8.566 s for LLMs — [typesafe.ai](https://typesafe.ai/)
- Price: $0.042 per million input tokens ($42 per billion); output tokens are free. The post admits it "cannot prove" this price is not subsidized — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Evaluation method:
  - No public academic benchmarks.
  - The workflow evals use reference probabilities averaged from GPT-6 Astra and Fable 5.1.
  - The post itself lists limitations, including possible bias and workflows that may not be representative.
  - Source: [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- The arXiv survey notes that independent controlled benchmarks have not been published. Secondary coverage cites ~67.8% average agreement with reference answers in one comparison. That figure is unverified and I did not trace it to its primary source — [arXiv 2610.33775](https://arxiv.org/abs/2610.33775); [DataCamp](https://www.datacamp.com/blog/system-one-models-jev)
- One customer case study (Jack & Jill) claims 88% lower screening cost — [typesafe.ai](https://typesafe.ai/)

**Availability**
- Jev is in early access, with developers moved off a waitlist. Resources: docs, an API console, a playground (early access only), and an evals site — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Vercel AI Gateway:
  - Launched 2026-09-16 with model ID `typesafe-ai/jev`.
  - Called with AI SDK ≥7.0.105 via `experimental_evaluate({model, state, questions})`; the confidence is in `providerMetadata.typesafe`.
  - Source: [Vercel changelog](https://vercel.com/changelog/typesafe-ai-jev-now-available-on-ai-gateway)
- A Vercel community post reports "403 no_providers_available" for Jev on a Hobby (free) team, so access may depend on the plan — [Vercel community](https://community.vercel.com/t/ai-gateway-jev-returns-403-no-providers-available-on-hobby-team/49885)
- OpenRouter lists `typesafe/jev-router` — [OpenRouter](https://openrouter.ai/typesafe/jev-router)
- A third-party guide claims TypeSafe paused new direct-API signups because of demand. This is unverified — [Hakky](https://book.st-hakky.com/en/data-science/jev-usage-openrouter-vercel)
- Other integrations: a TanStack AI adapter — [TanStack](https://tanstack.com/ai/latest/docs/adapters/typesafe); Arize Phoenix provider docs — [Arize](https://arize.com/docs/phoenix/integrations/llm-providers/typesafe.md); an official agent skill — [GitHub typesafe-ai/skills](https://github.com/typesafe-ai/skills/blob/main/skills/typesafe-ai/SKILL.md)

**Stated use cases**
- Classify, route, score, extract and branch ("smart if-statements"), map-reduce over large data, real-time apps where ~100 ms matters, and verification/guardrails — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Choosing an agent's next action, grading evals, ticket triage, and contract extraction — [Sequoia](https://sequoiacap.com/article/typesafe-the-jevolution)

### Inferences
- In machine-learning terms, Jev is a hosted zero-shot classifier/scorer with calibrated outputs over a predefined action space. "System 1" here is a product label for decision functions. It is not the robotics meaning of a high-rate motor controller.
- At 70–500 ms per call, Jev supports roughly 2–14 decisions per second from one client. That is fast enough for an interactive edit loop, but far below robotics System-1 rates (120–200 Hz).
- For the splat project, Jev could only be the "decider". It would pick one of N predefined edits (or a box in a rendered view) from scene state. Our own code would still have to carry out the edit on the Gaussians.

### Gaps
- No architecture paper, parameter count, or context length is disclosed.
- I found no official rate limits or free tier, and no confirmation of whether students can get keys quickly.
- I could not read the HPCwire article (403), so the $40M/DCVC detail is from snippets only.
- I found no Product Hunt page and no Hacker News launch thread.

## 2. What does Jev claim to do, and can a student team use it in 3–4 weeks?

### Takeaway
Technically, yes: the API is a single REST call with Python and TS SDKs, and it is also reachable through Vercel AI Gateway or OpenRouter. The main risks are getting access (early access, possible paused signups, a reported 403 on free Vercel plans), the "Danger-Zone" beta flag for images, and the lack of independent accuracy data.

### Cited Findings
- Integration is minimal: one POST with `state` and `questions`; Python 3.10+ and Node 22+ SDKs exist — [Quickstart](https://docs.typesafe.ai/quickstart)
- Images work in state, instructions and criteria, so a Choice option can be defined by example images. Box localization is beta — [Images docs](https://docs.typesafe.ai/images.md)
- Access routes:
  - Early access or waitlist — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
  - Vercel Gateway — [Vercel changelog](https://vercel.com/changelog/typesafe-ai-jev-now-available-on-ai-gateway)
  - OpenRouter — [OpenRouter](https://openrouter.ai/typesafe/jev-router)
  - Hobby-plan 403 report — [Vercel community](https://community.vercel.com/t/ai-gateway-jev-returns-403-no-providers-available-on-hobby-team/49885)
- Doom demo: Jev plays from structured text state at about 10 queries per second, costing roughly $7/hour — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)

### Inferences
- Request access, or test the Vercel/OpenRouter route, in week 1. Keep a fallback ready, such as a small open-weight VLM (see Q4) or a frontier LLM with JSON output, so the demo does not depend on access.
- The best fit is choosing among discrete scene edits (for example "which object to move, recolor or remove next", or "which navigation node to go to"). State can be a JSON scene graph or a downscaled render (≥280 px per side).

### Gaps
- Pricing through Vercel or OpenRouter, and any student or academic program, were not found.
- Image-request latency is not documented.

## 3. Has Jev or a similar System-1 model been used with 3D, Gaussian splats, NeRFs, game engines or simulators? Any live scene-change demos?

### Takeaway
Jev has been used with games and simple simulators (Doom, Minecraft, Subway Surfers, a driving sim, a drone course, and a MuJoCo arm). In every case it received structured text state and chose from a small action set. I found no use of Jev with Gaussian splats, NeRFs or 3D reconstruction, and no demo of it editing a scene. Separately, splat-based simulators that train or evaluate robot policies do exist (GaussGym from UC Berkeley, NavGSim, NVIDIA NuRec in Isaac Sim). They render static or reconstructed scenes for policy learning; none is "live visual world editing" driven by a fast decision model.

### Cited Findings
**Jev in games and simulators**
- Official demos: Doom (text state, ~10 queries per second) and Wikiracing — [TypeSafe blog](https://typesafe.ai/blog/introducing-system-one-models-and-jev)
- Developer experiments mentioned by Sequoia: playing Doom, re-ranking news feeds, and "generating Super Mario multiverses" — [Sequoia](https://sequoiacap.com/article/typesafe-the-jevolution)
- Community demos covered by MindStudio:
  - Minecraft, using a text game state; ~150k tokens over 2 minutes cost about one cent.
  - Subway Surfers (jump, duck, lane change).
  - A self-driving sim, built in under an hour.
  - A drone obstacle course, built in about 15 minutes.
  - All of these were simulation only, used structured (non-pixel) state and small predefined action sets, and their numbers are self-reported.
  - Source: [MindStudio](https://www.mindstudio.ai/blog/jev-real-time-game-demos)
- Community Doom (E1M1) demo where the game keeps running while Jev picks combat actions — [Featherless "Simple Jev" demo](https://featherless.ai/simple-jev/cool-demo/doom/)
- A reported Hao AI Lab Minecraft combat demo at ~24 ms per decision. I could not open the article to verify it (paywall or API manifest only) — [RuntimeWire](https://runtimewire.com/article/typesafe-jev-minecraft-24ms-demo)
- RoboJEV, a community GitHub project:
  - Uses Jev to control a Franka Panda arm in MuJoCo, from structured simulator state (no camera).
  - Two stages: first choose an intent, then choose X/Y/Z direction and gripper.
  - Reports 10/10 on pick-and-place.
  - Source: [GitHub RoboJEV](https://github.com/lykycy123/RoboJEV/wiki)

**Gaussian splats and simulators for policies (not Jev)**
- GaussGym (UC Berkeley and Amazon FAR, arXiv 2510.15352, Oct 2025):
  - Uses 3DGS as a drop-in renderer inside vectorized physics simulators (IsaacGym).
  - Throughput: hundreds of thousands of steps per second across 4,096 robots at 640×480 on one RTX 4090.
  - Trains locomotion and navigation policies from pixels; a visual stair-climbing policy transferred to the real world.
  - Source: [arXiv](https://arxiv.org/abs/2510.15352v1)
- NavGSim (arXiv 2603.15186, Mar 2026):
  - A navigation simulator using hierarchical 3DGS over hundreds of m².
  - Extracts navigable areas from the Gaussians for collision handling.
  - A VLA was fine-tuned on trajectories collected in the simulator.
  - Source: [arXiv](https://arxiv.org/abs/2603.15186)
  - This is closely related to the team's splat-based walkable-map work.
- NVIDIA Omniverse NuRec: photos → COLMAP → 3DGUT Gaussian reconstruction → USD → Isaac Sim for robotics testing. A GTC 2026 lab covers the same workflow in Isaac Lab — [NVIDIA NuRec](https://developer.nvidia.com/omniverse/nurec); [NVIDIA blog](https://developer.nvidia.com/blog/how-to-instantly-render-real-world-scenes-in-interactive-simulation)
- Mirage2Matter (arXiv 2602.00096, Feb 2026): builds physically grounded 3DGS worlds from video to generate VLA training data — [arXiv](https://arxiv.org/html/2602.00096)
- RoboPearls (ICCV 2025): editable video simulation for robot manipulation — [CVF](https://openaccess.thecvf.com/content/ICCV2025/papers/Tao_RoboPearls_Editable_Video_Simulation_for_Robot_Manipulation_ICCV_2025_paper.pdf)
- Gaussian-splatted backgrounds combined with mesh objects for zero-shot real-robot manipulation (arXiv 2510.10637) — [arXiv](https://arxiv.org/pdf/2510.10637)

### Inferences
- Combining a System-1 decision model with live edits to a Gaussian splat appears unexplored. That makes it a credible novelty angle for a class project. It also means there is no reference code to copy.
- The demo pattern that works is: serialize state (an object list, poses, the agent position on the nav graph, or a small render) → call the decision API → map the typed choice to a deterministic edit or move in our viewer (three.js plus gaussian-splats-3d). This mirrors how every published Jev game demo works.

### Gaps
- I found no source on Jev with Unity or Unreal, NeRFs, or image-based (pixel) game control.
- The Hao AI Lab 24 ms claim is unverified.

## 4. What other System-1 / fast decision models exist, and how accessible are they?

### Takeaway
In robotics, "System 1 / System 2" means a slow vision-language model (VLM) planner at about 7–10 Hz feeding a fast, small motor policy at 120–200 Hz: Figure Helix, NVIDIA GR00T N1, Physical Intelligence's Hi Robot over π0, and Google's Gemini Robotics 1.5 with ER. For a student team:
- Open weights: GR00T N1 and π0/π0.5 (openpi), plus small edge VLMs such as Liquid AI's LFM2 and LFM2.5-VL.
- API, in preview: only Gemini Robotics-ER 1.5.
- Closed: Helix and the Gemini Robotics action and on-device models.

These output robot actions, not scene edits, so in the splat project they would mainly be reference points rather than drop-in components.

### Cited Findings
- **Figure Helix (2025-02-20):**
  - S2 is a 7B open-weight-based VLM at 7–9 Hz; S1 is an 80M cross-attention transformer at 200 Hz with a 35-DoF action space.
  - S2 passes a continuous latent vector to S1 and runs asynchronously. Training is end-to-end.
  - Both run on dual onboard embedded GPUs.
  - No public weights or API.
  - Source: [Figure](https://www.figure.ai/news/helix)
- **NVIDIA GR00T N1 (Mar 2025, arXiv 2503.14734):**
  - S2 is an Eagle-based VLM; S1 is a diffusion transformer producing actions at 120 Hz.
  - The GR00T-N1-2B checkpoint, data and sim benchmarks are public on Hugging Face.
  - Source: [arXiv](https://arxiv.org/abs/2503.14734); [NVIDIA dev blog](https://developer.nvidia.com/blog/accelerate-generalist-humanoid-robot-development-with-nvidia-isaac-gr00t-n1)
  - NVIDIA's info page describes the later GR00T 1.7 (Cosmos-Reason2-2B backbone, ~36 Hz on H100 with TensorRT) and GR00T 2, previewed at GTC 2026 — [NVIDIA GR00T info](https://developer.nvidia.com/isaac/gr00t/llm-info.md)
- **Physical Intelligence:**
  - Hi Robot runs a high-level VLM policy that breaks tasks into steps over π0, the reactive "System 1" — [PI Hi Robot](https://pi.website/research/hirobot); [arXiv 2502.19417](https://arxiv.org/pdf/2502.19417v2)
  - The openpi repo has open π0, π0-FAST and π0.5 checkpoints; π0.5 was released Sept 2025 — [GitHub openpi](https://github.com/Physical-Intelligence/openpi); [PI blog](https://pi.website/blog/openpi)
- **Google DeepMind:**
  - Gemini Robotics 1.5, an action model plus the ER 1.5 "embodied reasoning" planner, announced 2025-09-25 — [DeepMind](https://deepmind.google/discover/blog/gemini-robotics-15-brings-ai-agents-into-the-physical-world/)
  - ER 1.5 is available in the Gemini API as `gemini-robotics-er-1.5-preview` — [Google AI docs](https://ai.google.dev/gemini-api/docs/models/gemini-robotics-er-1.5-preview); [Google Dev blog](https://developers.googleblog.com/en/building-the-next-generation-of-physical-agents-with-gemini-robotics-er-15/)
  - The 1.5 action model is limited to select partners — [DeepMind](https://deepmind.google/discover/blog/gemini-robotics-15-brings-ai-agents-into-the-physical-world/)
  - Gemini Robotics On-Device was announced 2025-06-24 for trusted testers — [DeepMind](https://deepmind.google/blog/gemini-robotics-on-device-brings-ai-to-local-robotic-devices/)
  - The On-Device 2 model card is dated 2026-07-30, also trusted testers only — [DeepMind model card](https://deepmind.google/models/model-cards/gemini-robotics-on-device-2/)
- **Liquid AI:**
  - LFM2-VL (450M and 1.6B) are open-weight edge VLMs with user-tunable image tokens to trade latency for accuracy; this line is now marked deprecated — [Liquid AI blog](https://www.liquid.ai/en/blog/lfm2-vl-efficient-vision-language-models)
  - LFM2.5-VL-3B is open-weight and recommended for latency-sensitive single-turn tasks, with GGUF, ONNX and MLX exports — [Hugging Face blog](https://huggingface.co/blog/LiquidAI/lfm2-5-vl-3b)
  - Release date 2026-08-12 per Unite.AI, a secondary source whose naming conflicts with Liquid AI's — [Unite.AI](https://www.unite.ai/?p=451425)
- **Latency and the VLA control loop:** real-time chunking work notes that high VLA latency hurts reactivity. A 2026 paper overlaps inference with execution to cut blocking in the observe–infer–act loop — [arXiv 2506.07339](https://arxiv.org/pdf/2506.07339v2); [arXiv 2604.24447](https://arxiv.org/pdf/2604.24447)
- **Decision-model families:** the arXiv survey's taxonomy of non-robotics System-1 decision models is encoder classifiers, reward models, non-autoregressive decision engines, contrastive models, and extraction models. It also covers System1 + System2 cascades — [arXiv 2610.33775](https://arxiv.org/abs/2610.33775)

### Inferences
- "System 1" now has two meanings:
  - **Robotics:** a fast continuous motor policy conditioned on a slow VLM latent. Examples: Helix, GR00T, π0 under Hi Robot, Gemini Robotics.
  - **Software:** a fast discrete decision function (Jev, plus classifiers and reward models).
- The project's "fast model drives live splat changes" idea fits the software meaning better: discrete edits or navigation choices at a few Hz.
- The most practical stack for 3–4 weeks:
  - Decider: Jev via API, or a local open-weight VLM (LFM2.5-VL) or CLIP-style classifier as fallback.
  - "System 2" (optional): a frontier LLM or Gemini Robotics-ER for planning or pointing.
  - Execution: our own Gaussian edit code.
  - GaussGym and NavGSim are the closest academic precedents for "agent acting inside a splat"; GaussGym is from Berkeley.

### Gaps
- I did not verify SplatSim and similar 2024 splat-for-manipulation papers, real-time game-playing VLAs (for example SIMA or game agents), or any "reflex" model branded as such.
- Gemini Robotics-ER latency numbers were not collected.
- I found no evidence of any of these robotics System-1 models being used for scene editing, as opposed to robot control.
