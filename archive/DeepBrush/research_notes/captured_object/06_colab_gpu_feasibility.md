# Colab GPU feasibility for the 3D Deep Brush pipeline (as of 19–20 Nov 2026)

Every claim is marked **(C)** Confirmed from a cited source or **(I)** Inferred.

## 1. What is each Colab accelerator, and what does it cost and unlock?

### Takeaway
"G4" is the NVIDIA RTX PRO 6000 Blackwell Server Edition (96 GB, compute capability 12.0 / sm_120). The A100 comes in 40 GB and 80 GB ("High RAM") versions, the L4 has 24 GB and the T4 16 GB. Google publishes no rates, but user-measured burn is roughly T4 1.2, L4 1.5–1.9, A100-40 5.4–7, A100-80 6.8–9, G4 8.7–10+ and H100 ~18 units/hr, at $9.99 per 100 units. Since August 2026, H100 has been limited to Pro+ (and "likely permanent"), which explains the greyed-out H100. The disk (~188 GB free) is enough for the ~58 GB of DiffusionRenderer weights. The TPUs cannot run any of the CUDA-extension code.

### Cited Findings
**Hardware identity**
- Colab announced "support for Nvidia G4 (RTX Pro 6000 Blackwell Server Edition) GPUs … 960 BF16 TFLOPs (~50% more than the A100-80G) and 96 GB of VRAM" **(C)** — [Colab on X](https://x.com/GoogleColab/status/2029331896409464974); [Colab LinkedIn](https://www.linkedin.com/posts/google-colab_we-just-added-support-for-nvidia-g4-rtx-activity-7435739505883619328-G5sp)
- **Date conflict:** decoding the X post's snowflake ID gives 2026-03-04 23:03 UTC **(C, computed)**. A third-party summary cites Colab release notes dated 25 March 2026 **(C)** — [fastero](https://fastero.com/blog/google-colab-gpu). The Colab release-notes page could not be fetched (it requires sign-in), so treat "early-to-late March 2026" as the window.
- In Colab, `nvidia-smi` on "G4" shows an NVIDIA RTX PRO 6000 (Blackwell) with ~96 GB **(C)** — [McCormick, updated Mar 2026](http://mccormickml.com/2024/04/23/colab-gpus-features-and-pricing/)
- Google Cloud's G4 series: NVIDIA RTX PRO 6000, Blackwell, "96 GB GDDR7 (1.597 TBps)", PCIe Gen 5. A2 Standard A100 has "40 GB HBM2"; A2 Ultra A100 has "80 GB HBM2e"; G2 L4 has "24 GB GDDR6" **(C)** — [GCP accelerator-optimized machines](https://docs.cloud.google.com/compute/docs/accelerator-optimized-machines)
- Compute capabilities: RTX PRO 6000 Blackwell Server Edition **12.0**, A100 8.0, L4 8.9, T4 7.5, H100 9.0 **(C)** — [NVIDIA CUDA GPUs](https://developer.nvidia.com/cuda-gpus)
- Colab offers **both** A100 40 GB and 80 GB, chosen with the "High RAM" toggle **(C)** — [McCormick](http://mccormickml.com/2024/04/23/colab-gpus-features-and-pricing/). A third-party summary attributes the 80 GB "double the GPU and system RAM" A100 to release notes of 14 Oct 2025 **(C, secondary)** — [fastero](https://fastero.com/blog/google-colab-gpu)

**Specs measured in Colab** (Pro plan, 2026-09-25; "used / total" right after startup) **(C)** — [note.com/high_u](https://note.com/high_u/n/n59e05525fef7?hl=en)

| Runtime | GPU RAM | System RAM | Disk | Extra disk | Units/hr |
|---|---|---|---|---|---|
| G4 | 95.6 GB | 176.9 GB | 47.4 / 235.7 GB | — | ~8.9 |
| A100 (80 GB) | 80.0 GB | 167.1 GB | 47.4 / 235.7 GB | 368 GB local-scratch | ~6.77 |
| L4 | 22.5 GB | 53.0 GB | 47.4 / 235.7 GB | — | ~1.54 |
| T4 | 15.0 GB | 51.0 GB | 47.4 / 235.7 GB | — | ~1.27 |

**Units per hour** (user measurements; Google publishes none)
- On 2026-03-10: T4 1.19, L4 1.71, A100-40 5.40, A100-80 7.52, G4 8.71 units/hr. H100 was not measured. **(C)** — [McCormick](http://mccormickml.com/2024/04/23/colab-gpus-features-and-pricing/)
- H100 ≈ 18 units/hr (one measurement); TPU v5e-1 ≈ 2.9; TPU v6e-1 ≈ 4.1 **(C, secondary)** — [fastero](https://fastero.com/blog/google-colab-gpu)
- **Late-Oct 2026 increase** **(C)** — [colabtools #6194](https://github.com/googlecolab/colabtools/issues/6194):
  - A100-80 went from 6.77 to 8.88 units/hr mid-run.
  - Another user reports G4 at "more than 10 units per hour" and A100 at ~8.96.
  - L4 went from ~1.6 to 1.94.
  - Google had not replied as of 5 Nov.
- Price: $10 per 100 units, no bulk discount **(C)** — [McCormick](http://mccormickml.com/2024/04/23/colab-gpus-features-and-pricing/). Colab Pro is $9.99/mo for 100 units; Pro+ is $49.99/mo for 600 units **(C, secondary; sources disagree, 500 vs 600)** — [fastero Colab Pro](https://fastero.com/blog/google-colab-pro)

**Plans and the greyed-out H100**
- Google staff (Aug 2026): "H100 and G4(RTX Pro 6000) runtimes are only available to Pro+ users for the time being. The H100 change is likely permanent, but we are looking to bring back G4 to Pro users in the near future." **(C)** — [colabtools #6076](https://github.com/googlecolab/colabtools/issues/6076)
- In September 2026 a Pro user still saw G4 greyed out **(C)** — [#6076](https://github.com/googlecolab/colabtools/issues/6076). On 2026-09-25 another Pro user ran a G4 **(C)** — [note.com](https://note.com/high_u/n/n59e05525fef7?hl=en). On 2026-11-19 a Pro user reported that G4 connects slowly and then falls back to A100 and then L4 **(C)** — [colabtools #6281](https://github.com/googlecolab/colabtools/issues/6281).
- Since Sept 2026, Google AI plans include Colab units each month: AI Plus 50, AI Pro 200, Ultra 1,000/2,000. Ultra gets "Premium GPU access" and background execution **(C, secondary)** — [fastero](https://fastero.com/blog/google-colab-gpu); [Colab FAQ](https://research.google.com/colaboratory/faq.html) (mentions Google AI plans giving units and "background execution")
- Units do not guarantee a GPU. Paid plans get premium GPUs "subject to availability" **(C)** — [Colab FAQ](https://research.google.com/colaboratory/faq.html)
- Recent connection failures on A100/G4 **(C)**: [#6271](https://github.com/googlecolab/colabtools/issues/6271) (2026-11-17), [#6233](https://github.com/googlecolab/colabtools/issues/6233) (4 days without access), [#6014](https://github.com/googlecolab/colabtools/issues/6014)
- Paying Pro+ users have had runtimes blocked for "suspected abusive activity", one while running HF Diffusers **(C)** — [#6248](https://github.com/googlecolab/colabtools/issues/6248); [#6230](https://github.com/googlecolab/colabtools/issues/6230)

**Session limits, disk and Drive**
- Free notebooks run "for at most 12 hours". "Colab Pro+ supports continuous code execution for up to 24 hours if you have sufficient compute units." Idle timeouts apply, and the limits are unpublished and vary **(C)** — [Colab FAQ](https://research.google.com/colaboratory/faq.html)
- A runtime was terminated after ~2 h of active training with background execution enabled **(C)** — [#5979](https://github.com/googlecolab/colabtools/issues/5979)
- Disk: 235.7 GB total with ~188 GB free on every GPU type, plus a 368 GB scratch disk on A100 **(C)** — [note.com](https://note.com/high_u/n/n59e05525fef7?hl=en). Buying Drive storage does not increase VM disk **(C)** — [Colab FAQ](https://research.google.com/colaboratory/faq.html)
- Drive caveats **(C)** — [Colab FAQ](https://research.google.com/colaboratory/faq.html):
  - More than ~10k items in My Drive root can make mounting fail.
  - Drive can be slow if it sits in a distant region.
  - There are per-user and per-file quotas, so copy archives (.zip/.tar.gz) and unpack them on the VM.
  - Mounting does not work on Colab Enterprise, GCP Marketplace or local runtimes.

**Restricted activities (relevant to exposing a viewer or API)** **(C)** — [Colab FAQ](https://research.google.com/colaboratory/faq.html)
- Disallowed on **all** managed runtimes:
  - "file hosting, media serving, or other web service offerings not related to interactive compute with Colab"
  - "connecting to remote proxies"
  - "employing techniques such as containerization to circumvent anti-abuse policies"
- Disallowed only on free runtimes or with a zero unit balance:
  - "remote control such as SSH shells, remote desktops"
  - "bypassing the notebook UI to interact primarily via a web UI"

**Software stack in the current runtime**
- Latest GPU image **(C)** — [googlecolab/backend-info](https://github.com/googlecolab/backend-info) (commits through Nov 2026):
  - Ubuntu 24.04.4, **Python 3.13.16**, **torch 2.14.1+cu130**, nvcc 13.0, g++ 13, diffusers 0.42.1
  - The file warns that it may not exactly match production.
- Pinnable runtimes **(C)** — [Runtime version FAQ](https://research.google.com/colaboratory/runtime-version-faq.html):
  - 2026.10: Python 3.13.18 + torch 2.11.0
  - 2026.07: Python 3.12.13 + torch 2.11.0 (Ubuntu 22.04)
  - 2026.04: torch 2.10
  - 2026.01: torch 2.9
  - Past versions stay available for 1 year and take 2–3 minutes to connect.
- Python 3.13 became the default in Aug 2026. Older runtimes are selectable per session **(C)** — [colabtools #6081](https://github.com/googlecolab/colabtools/issues/6081)
- **Conflict:** a 29 Oct 2026 Colab T4 report lists Python 3.12.9 with torch 2.15.0+cu134 / nvcc 13.4 **(C)** — [gsplat #1001](https://github.com/nerfstudio-project/gsplat/issues/1001). The user may have installed these themselves. Check `torch.__version__`, `torch.version.cuda` and `nvcc --version` in your own session.

### Inferences
- H100 is greyed out because the user's plan is not Pro+ (or a qualifying Ultra plan), and/or because of capacity. G4 being selectable means G4 has come back for their tier, but connecting can still fail (#6281) **(I)**.
- The TPUs (v5e-1, v6e-1) are irrelevant: every pipeline component here uses custom CUDA kernels (rasterizers, simple-knn, nvdiffrast, transformer-engine), and none has a JAX/XLA port **(I)**.
- Colab's newest image (Python 3.13, CUDA 13) breaks old pins such as cp310 wheels, cu118 torch and py3.9/3.10 conda envs. Option 1: pin runtime **2026.07** (Python 3.12). Option 2: create a separate Python 3.10/3.11 env with `uv`/micromamba inside the VM, which takes ~5–15 min per session **(I)**.
- Disk: ~188 GB free easily holds DiffusionRenderer's 70 GB requirement. Copying 58 GB of weights from Drive each session is slow, though, so download straight from Hugging Face each session (often faster), or keep a tar on Drive and accept the copy time **(I)**.

### Gaps
- No official Google table of units/hr or of which GPU each plan unlocks; all rates are user measurements and changed in late Oct 2026.
- The exact G4 launch date (4 Mar vs 25 Mar 2026) could not be checked against the release-notes page (sign-in wall).
- Whether G4 is officially back on Colab Pro / Google AI Pro was not confirmed by Google.

## 2. Blackwell (sm_120) compatibility of the CUDA extensions

### Takeaway
Blackwell needs CUDA ≥12.8 and a torch build containing sm_120. Colab's cu130 torch meets this. Every custom extension must then be **built from source**:
- The Inria submodules (diff-gaussian-rasterization, simple-knn, fused-ssim) build on RTX PRO 6000 with torch cu128, gcc-13 and `--no-build-isolation`. simple-knn also needs a one-line `#include <cfloat>` fix.
- gsplat has no prebuilt wheel for py3.13/cu12.8+, and its main branch takes ~1 h to compile unless you disable features.
- nerfstudio, DN-Splatter, MILo, PGSR and DiffusionRenderer all pin stacks that pre-date Blackwell (cu118/cu12.1–12.4, transformer-engine 1.12).

None of this applies to A100/L4/T4 (sm_80/89/75). That is the main reason to prefer them over the G4.

### Cited Findings
- Blackwell support starts at CUDA 12.8. One user's Docker images "became unusable" after switching to an RTX Pro 6000 until rebuilt on CUDA 12.8 **(C)** — [nerfstudio #3732](https://github.com/nerfstudio-project/nerfstudio/issues/3732)
- **diff-gaussian-rasterization / simple-knn / fused-ssim:** working on an RTX Pro 6000 with Python 3.12, `torch==2.7.0` cu128 and `CC=gcc-13 CXX=g++-13 pip install submodules/... --no-build-isolation` **(C)** — [gaussian-splatting #1295](https://github.com/graphdeco-inria/gaussian-splatting/issues/1295); also [#1215](https://github.com/graphdeco-inria/gaussian-splatting/issues/1215) (RTX 5090 + CUDA 12.8)
- **simple-knn** fails on CUDA 12.8 / sm_120 until `#include <cfloat>` is added to `simple_knn.cu`. The report came from a MILo build **(C)** — [gaussian-splatting #1296](https://github.com/graphdeco-inria/gaussian-splatting/issues/1296)
- **fused-ssim** officially supports CUDA, ROCm, Metal and SYCL, and is tested up to torch 2.5.1+cu124. Target arches can be set with `CUDA_ARCHITECTURES` (the README's own example is "8.9 and 12.0") **(C)** — [fused-ssim README](https://github.com/rahul-goel/fused-ssim)
- **gsplat:**
  - PyPI latest is 1.5.3 (sdist, Jul 2025). Prebuilt wheels go only up to `pt24cu124`, cp310 **(C)** — [PyPI](https://pypi.org/project/gsplat/); [gsplat wheel index](https://docs.gsplat.studio/whl/gsplat/)
  - Users request CUDA 12.8 / py3.11–3.13 wheels because the existing ones give "no kernel image is available" on sm_120 **(C)** — [gsplat #849](https://github.com/nerfstudio-project/gsplat/issues/849)
  - Main (v1.6.0): "PyTorch 2.7+ is now required, with improved CUDA 12.8 and 13.2 build compatibility" **(C)** — [gsplat README](https://github.com/nerfstudio-project/gsplat)
  - One RTX 5090 "no kernel image" error was resolved by switching torch version **(C)** — [gsplat #1053](https://github.com/nerfstudio-project/gsplat/issues/1053)
  - An MCMC illegal-memory-access at ≥8M Gaussians was first reported on an RTX PRO 6000. It reproduced on A100 (sm_80) too, so it is "scale-triggered, not Blackwell-specific" **(C)** — [gsplat #1040](https://github.com/nerfstudio-project/gsplat/issues/1040)
  - **Compile time on main** **(C)** — [gsplat #1001](https://github.com/nerfstudio-project/gsplat/issues/1001):
    - The full Linux build took ~66.5 min for a single arch.
    - On a **Colab T4**, setting `BUILD_2DGS=0 BUILD_3DGUT=0 NUM_CHANNELS=3 TORCH_CUDA_ARCH_LIST=7.5` cut it to **313 s**.
    - The 2DGS translation units alone take ~3 min + ~73 s.
    - Another user suggests building older commit `1666cac8` instead.
  - A CUDA-13 install can hang unless you use `--no-build-isolation` **(C)** — [gsplat #833](https://github.com/nerfstudio-project/gsplat/issues/833)
- **tiny-cuda-nn:**
  - RTX 5090 build/run failures with CUDA 12.8 / torch 2.8 **(C)** — [tcnn #527](https://github.com/NVlabs/tiny-cuda-nn/issues/527)
  - On sm_120 (CUDA 12.8, torch 2.10 nightly), tcnn worked for Nerfacto. Second-order gradients (Neus-facto eikonal) needed PR #370 **(C)** — [tcnn #527](https://github.com/NVlabs/tiny-cuda-nn/issues/527)
- **nerfstudio:**
  - Last commit 2025-07-29; PyPI 1.1.5 (Nov 2024); pins `gsplat==1.4.0` **(C)** — [nerfstudio repo](https://github.com/nerfstudio-project/nerfstudio); [PyPI](https://pypi.org/project/nerfstudio/)
  - Working sm_120 recipe: Python 3.11 + torch 2.7.1+cu128, plus `weights_only=False` patches in `torch.load`. A Sep 2026 commenter asks whether the project "has been abandoned" **(C)** — [nerfstudio #3732](https://github.com/nerfstudio-project/nerfstudio/issues/3732)

### Inferences
- On G4, plan on 15–60+ min of extension compiling per fresh session unless you cache the built wheels/`TORCH_EXTENSIONS_DIR` on Drive and reinstall them. Set `TORCH_CUDA_ARCH_LIST=12.0` (or 8.0 / 8.9 / 7.5 on the other GPUs) to compile for a single arch **(I)**.
- Splatfacto does not need tiny-cuda-nn (it uses gsplat), so the tcnn problems only matter for nerfacto-style methods **(I)**.
- Python 3.13 on the default runtime is an extra risk for old repos. Pinning the 2026.07 runtime (Python 3.12) is the cheapest mitigation **(I)**.

### Gaps
- No direct report found of diff-gaussian-rasterization or simple-knn built against **CUDA 13 / torch 2.14** (Colab's current default). The successful Blackwell reports use cu128.
- No public report of nerfstudio running on Colab G4.

## 3. Per-component feasibility on Colab

### Takeaway
At object scale, everything except DiffusionRenderer fits on an **L4** (24 GB). **DiffusionRenderer** (Cosmos) has a tested config of A100-80GB / A6000-48GB. Its video peak is ~27 GB, so it likely also fits the A100-40GB, but it needs a Python 3.10 + transformer-engine 1.12 environment. The G4 has more than enough VRAM, but DiffusionRenderer needs a Blackwell port there (CUDA 13, TE built from source, code patches). There are official Colab notebooks only for compphoto/Intrinsic and Marigold, plus an outdated nerfstudio one. None exists for DiffusionRenderer, MVInverse, MILo, PGSR, DN-Splatter or intr_decomp_3dgs.

### Cited Findings
**Nerfstudio splatfacto**
- An official Colab exists (`colab/demo.ipynb`), but it pins `torch==2.0.1+cu118` and a `tinycudann-1.7-cp310` wheel, installs COLMAP via apt, and uses `--viewer.make-share-url`. It was last changed 2024-08-19 **(C)** — [nerfstudio colab/demo.ipynb](https://github.com/nerfstudio-project/nerfstudio/blob/main/colab/demo.ipynb)
- Several old open Colab issues exist: viewer/websocket problems, export failure **(C)** — e.g. [#2489](https://github.com/nerfstudio-project/nerfstudio/issues/2489), [#2532](https://github.com/nerfstudio-project/nerfstudio/issues/2532)

**gsplat (incl. 2DGS)**
- `examples/simple_trainer.py` and `simple_trainer_2dgs.py` exist, plus 2DGS viewers **(C)** — [gsplat examples](https://github.com/nerfstudio-project/gsplat/tree/main/examples)
- Uses "up to 4x less GPU memory" than the official 3DGS implementation **(C)** — [gsplat README](https://github.com/nerfstudio-project/gsplat)
- No official Colab notebook was found in the README **(C, by absence)**. An old Colab install issue exists **(C)** — [gsplat #315](https://github.com/nerfstudio-project/gsplat/issues/315)
- A Colab T4 build and 500-step smoke run succeeded with feature gates **(C)** — [gsplat #1001](https://github.com/nerfstudio-project/gsplat/issues/1001)

**DN-Splatter**
- Pins `nerfstudio == 1.1.3` and `gsplat == 1.0.0` **(C)** — [dn-splatter pyproject](https://github.com/maturk/dn-splatter/blob/main/pyproject.toml). Last push 2025-07-05 **(C)** — [repo](https://github.com/maturk/dn-splatter)

**MILo**
- Python 3.9, torch 2.3.1. "only CUDA 11.8 has been tested"; 12.1 is optional **(C)** — [MILo README](https://github.com/Anttwo/MILo)
- A community RTX-50 / CUDA-12.8 fork exists: `MrZoyo/MILo_rtx50` **(C)** — [MILo #20](https://github.com/Anttwo/MILo/issues/20)
- Using that Docker setup, `cudaMalloc` crashes occurred on 5060 Ti / 5070 Ti / 5090 **and H100 80GB**. On a 5090 the Truck run reached 71% after ~32 min **(C)** — [MILo #38](https://github.com/Anttwo/MILo/issues/38)
- `--data_device cpu` reduces GPU memory **(C)** — [MILo README](https://github.com/Anttwo/MILo)

**PGSR**
- Install: torch cu118 ("replace your cuda version"). Last push 2024-12-25 **(C)** — [PGSR README](https://github.com/zju3dv/PGSR)

**Inria intr_decomp_3dgs**
- Tested with CUDA 12.1 (Ubuntu) / nvcc 12.5 (Windows). Installs torch from the cu124 index and builds `fused_ssim`, `simple-knn` and `diff-gaussian-rasterization` with `--no-build-isolation` **(C)** — [intr_decomp_3dgs README](https://github.com/graphdeco-inria/intr_decomp_3dgs)
- Input: COLMAP `sparse/0` + images + **albedo maps** + inverse depth maps **(C)** — same
- Three sequential 30k-iteration stages (albedo → shading → residual) **(C)** — same
- The viewer is **off by default** (`--enable_viewer`), so training is headless **(C)** — same
- The PyOpenGL+imgui viewer has `local` (editing), `server` (`--ip 0.0.0.0 --port 6009`, no editing) and `client` modes. **Editing works only in `local` mode** **(C)** — same
- The earlier report gives ~21–29 min of training on an H100 (Lanvin et al.) **(C, via earlier report; not re-checked here)**

**NVIDIA DiffusionRenderer (Cosmos)** **(C)** — [README](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer) unless noted
- Requirements:
  - Python 3.10, CUDA ≥12.0
  - "at least 16GB VRAM, recommend to have >=48GB VRAM"
  - "At least 70GB free disk space"
  - Tested on A100 80GB and A6000 48GB
  - Needs `transformer-engine[pytorch]==1.12.0` and nvdiffrast
- Image mode needs ~16 GB. Video mode (57 frames at 1280×704) has a "peak GPU memory usage is ~27GB". `--offload_diffusion_transformer --offload_tokenizer` reduces memory.
- Weights: the README says "~56GB". On Hugging Face, Inverse_Cosmos_7B = 28.9 GB and Forward_Cosmos_7B = 28.9 GB; they are not gated **(C)** — [HF collection](https://huggingface.co/collections/zianw/cosmos-transfer1-diffusionrenderer-6849f2a4da267e55409b8125)
- Hardware reports:
  - OOM on a 48 GB Quadro RTX 8000 in video mode, while a maintainer says A6000 48GB "worked well". Video with offload OOMs on a V100 32GB, but single images work **(C)** — [#11](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer/issues/11)
  - One user ran on 4090 but not on an A100-80G **(C)** — [#13](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer/issues/13)
  - ~47 min per image on an RTX 3090 under WSL **(C)** — [#10](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer/issues/10)
- Blackwell **(C)** — [#13](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer/issues/13):
  - The maintainer says "the versions of each dependency had to be very faithful".
  - Another user: "I used RTX 6000 Blackwell, it can works but needs some change."
  - A 5090 recipe exists: CUDA 13.0, Transformer Engine built from source, and code patches.
- Must run at 704×1280 (other resolutions give "extremely weird" G-buffers) **(C)** — [#27](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer/issues/27). Chunks of more than 57 frames are inconsistent; the maintainer suggests overlapping and blending chunks **(C)** — [#19](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer/issues/19)
- Repo last pushed 2025-10-02 **(C)** — [repo](https://github.com/nv-tlabs/cosmos-transfer1-diffusion-renderer). No Colab notebook in the README **(C, by absence)**.

**MVInverse**
- Installs `torch==2.5.1` from the **cu118** index. Runs `inference.py --data_path <images_dir>` with `num_frames` (-1 = all) **(C)** — [MVInverse README](https://github.com/Maddog241/mvinverse)
- Checkpoint `model.safetensors` is 4.06 GB **(C)** — [HF maddog241/mvinverse](https://huggingface.co/maddog241/mvinverse)
- The official demo Space runs on ZeroGPU hardware **(C)** — [HF Space](https://huggingface.co/spaces/maddog241/mvinverse-demo)
- An open issue reports blurry albedo **(C)** — [#16](https://github.com/Maddog241/mvinverse/issues/16)

**Marigold IID-Lighting v1.1 and Normals v1.1**
- In diffusers as `MarigoldIntrinsicsPipeline`. The lighting model outputs albedo, diffuse shading and non-diffuse residual **(C)** — [diffusers Marigold docs](https://huggingface.co/docs/diffusers/v0.33.0/api/pipelines/marigold)
- The fp16 UNet is 1.73 GB per model; licence openrail++ **(C)** — [HF IID-lighting](https://huggingface.co/prs-eth/marigold-iid-lighting-v1-1); [HF normals](https://huggingface.co/prs-eth/marigold-normals-v1-1)
- The Marigold repo links an official Colab (depth demo) **(C)** — [prs-eth/Marigold README](https://github.com/prs-eth/Marigold). Colab preinstalls diffusers 0.42.1 **(C)** — [backend-info](https://github.com/googlecolab/backend-info)

**MoGe-2/3**
- MIT licence. 60 ms/image on A100/3090 (FP16 ViT-L) **(C)** — [MoGe README](https://github.com/microsoft/MoGe)
- MoGe-3 needs FlexGEMM/Triton. macOS is unsupported. `pyproject.toml` pins **CUDA 13.0** torch wheels; `--torch-backend=cu128` is the alternative **(C)** — [MoGe README](https://github.com/microsoft/MoGe)
- The `moge-2-vitl-normal` checkpoint is 1.32 GB **(C)** — [HF](https://huggingface.co/Ruicheng/moge-2-vitl-normal)

**Careaga & Aksoy (compphoto/Intrinsic)**
- **Official Colab** `intrinsic_inference.ipynb`: `pip install` the repo zip → `load_models('v2')` → `run_pipeline(..., device='cuda')`. Outputs high-res albedo, diffuse shading and residual. There is also an HF Space **(C)** — [compphoto/Intrinsic](https://github.com/compphoto/Intrinsic)

**COLMAP / GLOMAP**
- The GLOMAP repo is "[DEPRECATED]… fully migrated to COLMAP" as the "global" mapper **(C)** — [glomap README](https://github.com/colmap/glomap)
- COLMAP 4.2.1 was released 2026-09-29 **(C)** — [COLMAP releases](https://github.com/colmap/colmap/releases)
- `pycolmap-cuda12` 4.2.1 has a cp313 manylinux wheel **(C)** — [PyPI pycolmap-cuda12](https://pypi.org/project/pycolmap-cuda12/). CPU `pycolmap` has cp313 wheels for Linux and macOS arm64 **(C)** — [PyPI pycolmap](https://pypi.org/project/pycolmap/)

**Inkray backend**
- FastAPI, run with `uvicorn app.main:app --port 8000`. The React/three.js frontend POSTs images to `/api/...` **(C)** — [Inkray README](https://github.com/IAMSebyi/inkray)
- The Marigold V2 option downloads ~43 GB and needs ~17 GB VRAM at 1024². MoGe-3 needs CUDA (unsupported on macOS). Marigold Normals v1.1 runs on CPU or CUDA **(C)** — same

### Inferences
- **Object-scale splats** (a few hundred images, ≤1–3M Gaussians) fit comfortably in T4/L4 VRAM with gsplat. The L4 is ~1.5× the T4's cost but faster and has 24 GB **(I)**.
- **The nerfstudio Colab notebook is effectively broken on 2026 Colab:**
  - Its cp310 tcnn wheel and cu118 torch don't match Python 3.13 / CUDA 13.
  - The fix is a separate Python 3.11 env with torch cu128 (works on sm_75–sm_120) and building gsplat 1.4.0 against it.
  - Expect 20–40 min of setup per session unless the env is cached on Drive **(I)**.
- **Prefer** running gsplat `simple_trainer.py` / `simple_trainer_2dgs.py` directly over nerfstudio **(I)**.
- **DN-Splatter** (nerfstudio 1.1.3 + gsplat 1.0.0) is the most fragile option. Use gsplat 2DGS or PGSR instead unless its depth/normal priors are essential **(I)**.
- **MILo and PGSR** are easiest on **A100/L4** with a cu118/cu121 torch in a Python 3.9–3.10 env. On G4 use the MILo_rtx50 fork **(I)**.
- **intr_decomp_3dgs** trains headless on Colab without `--enable_viewer`; download the PLYs and inspect them locally. On a Mac, `gaussian_viewer.py client` likely won't render, because the stack is PyOpenGL + CUDA rasterizer **(I)**. Editing needs `local` mode on a CUDA machine, so it is not usable from a Mac. That doesn't matter for this project, because painting happens in the browser **(I)**.
- **DiffusionRenderer:**
  - Only the Inverse model is needed (28.9 GB), not both.
  - The A100-80GB matches the tested config.
  - The A100-40GB should fit the ~27 GB video peak, with offload flags as a fallback.
  - Budget ~1–2 h of environment setup: conda Python 3.10, TE 1.12, nvdiffrast.
  - On G4 the extra Blackwell porting is a real risk for a class project **(I)**.
- **MVInverse** (Pi3/VGGT-style feed-forward): VRAM grows with view count. On an L4, batch tens of views; on A100/G4, take more views at once. Install a cu121+/cu128 torch instead of cu118 on L4/A100, and cu128 on G4 **(I)**.
- **Marigold, MoGe, CID:** light per-image inference, fine on a T4/L4. MoGe-3's CUDA 13 pin matches Colab's default image **(I)**.
- **Camera poses:** `pycolmap-cuda12` targets CUDA 12 libraries and may need the cu12 runtime alongside Colab's CUDA 13. The CPU `pycolmap`/COLMAP global mapper is adequate for a few hundred object images. This step can also run **locally on the Mac** (pycolmap has macOS arm64 wheels), saving units **(I)**.

### Gaps
- DiffusionRenderer has no measured runtime per 57-frame clip on A100/G4, and no confirmed A100-40GB run.
- MVInverse's max views, resolution and VRAM are not stated anywhere.
- PGSR's VRAM is not stated, and its README timing table could not be attributed to a specific dataset/GPU.
- No official Colab notebook exists for DiffusionRenderer, MVInverse, MILo, PGSR, DN-Splatter, intr_decomp_3dgs or Inkray (none found).

## 4. Workflow tips: caching, disconnects and exposing a viewer or API

### Takeaway
- Treat each Colab session as disposable:
  - Keep weights, built wheels and outputs on Drive as archives.
  - Checkpoint often.
  - Pin a runtime version.
- Do **not** host the painting app from Colab. The FAQ bans "web service offerings not related to interactive compute" and "connecting to remote proxies" on all runtimes, and paid users have been blocked for "suspected abuse".
- Precompute offline, download the PLYs and side buffers, and paint locally on the Mac.

### Cited Findings
- Drive: archive and then unpack on the VM to avoid per-file I/O and quota problems; mounting large roots can fail **(C)** — [Colab FAQ](https://research.google.com/colaboratory/faq.html)
- VMs "are deleted when idle for a while, and have a maximum lifetime" (12 h free, up to 24 h on Pro+) **(C)** — [Colab FAQ](https://research.google.com/colaboratory/faq.html)
- Restricted: remote proxies and web services on all runtimes; web-UI-primary use and SSH on free / zero-balance runtimes **(C)** — [Colab FAQ](https://research.google.com/colaboratory/faq.html)
- Google restricted remote web UIs (Gradio/Stable Diffusion) on the free tier to "prioritize interactive notebook compute" **(C)** — [Decrypt](https://decrypt.co/197428/google-colab-stable-diffusion-web-ui-ban?amp=1)
- ngrok free accounts hit request limits (ERR_NGROK_734) **(C, forum report only)** — [stable-diffusion-art forum](https://stable-diffusion-art.com/forums/topic/colab-notebook-no-longer-has-ngrok-link/)
- Past runtime versions can be pinned per session from "Change runtime type" **(C)** — [Runtime version FAQ](https://research.google.com/colaboratory/runtime-version-faq.html)
- Splitting a gsplat build into an isolated `TORCH_EXTENSIONS_DIR` with feature gates cut the build to ~5 min on Colab **(C)** — [gsplat #1001](https://github.com/nerfstudio-project/gsplat/issues/1001)

### Inferences
- **Caching recipe** **(I)**:
  - Set `HF_HOME=/content/drive/MyDrive/hf_cache` for small models (Marigold, MoGe, MVInverse: <5 GB each).
  - For DiffusionRenderer (29 GB), download from HF to local `/content` each session, which is usually faster than reading through the Drive FUSE mount.
  - After building extensions once per GPU arch, save `pip wheel` outputs or `TORCH_EXTENSIONS_DIR` as a tar on Drive.
- **Disconnect safety** **(I)**:
  - Write checkpoints and outputs to Drive every N iterations (gsplat `--save_steps`, MILo `--checkpoint_iterations`).
  - For DiffusionRenderer, process clip by clip and skip clips already done.
  - Run long jobs with `nohup … &> log &` inside the notebook so cell interrupts don't kill them. This does not survive VM deletion.
- **Exposing an API** (for example running the Inkray backend on Colab GPU while the frontend runs on the Mac) **(I)**:
  - The lowest-risk way is Colab's built-in kernel port proxy (`google.colab.output.serve_kernel_port_as_window` / `eval_js("google.colab.kernel.proxyPort(8000)")`). It stays inside the notebook's authenticated session. *This API name is from prior knowledge and was not re-verified in this session.*
  - cloudflared/ngrok tunnels work technically, but plausibly fall under "connecting to remote proxies" / "web service offerings", and risk an abuse block.
  - Use them briefly, if at all, and never on a zero-balance account.
- **Simplest architecture:** run all heavy steps as batch jobs on Colab, then `zip` and download `albedo/shading/normals` per Gaussian plus the decimated mesh, and run the browser painter locally (`python -m http.server`) **(I)**.

### Gaps
- No Google statement found that names ngrok or cloudflared explicitly.
- The current docs for Colab's port-proxy helper were not fetched.

## 5. Feasibility table and recommended GPU per step

Legend: VRAM / disk / time are from sources where cited; otherwise they are **(I)** estimates for an object-scale capture (~150–400 images).

| Step / component | Fits on | VRAM need | Disk | Time (est.) | Blackwell (G4) issues | Colab notebook | **Recommended** |
|---|---|---|---|---|---|---|---|
| Camera poses: COLMAP 4.2 global mapper / pycolmap | CPU, T4, L4 (or locally on Mac) | Small (I) | <5 GB (I) | 10–60 min (I) | None on CPU; cuda12 wheel vs Colab CUDA 13 (I) | nerfstudio demo uses `apt install colmap` (C) | **CPU/T4 or Mac** |
| gsplat 3DGS (simple_trainer) | T4, L4, A100, G4 | gsplat uses up to 4× less than Inria 3DGS (C); object scale ≪16 GB (I) | <10 GB | 15–40 min at 30k iters (I) + 5–60 min compile (C, #1001) | No wheels; build from source (C) | None official (C) | **L4** |
| gsplat 2DGS (normals) | T4, L4, A100 | as above (I) | <10 GB | as above; 2DGS TUs add ~4 min compile (C) | as above | None | **L4** |
| nerfstudio splatfacto | L4/A100 with own Py3.11 env | as gsplat | ~10 GB env | 20–40 min setup + training (I) | Needs cu128 + rebuild of gsplat 1.4 (C/I) | Official but stale: torch 2.0.1+cu118, cp310 tcnn (C) | **L4** (or skip nerfstudio) |
| DN-Splatter | L4/A100 (fragile) | Not stated; "dn-splatter-big" needs more (C) | ~10 GB + mono priors | Nerfstudio-like (C) | Pins nerfstudio 1.1.3 + gsplat 1.0.0 (C) | None | **A100-40 or L4**; prefer 2DGS/PGSR |
| MILo | A100 (cu118/121), G4 via MILo_rtx50 fork | Crashes reported even on H100-80 (C, #38); `--data_device cpu` helps (C) | ~10 GB | ~45 min on a 5090 for Truck (C, #38) | Needs fork (C, #20) | None | **A100-80** |
| PGSR | L4/A100 | Not stated | <10 GB | Not verified | cu118 default (C) | None | **A100-40 / L4** |
| Inria intr_decomp_3dgs | L4/A100 (cu124 OK), G4 with cu128 | Not stated (3 sequential 30k-iter stages) (C) | <10 GB | ~21–29 min on H100 (earlier report) | cu124 has no sm_120 → swap to cu128 (I) | None; viewer is desktop PyOpenGL, train headless (C) | **A100-40** (L4 likely OK) |
| DiffusionRenderer Cosmos (Inverse only) | A100-80 (tested), A100-40 (likely), G4 (needs porting) | ≥16 GB min; ~27 GB video peak; 48 GB recommended (C) | 70 GB recommended; Inverse weights 28.9 GB (C) | Unknown per clip; env setup 1–2 h (I) | CUDA 13 + TE from source + patches (C, #13) | None (C) | **A100-80GB** (A100-40 fallback with offload) |
| MVInverse | L4, A100, G4 | Not stated; grows with views (I) | 4.06 GB ckpt (C) | Seconds–minutes (feed-forward) | README pins cu118 → use cu128 (I) | HF Space only (C) | **L4** (A100 for many views) |
| Marigold IID-Lighting v1.1 / Normals v1.1 | T4, L4 | Few GB fp16 (I) | ~2 GB per model fp16 (C) | ~seconds per image (I) | None (pure torch) | Official Marigold Colab (depth) + diffusers pipeline (C) | **T4** |
| MoGe-2/3 | T4, L4 | Small; 60 ms/img on A100 (C) | 1.3 GB (C) | Minutes for all views | MoGe-3 pins CUDA 13 wheels (matches Colab) (C) | None official | **T4/L4** |
| compphoto/Intrinsic (CID) | T4, L4 | Not stated | Small | ~seconds per image (I) | None (pure torch) | **Official Colab** (C) | **T4** |
| Inkray backend (FastAPI) | L4 (Marigold V2), T4 (v1.1 models) | ~17 GB for Marigold V2 at 1024² (C) | ~43 GB for Marigold V2 (C) | n/a | MoGe-3 CUDA-only (C) | None; exposing it risks Colab policy (C/I) | **L4**, or run locally without V2 |

**Bottom line (I):**
- **L4** is the default workhorse: splat training, 2DGS, MVInverse, intrinsics and normals.
- **A100-80GB** (or A100-40 with offload) is for DiffusionRenderer and MILo, because sm_80 matches their tested stacks.
- **T4** is enough for the per-image models.
- **G4** is worth it only if the A100 is unavailable and you accept building every extension against cu128/cu130.
- The **TPUs are irrelevant**.
- Budget estimate for a full object pipeline: ~3–6 h of L4 (~5–12 units) + ~2–4 h of A100-80 (~15–36 units), which fits comfortably in one 100-unit Pro month.
