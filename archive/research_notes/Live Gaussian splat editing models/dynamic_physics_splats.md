# Dynamic, Physics-Driven, and Interactive Gaussian Splat Scenes

Scope: (a) physics-integrated splats, (b) splat-based robot/agent simulators and digital twins, (c) streaming/online splat updating (GS-SLAM, dynamic GS), (d) game-engine integration, (e) AR/VR interaction. Research done 2026-11-27 with about 15 search/fetch calls. Items marked **[URL from prior knowledge, not fetched this session]** are well-known repos whose URLs I am confident of, but I did not re-check them in this session.

## Which systems let an agent or user cause physical/visual changes in a reconstructed splat scene in real time, and at what frame rates?

### Takeaway
The systems that are truly real-time and interactive keep physics on a proxy (meshes, rigid bodies, XPBD cages, or MuJoCo/IsaacGym/PhysX bodies) and use the Gaussians only to render, bound to those proxies. Examples: VR-GS (about 24–161 FPS), DISCOVERSE (650 FPS for 5 RGB-D cameras), GaussGym (over 100k steps/s batched), Real-is-Sim (twin synced at 60 Hz), and the Spark + Rapier web demos. Per-Gaussian continuum physics (PhysGaussian, PhysDreamer, OmniPhysGS, PhysGen3D, all MPM) gives the most realistic deformation, fracture, and fluids, but it is mostly offline or near-interactive and object-scale.

### Cited Findings

**(a) Physics-integrated splats (continuum / MPM family)**
- PhysGaussian (CVPR 2024) is "a unified simulation-rendering pipeline based on 3D Gaussians and continuum mechanics." It treats Gaussians as MPM particles, so the same primitives are simulated and rendered. The user must specify material properties for each particle. — [PhysGaussian CVPR paper](https://openaccess.thecvf.com/content/CVPR2024/papers/Xie_PhysGaussian_Physics-Integrated_3D_Gaussians_for_Generative_Dynamics_CVPR_2024_paper.pdf); [arXiv 2311.12198](https://arxiv.org/pdf/2311.12198); code at https://github.com/XPandora/PhysGaussian **[URL from prior knowledge, not fetched this session]**
- OmniPhysGS (ICLR 2025) gives each 3D Gaussian a learnable "constitutive" material: an ensemble of 12 physical-domain expert sub-models (rubber, metal, honey, water, etc.). These feed a differentiable MPM solver, and training is guided by video-diffusion Score Distillation Sampling. It covers elastic, viscoelastic, plastic, and fluid materials. Official code, including a PyTorch MPM solver, was released March 2025. — [arXiv 2501.18982](https://arxiv.org/html/2501.18982); [ICLR paper](https://proceedings.iclr.cc/paper_files/paper/2025/file/af31604708f3e44b4de9fdfa6dcaa9d1-Paper-Conference.pdf); [GitHub wgsxm/omniphysgs](https://github.com/wgsxm/omniphysgs)
- PhysDreamer (ECCV 2024) distills motion priors from video generation models. From them it estimates spatially varying Young's modulus fields that drive a differentiable physics simulator, which turns static 3D-Gaussian objects into interactive ones (e.g., poke a flower and it sways). It is object-scale and aimed at offline synthesis, not real-time VR. — [PhysDreamer paper](https://physdreamer.github.io/papers/physdreamer_paper.pdf); [alphaXiv 2404.13026](https://www.alphaxiv.org/abs/2404.13026)
- PhysGen3D (CVPR 2025; Chen, Jiang, Liu, Gupta, Yunzhu Li, Hao Zhao, Shenlong Wang) is training-free. It builds a 3D scene from a single image, then runs particle-based physics (Taichi-Elements MPM) for user-specified interactions. Project page: by-luckk.github.io/PhysGen3D (alias MiniTwin). I found no confirmed GitHub release. — [arXiv 2503.20746](https://arxiv.org/abs/2503.20746); [CVF open access](https://openaccess.thecvf.com/content/CVPR2025/html/Chen_PhysGen3D_Crafting_a_Miniature_Interactive_World_from_a_Single_Image_CVPR_2025_paper.html); [MiniTwin page](https://by-luckk.github.io/MiniTwin)
- Newer physics-on-splat work found (2026) includes the following. I saw only titles and snippets, so verify them before citing details:
  - i-PhysGaussian (implicit physical simulation for 3DGS) — [arXiv 2602.17117](https://arxiv.org/pdf/2602.17117)
  - "Scene-Level Heterogeneous Physics Simulation with 3D Gaussian Splats" — [arXiv 2606.21753](https://arxiv.org/pdf/2606.21753). It is directly relevant to whole rooms rather than single objects.
  - PhysMAS (multi-agent synthesis of compositional physics 4D Gaussians) — [arXiv 2609.07174](https://arxiv.org/pdf/2609.07174)
  - GaussianBench (physics-fidelity evaluation of Gaussian scene representations) — [arXiv 2610.10554](https://arxiv.org/pdf/2610.10554)
- Curated list of physics-inspired reconstruction and simulation papers and code (good index for the report writer) — [Awesome-Physically-Interactive-World-Models](https://github.com/HaoqinHong/Awesome-Physically-Interactive-World-Models)

**(e) VR interaction with physics**
- VR-GS is a physics-aware interactive Gaussian Splatting system for VR. Users edit 3D Gaussian kernels directly, and dynamics come from an XPBD physics engine. Reported demo frame rates range from about 24 to 161 FPS depending on scene size. — [arXiv 2401.16663](https://arxiv.org/pdf/2401.16663)
- GS-Verse (2025) does mesh-based simulation for real-time physics interaction in VR. Its authors argue that per-Gaussian simulation as in PhysGaussian is too costly for real-time use. — [arXiv 2510.11878](https://arxiv.org/pdf/2510.11878)
- LIVE-GS: an LLM drives an interactive VR experience with physics-aware Gaussian splatting, which shows a language model choosing interactions in a splat scene. — [arXiv 2412.09176](https://arxiv.org/pdf/2412.09176)
- SplatXR (2026) is a toolkit for on-headset 3DGS. Its splat-to-mesh proxy generation yields a mesh collider that stops users walking or clipping through surfaces. — [arXiv 2610.26338](https://arxiv.org/pdf/2610.26338)
- World Labs showcases Gaussian splats in VR. One Marble+Unity project reports splats responding to physics and player interaction through custom C# tools. — [World Labs VR showcase](https://www.worldlabs.ai/labs/showcase/gaussian-splats-vr)

**(b) Agent/robot simulators where physics runs on proxies and the splat renders**
- DISCOVERSE (IROS 2025) uses Gaussian splatting for rendering and MuJoCo for physics, with massively parallel multi-sensor simulation. It reaches 650 FPS for 5 cameras rendering RGB-D on an RTX 6000 Ada desktop, which is about 3× Isaac Lab (ORBIT), and 240 FPS on a laptop. — [arXiv 2507.21981](https://arxiv.org/pdf/2507.21981); [project page](https://air-discoverse.github.io/); [GitHub discoverse-dev/DISCOVERSE](https://github.com/discoverse-dev/DISCOVERSE)
- GS-Playground (2026, same group's GitHub org) reports about 10^4 FPS aggregate across 2048 environments at 640×480. — [arXiv 2604.25459](https://arxiv.org/html/2604.25459v1); [GitHub discoverse-dev/gs_playground](https://github.com/discoverse-dev/gs_playground)
- GaussGym (Escontrela et al., Oct 2025) uses 3DGS as a drop-in renderer inside vectorized simulators such as IsaacGym, at over 100,000 steps/s on consumer GPUs. Environments come from iPhone scans, GrandTour, ARKitScenes, and generative video (Veo). It trains visual locomotion (e.g., stair climbing on a real quadruped). The abstract says "All code and data will be open-sourced," and the project page escontrela.me/gauss_gym links them. The OpenReview TL;DR claims "over 1M FPS", which conflicts with the 100k steps/s in the abstract. — [arXiv 2510.15352](https://arxiv.org/abs/2510.15352); [OpenReview](https://openreview.net/forum?id=w1xbvA3rBk)
- SplatSim (CMU, ICRA 2025) uses Gaussian splats as the renderer on top of an existing rigid-body simulator. Its zero-shot sim-to-real RGB manipulation policies reach 86.25% average real-world success, against 97.5% for policies trained on real data. — [SplatSim OpenReview PDF](https://openreview.net/pdf?id=UPEkp5NCx4); code at https://github.com/qureshinomaan/SplatSim **[URL from prior knowledge, not fetched this session]**
- RL-GSBridge adds 3DGS to a conventional RL simulation pipeline, using a mesh-based GS with soft binding constraints, for zero-shot sim-to-real vision RL. — [arXiv 2409.20291](https://arxiv.org/pdf/2409.20291)
- Robo-GS fuses mesh geometry, Gaussian kernels, and physics attributes through a Gaussian-Mesh-Pixel binding for physically grounded rendering. — cited in [arXiv 2510.10637](https://arxiv.org/pdf/2510.10637)
- RoboGSim is a Real2Sim2Real robotic Gaussian splatting simulator. — [arXiv 2411.11839](https://arxiv.org/pdf/2411.11839)
- A real-to-sim policy evaluation system for soft-body interaction uses GS with a custom NVIDIA Warp physics engine. It runs at 5–30 FPS on one GPU depending on contact state. — [arXiv 2511.04665](https://arxiv.org/pdf/2511.04665)
- "Splatting Physical Scenes: End-to-End Real-to-Sim from Imperfect Robot Data" (2025). — [arXiv 2506.04120](https://arxiv.org/pdf/2506.04120)
- DreMa (Barcellona et al., 2024) builds learnable photorealistic digital twins by combining Gaussian splatting and physics simulation for policy learning. I found no further detail this session. — mentioned in [arXiv 2510.10637](https://arxiv.org/pdf/2510.10637)
- CollisionSplatting (2026) does collision-aware motion planning directly in 3DGS scenes. — [arXiv 2609.35619](https://arxiv.org/pdf/2609.35619)
- A secondary blog makes a general point: splats have no surface or mass, so these simulators attach splats to rigid bodies. Physics runs on meshes and the splats provide the pixels. — [Dreamlands blog](https://dreamlands.ai/blog/gaussian-splatting-vs-mesh-simulation-datasets-for-robotics/)

**NVIDIA Isaac Sim / Omniverse**
- NuRec / 3DGUT reconstructions load into Isaac Sim as USD/USDZ. The reconstructed scene is "visual geometry only, with no inherent collision properties," so tutorials add a ground plane or a collider mesh. Isaac Sim 5.0+ is recommended. — [NVIDIA blog: smartphone to Isaac Sim](https://developer.nvidia.com/blog/reconstruct-a-scene-in-nvidia-isaac-sim-using-only-a-smartphone/)
- The Marble→Isaac workflow exports a splat .ply plus a GLB collider, converts both to USD through NuRec, aligns the two, and enables the physics collider preset on the mesh. — [NVIDIA blog: Isaac Sim + World Labs Marble](https://developer.nvidia.com/blog/simulate-robotic-environments-faster-with-nvidia-isaac-sim-and-world-labs-marble/)
- Isaac Sim 6.0 (GA June 4, per a news site) ships with NuRec library support. — [RadianceFields](https://radiancefields.com/nvidia-s-isaac-sim-6.0-ships-with-nurec-gaussian-splatting)
- NVIDIA's NuRec dataset pairs meshes (collision) with Gaussian scenes (rendering). — [HF nvidia/PhysicalAI-Robotics-NuRec](https://huggingface.co/datasets/nvidia/PhysicalAI-Robotics-NuRec)
- gsplat-rt (community project; I did not verify it) turns live video into 3DGS plus a physics-ready collision mesh, exported as OpenUSD for Isaac Sim. — [GitHub matthewhamilton3141/gsplat-rt](https://github.com/matthewhamilton3141/gsplat-rt)

**(d) Game / web engines**
- Spark (World Labs; THREE.js renderer, MIT, v2.4.0 on the README) describes its splats as "fully dynamic": each splat can be transformed and edited. It supports real-time color editing, displacement, and skeletal animation, and has a GPU shader-graph system for creating and editing splats. Multiple splat objects sort correctly together and mix with THREE.js meshes. It reads PLY, compressed PLY, SPZ, SPLAT, KSPLAT, and SOG. — [GitHub sparkjsdev/spark](https://github.com/sparkjsdev/spark)
- Spark's per-splat programmable GPU pipeline enables SDF clipping, animated transitions, and 4DGS interpolation. — [sparkjs X post](https://x.com/sparkjsdev/status/2044090524286714175)
- Spark 2.0 streams 3DGS worlds on the web (one blog says up to 100M splats). — [World Labs blog: Spark 2.0](https://worldlabs.ai/blog/spark-2.0); [imiel.dev](https://imiel.dev/blog/spark-2-gaussian-splatting-streaming-web)
- The official Marble interactive examples pair Spark with Rapier physics and Three.js (tavern demo). Physics runs on collider meshes exported by a Collider Builder, so the splat itself is not deformed. — [World Labs docs: interactive examples](https://docs.worldlabs.ai/api/interactive-world-examples)
- PlayCanvas splat-transform has a `--collision-mesh` flag. It voxelizes the splat, flood-fills the empty volume, and exports a watertight .collision.glb, from which Recast can build a navmesh. The source is a blog guide, not the official docs. — [top3d.ai guide](https://www.top3d.ai/learn/gaussian-splatting-playable-game-engines-2026)
- Unreal: splats have no collision. The workaround is to import a hidden GLTF mesh of the splat with collision on, so characters can walk on it. — [Polycam help: Splats to Unreal](https://learn.poly.cam/hc/en-us/articles/42506758152084-Export-Gaussian-Splats-from-Polycam-to-Unreal-Engine); [StraySpark UE5 pipeline blog](https://www.strayspark.studio/blog/gaussian-splatting-unreal-engine-5-capture-to-game-pipeline)
- Ray-tracing Gaussians (useful for physics queries and collision raycasts against splats): GRay — [arXiv 2606.30869](https://arxiv.org/pdf/2606.30869); GRTX — [arXiv 2601.20429](https://arxiv.org/pdf/2601.20429)
- splattie-widget is a rigged/animated 3DGS web component ("like Rive/Lottie for 3D"). — [GitHub affromero/splattie-widget](https://github.com/affromero/splattie-widget)

### Inferences
- In practice, "real-time interactive" means hybrid: a collision proxy plus splats bound to rigid or skinned transforms. Pure per-Gaussian MPM runs at roughly offline to a few FPS on room-scale scenes, so it is a poor fit for a live loop unless it is restricted to one small object.
- Frame rates are not comparable across systems. DISCOVERSE and GaussGym report batched, many-environment throughput, while VR-GS reports single-viewer FPS.

### Gaps
- I found no reliable per-scene FPS for PhysGaussian, OmniPhysGS, or PhysDreamer simulation steps. The sources I read focus on quality, not speed.
- I did not verify Unity-specific splat plugins with physics or collision (e.g., aras-p UnityGaussianSplatting), Babylon.js splat support, or official PlayCanvas docs this session.
- Destructible-splat game demos: none found with a primary source.

## Which have open code that a student team could run on a nerfstudio splatfacto PLY of an indoor room in a few weeks?

### Takeaway
The most realistic paths for a splatfacto PLY of a room keep the static room as a splat and add (1) a collision/navmesh proxy and (2) a few segmented or inserted objects that move. For the browser, that means Spark + Rapier, or PlayCanvas splat-transform with a collision mesh. For a robotics-style agent loop, it means DISCOVERSE (MuJoCo + GS), GaussGym, or SplatSim. The MPM codebases (PhysGaussian, OmniPhysGS) run on standard 3DGS PLYs but are built for objects, need a CUDA GPU, and require segmenting and filling the object.

### Cited Findings
- Spark is MIT-licensed, reads PLY, and supports per-splat transforms, displacement, skeletal animation, and a GPU shader graph. It mixes with THREE.js meshes, which matters because the team's viewer is already three.js. — [GitHub sparkjsdev/spark](https://github.com/sparkjsdev/spark)
- The Marble interactive examples show the Spark + Rapier + Three.js stack with collider meshes, and can serve as a template for "characters walking in a splat." — [World Labs interactive examples](https://docs.worldlabs.ai/api/interactive-world-examples)
- PlayCanvas splat-transform `--collision-mesh` exports a watertight collision GLB from a splat, which can feed a Recast navmesh. — [top3d.ai guide](https://www.top3d.ai/learn/gaussian-splatting-playable-game-engines-2026)
- DISCOVERSE has open code (GitHub) and runs on a laptop GPU at 240 FPS with 5 RGB-D cameras. Physics is MuJoCo, so the team would have to author MJCF colliders for the room. — [GitHub discoverse-dev/DISCOVERSE](https://github.com/discoverse-dev/DISCOVERSE); [arXiv 2507.21981](https://arxiv.org/pdf/2507.21981)
- GaussGym ingests iPhone scans and scene datasets and builds on IsaacGym. Code and data are linked from its project page. — [arXiv 2510.15352](https://arxiv.org/abs/2510.15352)
- OmniPhysGS has public code with a PyTorch MPM solver and depends on Gaussian Splatting as a submodule. — [GitHub wgsxm/omniphysgs](https://github.com/wgsxm/omniphysgs)
- Isaac Sim can import a splat (via NuRec/USDZ) with a separate collider. It needs an RTX GPU, and the docs treat the scene as visual-only. — [NVIDIA blog](https://developer.nvidia.com/blog/reconstruct-a-scene-in-nvidia-isaac-sim-using-only-a-smartphone/); [NVIDIA Marble blog](https://developer.nvidia.com/blog/simulate-robotic-environments-faster-with-nvidia-isaac-sim-and-world-labs-marble/)
- VR-GS frames interactive physics as XPBD on kernels, at 24–161 FPS. — [arXiv 2401.16663](https://arxiv.org/pdf/2401.16663)

### Inferences
- The team's assets fit the Spark/three.js path well: a splatfacto PLY that is Z-up, scaled by 0.0315 to metres, with known camera poses, plus an existing three.js viewer. Re-orient and scale the PLY, generate a collider/navmesh (splat-transform, or the team's own occupancy grid extruded to walls), then animate selected splat subsets (doors, chairs, inserted objects) from a decision model at 60 FPS in the browser. This needs no CUDA.
- splatfacto PLYs follow the standard 3DGS attribute layout (positions, scales, rotations, opacity, SH), so the 3DGS-based research codes above should load them after a frame conversion. This is an inference, not verified per repo.
- The MPM route on one segmented object (e.g., a chair falling or a plant swaying à la PhysDreamer) is feasible in a few weeks on the teammate's CUDA machine, but would be precomputed or slow, not live.
- Floaters and the sparse, shiny floor in indoor splatfacto scans (the team's own notes describe a reflection layer 0.5 m below the floor) will hurt automatic collision-mesh extraction. A hand-cleaned or occupancy-grid-derived collider is likely needed.

### Gaps
- I did not verify whether GaussGym, SplatSim, or DISCOVERSE provide an importer for nerfstudio PLYs specifically, or whether they assume their own training pipeline.
- I did not check the license or install difficulty of PhysGaussian, SplatSim, or DISCOVERSE.

## Has anyone closed the loop: a fast policy/decision model acting inside a reconstructed splat world and the world updating live?

### Takeaway
Yes, partially. Real-is-Sim runs a behavior-cloning policy that always acts on a Gaussian-based dynamic digital twin, synced to the real world at 60 Hz. GaussGym, DISCOVERSE, SplatSim, and RL-GSBridge train RL/BC policies inside splat worlds where objects or robots move every step. In all of these, "world updating" means rigid or articulated transforms of bound Gaussians driven by a physics engine. None re-optimizes or deforms the reconstructed room itself in response to the agent. LIVE-GS uses an LLM to drive physics interactions in VR, but at slow LLM speed.

### Cited Findings
- Real-is-Sim (Abou-Chakra et al., 2025): a dynamic digital twin built on the Embodied Gaussians simulator mediates between policy and robot. The real robot tracks the simulated robot's joints, and the simulation is corrected with real-world measurements, synchronizing at 60 Hz. The policy is behavior cloning on simulator-derived state or images. Project site: real-is-sim.github.io; no code URL listed on arXiv. — [arXiv 2504.03597](https://arxiv.org/abs/2504.03597); summary also in [arXiv 2510.10637](https://arxiv.org/pdf/2510.10637). Embodied Gaussians code: https://github.com/bdaiinstitute/embodied_gaussians **[URL from prior knowledge, not fetched this session]**
- GaussGym trains visual locomotion policies from pixels inside GS-rendered scenes at over 100k steps/s and transfers them to a real robot (stair climbing). — [arXiv 2510.15352](https://arxiv.org/abs/2510.15352)
- SplatSim: policies trained only in splat simulation reach 86.25% zero-shot real success. — [SplatSim PDF](https://openreview.net/pdf?id=UPEkp5NCx4)
- RL-GSBridge: zero-shot sim-to-real for vision-based deep RL in a 3DGS-rendered sim. — [arXiv 2409.20291](https://arxiv.org/pdf/2409.20291)
- Soft-body policy evaluation in GS + Warp runs at 5–30 FPS. — [arXiv 2511.04665](https://arxiv.org/pdf/2511.04665)
- LIVE-GS: an LLM drives physics-aware Gaussian-splat VR interaction. — [arXiv 2412.09176](https://arxiv.org/pdf/2412.09176)

**(c) Streaming / online splat updating (the "world updates from live cameras" side)**
- GS-ICP SLAM (RGB-D) reaches up to 107 FPS by sharing covariances between G-ICP and 3DGS. It needs depth to initialize ICP. — [arXiv 2403.12550](https://arxiv.org/pdf/2403.12550); code at https://github.com/Lab-of-AI-and-Robotics/GS_ICP_SLAM **[URL from prior knowledge, not fetched this session]**
- SplaTAM speed is reported inconsistently: under 5 FPS in the MGSO table, versus about 30 FPS reproduced in the GS-ICP paper. This conflict is probably due to settings or hardware. — [MGSO arXiv 2409.13055](https://arxiv.org/html/2409.13055v2); contradicted by [GS-ICP arXiv 2403.12550](https://arxiv.org/pdf/2403.12550); SplaTAM paper [arXiv 2312.02126](https://export.arxiv.org/pdf/2312.02126)
- MonoGS is listed at under 5 FPS (MGSO table). MonoGS++ claims 5.57× its fps. — [MGSO](https://arxiv.org/html/2409.13055v2); [arXiv 2504.02437](https://arxiv.org/abs/2504.02437v1); MonoGS code at https://github.com/muskie82/MonoGS **[URL from prior knowledge, not fetched this session]**
- Other real-time GS-SLAM work:
  - CaRtGS (RA-L 2025, computational alignment under real-time budgets) — [arXiv 2410.00486](https://arxiv.org/pdf/2410.00486)
  - RTGS (multi-level redundancy reduction) — [arXiv 2510.06644](https://arxiv.org/pdf/2510.06644)
  - FGS-SLAM — [arXiv 2503.01109](https://arxiv.org/abs/2503.01109v2)
  - SplatMAP (online dense monocular) — [arXiv 2501.07015](https://arxiv.org/pdf/2501.07015)
  - Splat-SLAM (RGB-only, globally optimized) — [arXiv 2405.16544](https://arxiv.org/html/2405.16544v1)
  - 2DGS RGB-D SLAM — [arXiv 2506.00970](https://arxiv.org/pdf/2506.00970)
  - DrawSplat (indoor, Atlanta-world prior) — [arXiv 2610.41602](https://arxiv.org/pdf/2610.41602)
- Dynamic-scene GS-SLAM: D²GSLAM (4D dynamic GS SLAM) — [arXiv 2512.09411](https://arxiv.org/pdf/2512.09411). WildGS-SLAM, DyGS-SLAM, and Gassidy appear in reference lists, but I did not fetch their papers.
- Survey of real-time GS reconstruction trade-offs (2026) — [arXiv 2610.17513](https://arxiv.org/pdf/2610.17513)

### Inferences
- The closed loops that exist are robotics loops (policy → physics engine → splat render → policy). Their "updates" are pose updates of pre-segmented Gaussian objects, not changes to the scene's reconstruction.
- A loop that is both fast and changes the scene is feasible for a student demo. A small policy or planner (e.g., the team's Dijkstra router or a tiny RL agent) moves objects, opens doors, or places markers as rigid or animated Gaussian subsets in Spark. Live camera-driven updating (GS-SLAM) is a separate, heavier pipeline that needs RGB-D or a CUDA GPU.

### Gaps
- I found no published system where a fast decision model triggers continuum (MPM) physics in a room-scale reconstructed splat in real time.
- I found no system that detects a real-world change (e.g., a moved chair) and locally updates a pre-built static splat online, apart from general dynamic SLAM. I did not search "change detection Gaussian splatting" specifically this session.

## What are the gaps / open problems?

### Takeaway
The main open problems are: (1) splats have no surfaces, mass, or collision, so every interactive system bolts on proxies; (2) per-Gaussian physics is too slow for real-time room-scale use; (3) materials are guessed or distilled from video models; (4) occluded or unseen geometry (insides and backs of moved objects) and relighting after changes are unsolved; (5) live online updating of a pre-built splat from new observations is immature; (6) evaluation of physics fidelity is only starting.

### Cited Findings
- Reconstructed GS scenes are "visual geometry only, with no inherent collision properties," so separate collision geometry is mandatory in Isaac Sim. — [NVIDIA blog](https://developer.nvidia.com/blog/reconstruct-a-scene-in-nvidia-isaac-sim-using-only-a-smartphone/); [HF NuRec dataset](https://huggingface.co/datasets/nvidia/PhysicalAI-Robotics-NuRec)
- Game engines likewise need hidden mesh colliders, so the splat itself is not deformed by physics. — [Polycam](https://learn.poly.cam/hc/en-us/articles/42506758152084-Export-Gaussian-Splats-from-Polycam-to-Unreal-Engine); [World Labs docs](https://docs.worldlabs.ai/api/interactive-world-examples)
- Per-Gaussian simulation (PhysGaussian-style) is argued to be too costly for real-time VR. GS-Verse moves to mesh-based simulation instead. — [arXiv 2510.11878](https://arxiv.org/pdf/2510.11878)
- PhysGaussian needs manually specified per-particle materials. OmniPhysGS addresses this with learned constitutive mixtures distilled from video diffusion. — [OmniPhysGS](https://arxiv.org/html/2501.18982)
- A physics-fidelity benchmark for Gaussian scene representations only appeared in 2026 (GaussianBench), so evaluation is immature. — [arXiv 2610.10554](https://arxiv.org/pdf/2610.10554)
- Speed numbers for GS-SLAM conflict across papers (SplaTAM under 5 vs. about 30 FPS), which shows the lack of standard benchmarking. — [MGSO](https://arxiv.org/html/2409.13055v2); [GS-ICP](https://arxiv.org/pdf/2403.12550)
- Sim-to-real gap persists: SplatSim reaches 86.25% vs. 97.5% for real-data policies. — [SplatSim](https://openreview.net/pdf?id=UPEkp5NCx4)
- Soft-body GS sim speed (5–30 FPS) depends on contact state. — [arXiv 2511.04665](https://arxiv.org/pdf/2511.04665)

### Inferences
- Open problems the team could plausibly address in a course project:
  - Automatic collider and navmesh extraction from noisy indoor splatfacto splats with reflective floors and floaters.
  - Segmenting movable objects out of a room splat and inpainting what is behind them.
  - A low-latency "agent edits the splat" loop in the browser, with a planner choosing edits.
  - Possibly, lightweight physics (rigid or XPBD) on segmented splat objects inside a static room.
- Relighting and shadows when objects move are not handled by any of the hybrid systems found. Moved splats carry baked lighting.

### Gaps
- I found no primary source on destructible or fracturing splats in a real-time game engine.
- I found no source on inpainting the background behind removed or moved objects in interactive engines. This is likely covered by splat-editing literature outside this scope.
- PhysGen3D code availability is unconfirmed.
