# Capturing rooms and object-in-context scenes for sharp, detailed Gaussian splats (as of 2026-11-20)

Labels: **Confirmed** = stated directly by the cited source (primary source where possible). **Inferred** = my reasoning or arithmetic built on cited facts, not stated by any source.

## Q1. Why splats look blurry up close (training side), and the fix for each cause

### Takeaway
The most common reason a room splat looks soft up close is that the trainer never saw the full-resolution photos. Both nerfstudio and gsplat downscale by default: nerfstudio caps the long side at 1600 px, gsplat's example trainer uses a data factor of 4, and Postshot has an image-size limit. After that, the usual causes are, roughly in order:
- too few pixels per mm on the surface (the camera was too far away, or the lens or 360 camera was too wide);
- motion blur and changing exposure in the source images;
- a Gaussian cap or densification setting that is too low, which leaves large Gaussians that never split.

### Cited Findings

**Downscaling defaults (check these first)**
- **Confirmed.** In nerfstudio's `NerfstudioDataParserConfig`, `downscale_factor` defaults to `None`, documented as "If not set, images are chosen such that the max dimension is <1600px". The code sets `MAX_AUTO_RESOLUTION = 1600`, doubles the factor until the long side is ≤1600 px, and logs `Auto image downscale factor of <N>`. Override it with `--pipeline.datamanager.dataparser.downscale-factor 1` (or `nerfstudio-data --downscale-factor 1`). — [nerfstudio_dataparser.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/data/dataparsers/nerfstudio_dataparser.py)
- **Confirmed.** The auto-downscale loop stops early if the pre-downsampled folder (`images_2`, `images_4`, …) does not exist. So the effective resolution depends on which folders `ns-process-data` created. — same source
- **Confirmed.** Splatfacto's `num_downscales=2` and `resolution_schedule=3000` mean "training starts at 1/2^d resolution, every n steps this is doubled". This is a coarse-to-fine warm-up and does not cap the final resolution. — [splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py)
- **Confirmed.** gsplat's `examples/simple_trainer.py` defaults to `data_factor: int = 4` ("Downsample factor for the dataset") and `max_steps = 30_000`. You must pass `--data_factor 1` to train at full resolution. — [gsplat simple_trainer.py](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/examples/simple_trainer.py)
- **Confirmed.** Postshot's "Limit Image Size" "specifies the maximum size of the larger dimension of an image… if set to 1920, images of size 3840x2160 will be downscaled to 1920x1080… this may lead to a loss in detail." — [Jawset Postshot Training Configuration](https://www.jawset.com/docs/d/Postshot+User+Guide/Interface/Training+Configuration)
- **Confirmed (secondary).** A search summary says the Postshot CLI example shows a default of 1600 and that `--max-image-size 0` appears in an example. I did not verify that 0 means "no limit". — [Postshot CLI docs](https://www.jawset.com/docs/d/Postshot+User+Guide/Command-line+Interface)

**Preprocessing path and pose errors**
- **Confirmed.** In a GitHub issue, undistorting with COLMAP's own tools gave about 0.9 dB higher PSNR than `ns-process-data images` on the same photos. — [nerfstudio #2849](https://github.com/nerfstudio-project/nerfstudio/issues/2849)
- **Confirmed.** A Metashape-posed dataset produced an "extremely blurry" splat after 30k iterations even with `num-downscales 0` and `downscale-factor 1`, while a 50-image set was sharp. The reporter suspected a problem with the pose conversion. No resolution fix appears in the thread. — [nerfstudio #3700](https://github.com/nerfstudio-project/nerfstudio/issues/3700)
- **Confirmed.** Splatfacto's camera optimizer defaults to `mode="off"`, and gsplat defaults to `pose_opt=False`. Pose refinement is opt-in. — [splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py), [gsplat simple_trainer.py](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/examples/simple_trainer.py)

**Gaussian cap, culling and densification**
- **Confirmed.** Splatfacto defaults:
  - `max_gs_num = 1_000_000`;
  - `densify_grad_thresh = 0.0008`;
  - `cull_alpha_thresh = 0.1`, documented as "One can set it to a lower value (e.g. 0.005) for higher quality";
  - `stop_split_at = 15000`;
  - `use_absgrad = True`;
  - `strategy = "default"`.

  — [splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py)
- **Confirmed.** `splatfacto-big` changes only `cull_alpha_thresh=0.005` and `densify_grad_thresh=0.0005`. `splatfacto-mcmc` sets `strategy="mcmc"`, `cull_alpha_thresh=0.005` and `stop_split_at=25000`. All three use `max_num_iterations=30000`. — [method_configs.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/configs/method_configs.py)
- **Confirmed.** AbsGS (Ye et al.): 3DGS adaptive density control "frequently suffers from over-reconstruction", which gives blurry renders. Gradient collision "prevents large Gaussians in over-reconstructed regions from splitting". A homodirectional (absolute) view-space gradient fixes this and recovers fine detail. — [arXiv 2404.10484](https://arxiv.org/abs/2404.10484)
- **Confirmed.** Postshot says "Scenes with lots of fine detail can be reconstructed best using a high Max Splat Count", and you can raise the count mid-training or resume with a new value. The Splat ADC profile has a "Splat Density" control for "how much detail will be created". — [Jawset Postshot docs](https://www.jawset.com/docs/d/Postshot+User+Guide/Interface/Training+Configuration)

**Anti-aliasing / mip effects**
- **Confirmed.** Mip-Splatting reports that vanilla 3DGS shows artifacts when the sampling rate changes, i.e. when you zoom in or out from the training views. Zooming in gives "high-frequency artifacts" or erosion. A 3D smoothing filter caps each Gaussian's frequency at the maximum sampling rate of the input views, and a 2D Mip filter handles zoom-out. — [Mip-Splatting arXiv 2311.16493](https://arxiv.org/pdf/2311.16493)
- **Confirmed.** Later work (AA-2DGS) notes that Mip-Splatting's 3D filter "produces blurry renderings and fails to accurately reconstruct high-frequency details" when zoomed in. — [AA-2DGS arXiv 2506.11252](https://arxiv.org/pdf/2506.11252)
- **Confirmed.** Splatfacto's `rasterize_mode` defaults to `"classic"`, which uses EWA splatting with a [0.3, 0.3] screen-space blur kernel. `"antialiased"` is optional. gsplat's `antialiased=False` default is noted as "Might slightly hurt quantitative metrics". — [splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py), [gsplat simple_trainer.py](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/examples/simple_trainer.py)

**Motion blur**
- **Confirmed.** BAD-Gaussians (ECCV 2024) models the blur formation and recovers the camera trajectory during each exposure, which lets it deblur 3DGS. — [arXiv 2403.11831](https://arxiv.org/abs/2403.11831)
- **Confirmed (third party).** A reproduction reports these PSNRs:

  | Method | Synthetic motion blur | Real motion blur |
  |---|---|---|
  | BAD-GS | 29.33 dB | 26.93 dB |
  | Deblur-GS | 28.23 dB | 25.78 dB |

  — [BSGS arXiv 2510.12493](https://arxiv.org/pdf/2510.12493)

**Exposure and white-balance changes**
- **Confirmed.** "If the camera changes exposure every few frames, the trainer may bake the lighting change into Gaussians and produce flicker, color bands, or floaters." — via search summary of [3dgsviewers capture tutorial](https://www.3dgsviewers.com/learn/guide/pipeline/capture) / [polyvia3d](https://www.polyvia3d.com/guides/gaussian-splatting-from-photos)
- **Confirmed.** Splatfacto has `use_bilateral_grid=False` by default ("handle the ISP changes in the image space"). gsplat offers `post_processing ∈ {"bilateral_grid","ppisp"}` (default None), plus an experimental `app_opt`. — [splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py), [gsplat simple_trainer.py](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/examples/simple_trainer.py)

**360° cameras**
- **Confirmed.** 360 pipelines usually cut each equirectangular frame into cubemap faces or about 18 virtual perspective cameras. — [realitystack](https://realitystack.substack.com/p/i-built-my-own-tools-to-turn-360)
- **Confirmed.** Cubemaps trade distortion for seams at the face boundaries, and pole pixels mostly go unused. — [captures.studio](https://www.captures.studio/blogs/best-360-camera-for-gaussian-splatting)
- **Confirmed.** "Noisy, blurred, or lens-smudged source footage tends to pass its weaknesses on to the splat." — [splatware](https://splatware.com/learn/gaussian-splatting-360-video)

### Inferences
- **Inferred.** A user who ran the defaults probably trained on images about 1600 px wide (nerfstudio) or at ¼ resolution (gsplat example). That alone costs 2–4× in linear detail compared with 4–6K source photos, so it is the first thing to rule out.
- **Inferred.** "Blurry when zooming in" usually comes from two causes acting together:
  1. Not enough source pixels on the surface. This is a capture limit and no trainer can recover it.
  2. Large Gaussians left un-split in areas that are undersampled or seen only from far away. This is a densification limit, and AbsGS, MCMC with a higher cap, lower cull thresholds and more steps help.

  Anti-aliasing filters (Mip-Splatting) prevent artifacts when you zoom past the training resolution, but they deliberately blur. They do not add detail.
- **Inferred.** Many 4K cubemap faces have only about 1024 px per 90°. A 360 camera therefore gives far fewer pixels per degree than a phone's main lens, so 360-only room captures will be soft up close. See Q4 for the numbers.

### Gaps
- I did not verify whether Postshot's `--max-image-size 0` disables downscaling, or what the current Postshot GUI default is.
- I found no primary source for "Deblurring 3DGS" (Lee et al.) results, nor a single benchmark of exposure compensation's effect on sharpness.

## Q2. Training-time fixes and typical good settings (room scale)

### Takeaway
Train at full resolution (or at least at a long side of 3K+). Use MCMC or a "big"/absgrad densifier with a cap of 3–6M Gaussians for a detailed room. Turn on pose refinement and bilateral-grid or appearance compensation if exposure drifted. Train longer than 30k steps when the Gaussian count is high. Postshot's Splat3 profile is its recommended profile for detail.

### Cited Findings
- **Confirmed.** Postshot:
  - "The Splat3 profile is currently the recommended profile for most scenes" and "can best reconstruct fine details in both the foreground and background".
  - Splat MCMC "can also be more forgiving with regard to artefacts in the input images".
  - Default steps are estimated from the image count, but "there can still be significant improvements in image quality after twice that amount or more."
  - Anti-aliasing "prevents artefacts when zooming away from the original camera positions" but may not be supported by third-party viewers.

  — [Jawset Postshot docs](https://www.jawset.com/docs/d/Postshot+User+Guide/Interface/Training+Configuration)
- **Confirmed (practitioner, Aug 2026).**
  - Postshot: Splat3, use all images, and turn on photometric compensation if exposure drifted.
  - Max splats: about 1–3M to start, up to 6M if needed.
  - About 500k steps as a target, but stop when quality plateaus (one scan plateaued at ~162k).
  - About 1–2 h for a room-sized scene.

  — [Tommy Lahitte, Gaussian Splatting Best Practices (16 Aug 2026)](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)
- **Confirmed (anecdotal).** One detailed indoor Postshot capture used image size 1920 with 3–6M max splats. — via search summary of [note.com/mappou](https://note.com/genial_rail2789/n/n5f807a023b91?hl=en) and [dazaistudio](https://dazaistudio.com/blog/postshot-3dgs-training)
- **Confirmed.** gsplat:
  - It has `default` (original densification) and `mcmc` subcommands. MCMC uses `init_opa=0.5`, `init_scale=0.1`, `opacity_reg=0.01` and `scale_reg=0.01`.
  - `--steps_scaler` scales all schedules.
  - `pose_opt`, `app_opt`, and `post_processing=bilateral_grid|ppisp` are available, and `packed=True` reduces memory.

  — [gsplat simple_trainer.py](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/examples/simple_trainer.py)
- **Confirmed (secondary).** In the gsplat paper's MipNeRF360 benchmark, MCMC reached about 29.18 PSNR with about 1.00M Gaussians and about 1.98 GB of memory. The default strategy used about 3.24M Gaussians. — [gsplat paper arXiv 2409.06765](https://arxiv.org/html/2409.06765v1)
- **Confirmed.** Houdini's gsplat-based training node documents that the cap limits only *new* Gaussians and cannot remove initial points. — [SideFX ML Train GSplats](https://www.sidefx.com/docs/houdini/nodes/top/ml_traingsplats.html)
- **Confirmed.** Taming 3DGS trains on a fixed budget with "score-based" constructive densification. It reports more than 5× smaller models and faster training on consumer hardware. — [Taming 3DGS arXiv 2406.15643](https://www.arxiv.org/pdf/2406.15643)
- **Confirmed.** For large scenes:
  - Hierarchical-3DGS trains chunks independently and merges them into a LoD hierarchy.
  - Octree-GS uses LoD octree anchors and reports up to 10× speed-ups in large scenes.

  — [Octree-GS arXiv 2403.17898](https://arxiv.org/html/2403.17898v2)
- **Confirmed.** LichtFeld Studio:
  - Features: MCMC, bilateral-grid appearance modelling, 3DGUT for distorted camera models, and (in v0.5.4) normal-guided training.
  - v0.5.4.2 is dated 1 Nov 2026.
  - It needs an NVIDIA GPU with compute capability 7.5 or higher. A T4 is CC 7.5; the CC value is my knowledge, not stated in the source.

  — [LichtFeld GitHub](https://github.com/MrNeRF/LichtFeld-Studio/), [radiancefields.com LichtFeld page](https://radiancefields.com/platforms/lichtfeld-studio)
- **Confirmed.** Splatfacto's docs say it uses gsplat as the rasterizer (`pip install gsplat`). gsplat builds its CUDA code JIT on first run, so it needs a working CUDA toolchain. That is a plausible failure point on Colab. — [nerfstudio splat docs](https://docs.nerf.studio/nerfology/methods/splat.html), [gsplat README](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/README.md)

### Inferences
**Recommended starting recipe (Inferred, built on the defaults above)**

*nerfstudio*
```
ns-train splatfacto-big \
  --pipeline.model.strategy mcmc --pipeline.model.max-gs-num 3000000 \
  --pipeline.model.use-bilateral-grid True \
  --pipeline.model.camera-optimizer.mode SO3xR3 \
  --max-num-iterations 60000 \
  nerfstudio-data --downscale-factor 1
```
- Exact flag spellings vary by version; verify them with `ns-train splatfacto-big --help`.

*gsplat*
```
simple_trainer.py mcmc --data_factor 1 --strategy.cap-max 3000000 \
  --pose_opt --post_processing bilateral_grid --steps_scaler 2
```
- Plus `--packed` if VRAM is tight.

*Steps and VRAM*
- For 3–6M Gaussians at full resolution, plan for 60k–100k+ steps on gsplat/splatfacto. Postshot's step count is a different unit, so its ~150k–500k steps are not directly comparable.
- On Colab, a T4 (16 GB) will be tight at full-res 4K plus 3M+ Gaussians. Options:
  - cache images on the CPU or use a longer side of about 3000 px;
  - use the L4 (24 GB) or A100 (40/80 GB) for 4–6M.

  These VRAM claims are not benchmarked; they are extrapolated from about 2 GB per 1M Gaussians in the gsplat MCMC benchmark at lower resolution. Image caching dominates at 4K.

*Object-in-context captures (Deep Brush: chair plus floor)*
- Sharp surfaces and good normals argue for:
  - gsplat's 2DGS mode, PGSR or MILo for geometry, or LichtFeld's normal-guided training;
  - a capped but dense MCMC model (1–2M is plenty for a single object plus its surroundings).
- I did not research PGSR/MILo specifics in this pass.

*Deblurring*
- Deblurring methods (BAD-Gaussians) are a rescue for an existing blurry dataset. Re-shooting with a fast shutter is cheaper and better.

### Gaps
- I did not confirm the exact current `MCMCStrategy.cap_max` default in gsplat (believed to be 1,000,000). The search did not surface it.
- I did not verify that the official nerfstudio Colab is broken in 2026. No source found; only a 2024 viewer-connection issue ([#3141](https://fr.github.com/nerfstudio-project/nerfstudio/issues/3141)).
- No VRAM benchmarks at 4K full-resolution training on T4/L4/A100.
- I did not research PGSR, MILo, 2DGS settings or Analytic-Splatting in this pass.

## Q3. Capture best practices for rooms and object-in-context scenes (2025–26)

### Takeaway
Shoot sharp stills, or high-bitrate video sampled at 1–5 fps, with exposure, focus and white balance locked. Use a fast shutter (1/250–1/1000 s handheld) and accept a higher ISO rather than blur. Translate rather than rotate in place. Make three height passes (eye level, low looking up, high looking down), so every surface is seen from about 20 views. Add a close-range pass over any area where you want zoom-in detail. Room captures typically need 100–300+ images; dense academic captures use 1000+.

### Cited Findings

**Exposure and shutter**
- **Confirmed.** Lahitte (Aug 2026):
  - shutter 1/400–1/1000 s (1/800–1/1000 recommended);
  - stop the aperture down as far as light allows;
  - raise ISO only as needed, because "noise is preferable to blur, never the other way around";
  - use a flat/Log profile;
  - action cams (small sensor) give near-zero depth-of-field blur;
  - avoid extreme fisheye.

  — [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)
- **Confirmed (conflicting thresholds).** Shutter advice ranges from "1/500s or faster" ([Medium student guide 2026](https://medium.com/@Jamesroha/gaussian-splatting-a-complete-student-guide-to-3d-capture-in-2026-1195a6265870)) down to "1/60s minimum handheld, faster is better" ([Vulkan docs capture tutorial](https://docs.vulkan.org/samples/latest/samples/complex/render_octomap/Tutorials/capturing-gaussian-splats.html)). ISO advice is 100–400 ([polyvia3d](https://www.polyvia3d.com/guides/gaussian-splatting-from-photos)) vs 400–800 on a DSLR (Vulkan).
- **Confirmed.** On phones, lock focus and exposure before walking (tap and hold). — [polyvia3d mobile guide](https://www.polyvia3d.com/guides/gaussian-splatting-mobile-capture), [ar-go.co](https://ar-go.co/blog/gaussian-splatting-capture-tools/)

**Path, overlap and image count**
- **Confirmed.** Lahitte's path rules:
  - "Translate, don't just rotate";
  - at least 3 passes (eye level, low angle up, high angle down);
  - about 20 views per point;
  - over-scan rather than under-scan.

  — [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)
- **Confirmed.** 60–80% overlap between neighbouring photos. Move slowly and pause before each handheld shot. Don't move chairs, doors or curtains during the capture. — via search summary of [3dgsviewers](https://www.3dgsviewers.com/learn/guide/pipeline/capture) / [Volinga](https://web.volinga.ai/capturing-gaussian-splats-blog/)
- **Confirmed.** Postshot: "most reasonable results require about 100 or more images… This will then also require good image resolution, sharpness and camera pose accuracy." Its "Use Best Images" option selects sharp, well-distributed frames. — [Jawset Postshot docs](https://www.jawset.com/docs/d/Postshot+User+Guide/Interface/Training+Configuration)
- **Confirmed.** "Most object and room-scale captures use roughly 100 to 300 images," and overlap between views from different positions is key. — [RadianceFields.com Buyer's Guide 2026](https://radiancefields.com/buyers-guide)

**Stills vs video**
- **Confirmed.** Lahitte prefers continuous video sampled down to about 1–5 fps and exported as max-quality full-res JPEGs. — [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)
- **Confirmed.** Luma works from walk-around video, while Scaniverse trains on the device in minutes. Scene size is limited by phone memory. LiDAR is not needed for the splat. — via search summary of [ar-go.co](https://ar-go.co/blog/gaussian-splatting-capture-tools/), [captures.studio tools](https://www.captures.studio/blogs/best-tools-for-creating-3d-gaussian-splats)

**Academic capture protocols**
- **Confirmed.** ScanNet++:
  - Per scene: 33 MP DSLR (fisheye) images, iPhone RGB-D, and a Faro laser scan (about 4 scan positions for a medium room).
  - Capture takes about 30 min per scene, and over 2 h for large ones.
  - 1006 scenes; fisheye images are undistorted to pinhole by its toolbox.

  — [ScanNet++ arXiv 2308.11417](https://arxiv.org/pdf/2308.11417), [ScanNet++ docs](https://scannetpp.mlsg.cit.tum.de/scannetpp/documentation)
- **Confirmed.** Zip-NeRF scenes have 1000–2000 photos each, shot with a 180° fisheye. The distributed undistorted images are 1392×793 to 2000×1140. — [Zip-NeRF via search summary](https://arxiv.org/pdf/2304.06706), [SMERF](https://arxiv.org/pdf/2312.07541)
- **Confirmed.** Lanvin, Hu, Lucas, Bousseau and Drettakis, "Intrinsic decomposition and editing of 3D Gaussian splats" (PACMCGIT 9(1), May 2026). Real scenes were captured with a Canon EOS R6 in continuous shooting mode, dense enough to be treated as video. — [arXiv 2606.31637](https://arxiv.org/pdf/2606.31637), [ACM DL](https://dl.acm.org/doi/10.1145/3804495)

**Lighting and flicker**
- **Confirmed.**
  - Turn on all ambient lights for even illumination.
  - Block sunlight.
  - Avoid mixing warm and cool light, and avoid window hot-spots.

  — via search summary of [freegaussian indoor lighting guide](https://www.freegaussian.ai/blog/indoor-gaussian-splatting-lighting-guide)
- **Confirmed.** Mains lighting flickers at twice the line frequency (120 Hz on 60 Hz mains, as in the US). Banding is avoided by using an exposure that is a multiple of the flicker period: 1/60 or 1/120 s in the US (1/50 or 1/100 s on 50 Hz mains). Some LEDs flicker at hundreds to thousands of Hz. — [Photography Life](https://photographylife.com/light-frequency-issue), [Imatest](https://www.imatest.com/wp-content/uploads/2020/03/Describing_Sampling_flicker_Talk_EI2020-1.pdf)
- **Confirmed.** A Penn State study found that a slower shutter and higher ISO reduce LED-dimming banding. — [PSU IEE](https://iee.psu.edu/news/iso-settings-and-led-dimming-impact-video-quality)

**Shiny surfaces and floors**
- **Confirmed.** Lahitte suggests replacing floor splats with a photogrammetry mesh made from the same photos to get cleaner flat surfaces. — [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)

### Inferences
**Lecture hall (US, 60 Hz mains)**
- **Inferred.** Fast shutters (1/500+) under fluorescent or cheap LED fixtures risk banding and frame-to-frame brightness shifts. Test a few frames at 1/120 and 1/250 s with the camera's flicker-reduction feature on, if it has one.
- **Inferred.** If banding appears, use 1/120 s. Brace the camera (monopod, or pause before each shot) and raise ISO. A mirrorless camera with IBIS at 1/120 s is usually sharp when stationary.

**Camera choice**
- **Inferred.** Ranking for detail:
  1. Mirrorless or DSLR with a 24–35 mm-equivalent prime (24–45 MP).
  2. Phone main lens (24–26 mm-equivalent, 12–48 MP; use the 48 MP / ProRAW or full-res mode, not the binned 12 MP if possible).
  3. Phone ultrawide (softer, about 2× fewer px/degree).
  4. 360 camera (far fewer px/degree).
- **Inferred.** A 360 camera is good for the room-wide overview and for robust poses, but not for zoom-in detail.

**Hierarchical capture for a room plus a detail area**
1. Overview pass: perimeter walk facing inward and facing outward, at 2–3 heights.
2. Medium pass along the aisles and rows.
3. Close pass (0.5–1 m) orbiting each detail target, e.g. the Deep Brush chair.

- Keep the passes overlapping so that one structure-from-motion solve registers them all.
- Train one model with a high cap. Hierarchical-3DGS or Octree-GS is only needed at building scale.

**Chair plus floor (object-in-context)**
- **Inferred.** Use 150–300 photos:
  - two to three orbits at different heights about 0.6–1.2 m from the chair;
  - plus a ring further out (about 2 m) that includes the floor context;
  - plus top-down shots for the seat, and low shots for the legs.
- Textured floor or a mat helps SfM. Don't move the chair between passes.

**Textureless walls, glass and shiny surfaces**
- **Inferred.**
  - Make sure every frame includes some textured content (edges, furniture).
  - Temporarily add markers or tape to large blank walls if allowed.
  - Shoot glass and screens at oblique angles and expect floaters.
  - A polarizing filter can cut reflections on a mirrorless camera.

**People**
- **Inferred.** Capture when the room is empty. If people are present, mask them (e.g. SAM-based masks; nerfstudio and gsplat accept masks) or drop those frames.

### Gaps
- Official Polycam, Luma, Scaniverse and RealityScan room-capture guides were not fetched directly. The phone-app claims above come from 2026 third-party blogs, which disagree on quality rankings.
- No source confirmed the exact image count in Lanvin et al. 2026 ("a few hundred" is unverified).
- No splat-specific study of fluorescent or LED flicker in lecture halls was found. The advice is general photography practice.

## Q4. How much detail is achievable: rule of thumb

### Takeaway
A splat cannot resolve detail finer than about 2–3 training-image pixels projected onto the surface. Plan the capture distance from the required mm per pixel:

> **mm per pixel ≈ distance (mm) × 2·tan(HFOV/2) / image width (px)**

Then **halve or third that again** to get the smallest legible feature.

### Cited Findings
- **Confirmed.** Mip-Splatting ties the maximum resolvable frequency of each Gaussian to the maximal sampling rate of the input views. Rendering past it (zoom-in) yields artifacts, or blur if it is filtered. — [Mip-Splatting](https://arxiv.org/pdf/2311.16493)
- **Confirmed.** "Source quality sets the ceiling" for 360-derived splats. — [splatware](https://splatware.com/learn/gaussian-splatting-360-video)

### Inferences
These are **Inferred** worked examples, using standard geometry (sampling theory needs at least 2 px per cycle).

| Setup | HFOV and width | mm/px | At 4 m | At 1 m | At 0.5 m |
|---|---|---|---|---|---|
| Phone main, 4032 px wide | ~69°, covers ~1.38 m at 1 m | ≈0.34 mm/px at 1 m | ~1.4 mm/px; smallest feature ~3–4 mm | ~0.7–1 mm features | ~0.4 mm features |
| Phone main, downscaled to 1600 px (nerfstudio default) | same | ≈0.86 mm/px at 1 m | ≈3.5 mm/px; ~1 cm features | — | — |
| Phone ultrawide, 13 mm-eq | ~108°, 4032 px | ≈0.69 mm/px at 1 m | ≈2.8 mm/px | — | — |
| Pano 4096 px wide | 360° | ≈1.53 mm/px at 1 m | ≈6 mm/px; ~1.5–2 cm features | — | — |
| 8K 360 camera, 7680 px wide | 360° | ≈0.82 mm/px at 1 m | ≈3.3 mm/px | — | — |
| 24 MP full-frame with 35 mm lens | ~54°, 6000 px | ≈0.17 mm/px at 1 m | ≈0.7 mm/px | — | — |

Notes on the table:
- **Phone main at 4 m:** a lecture-hall overview from the aisle gives a smallest legible feature of about 3–4 mm (2–3 px), so text under about 1–2 cm tall will be mush.
- **4096-px pano (Cupix-style):** at 4 m, ~6 mm/px means features of about 1.5–2 cm. This is very soft.
- **8K 360 camera:** at 4 m, ~3.3 mm/px is still worse than the phone main at full res.

**Planning rule (Inferred)**
1. Choose the smallest feature F that must look crisp.
2. Require ≤ F/3 mm per training pixel.
3. Solve for distance: d ≤ (F/3) × width_px / (2·tan(HFOV/2)).

Worked example: 2 mm detail on a chair with a phone main lens at full res gives d ≤ 0.67 × 4032 / 1.375 ≈ 1.9 m. If it is downscaled to 1600 px, d ≤ 0.78 m.

**Other factors (Inferred)**
- Several views per point slightly improve effective resolution by multi-view averaging, but motion blur, JPEG/video compression and lens softness reduce it. Treat the table as an upper bound.
- Video frames are typically 4K (3840 px), heavily compressed and often shot at slower shutter speeds, so expect at least 1.5–2× worse effective resolution than stills from the same sensor.

### Gaps
- No published empirical curve of "splat resolvable detail vs input GSD" was found. The factor of 2–3 px is from sampling theory and photogrammetry convention, not from a splat-specific study.

## Q5. Diagnostic checklist for a blurry room splat

### Takeaway
Work from the data forward. Confirm the training resolution, then source sharpness, then pose quality. Then use the training-view vs novel-view comparison to separate "underfit" (the model is too small or trained too briefly) from "under-captured" (not enough views or pixels) from "pose error".

### Cited Findings
- **Confirmed.** nerfstudio logs `Auto image downscale factor of N` at startup. Check the log and which `images_N` folder was used. — [nerfstudio_dataparser.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/data/dataparsers/nerfstudio_dataparser.py)
- **Confirmed.** gsplat defaults to `data_factor=4`. — [gsplat simple_trainer.py](https://raw.githubusercontent.com/nerfstudio-project/gsplat/main/examples/simple_trainer.py)
- **Confirmed.** In Postshot, check "Limit Image Size". — [Jawset](https://www.jawset.com/docs/d/Postshot+User+Guide/Interface/Training+Configuration)
- **Confirmed.** After alignment, inspect the camera path. "Stray cameras floating outside the space, below the floor, or clustered" indicate bad alignment. — [Lahitte](https://tommylahitte.com/blog/gaussian-splatting-best-practices/)
- **Confirmed.** The preprocessing or undistortion path alone changed PSNR by about 0.9 dB. — [nerfstudio #2849](https://github.com/nerfstudio-project/nerfstudio/issues/2849)
- **Confirmed.** Splatfacto caps the model at 1M Gaussians by default, and Postshot recommends raising Max Splat Count for detail. — [splatfacto.py](https://raw.githubusercontent.com/nerfstudio-project/nerfstudio/main/nerfstudio/models/splatfacto.py), [Jawset](https://www.jawset.com/docs/d/Postshot+User+Guide/Interface/Training+Configuration)

### Inferences
**Checklist (Inferred, built on the above)**

1. **Training resolution.**
   - Grep the training log for the downscale factor, or check `data_factor` / `Limit Image Size`.
   - Compare the rendered training-view resolution with the original photo resolution.
   - Fix: `--downscale-factor 1` / `--data_factor 1`.
2. **Source sharpness.**
   - Look at 100% crops of 10 random photos.
   - Compute the variance of the Laplacian per image, and drop the bottom 10–20% (Postshot "Use Best Images" does this).
   - Check the EXIF shutter: >1/60 s handheld is suspect.
   - For video, check the bitrate and the frame resolution.
3. **Exposure consistency.**
   - Plot mean brightness and white balance over the sequence.
   - Look for banding stripes (flicker).
   - Fix: re-shoot locked, or enable a bilateral grid, appearance compensation or photometric compensation.
4. **Pose quality.**
   - COLMAP: mean reprojection error. Under about 0.5–0.8 px is good; above 1 px is suspect. These thresholds are a common rule of thumb, not sourced here.
   - Check the registered-image fraction and track length.
   - Look for doubled edges or "ghost" copies in the splat.
   - Fix: re-run SfM at full resolution with exhaustive or sequential matching, and enable `pose_opt` / camera optimizer.
5. **Training view vs novel view.**
   - Render an exact training camera and compare it with the photo at 100%. If the training view is also blurry, the model is underfit or under-resolved: raise the resolution, the Gaussian cap, the steps, and use absgrad/MCMC.
   - If the training view is sharp but novel views are blurry or floaty, there is not enough view coverage, or the pose is wrong. Re-capture with more viewpoints or close passes.
   - If only zoomed-in views are bad, you are beyond the capture GSD (Q4). Get closer photos; anti-aliasing only hides it.
6. **Gaussian count and size distribution.**
   - Count the Gaussians. Did they hit the cap (1M default) early?
   - Histogram the Gaussian scales in the problem area. Many large Gaussians there means densification stalled.
   - Fix: raise the cap, lower `densify_grad_thresh` and `cull_alpha_thresh` (splatfacto-big values), set a later `stop_split_at`, and train longer.
7. **Floaters.**
   - View from outside the room. Floaters in front of the cameras smear detail.
   - Fixes:
     - MCMC with opacity and scale regularization;
     - more views of the floater region;
     - masks for moving people;
     - post-hoc floater pruning.
8. **Panos specifically.**
   - If the room was captured with a 360 camera, compute px/degree. A 4096-px pano is about 11 px/degree, vs about 58 px/degree for a phone main at 4032 px. Accept that the result is an overview-quality splat and add a phone or mirrorless close pass.

### Gaps
- I found no source giving official COLMAP reprojection-error thresholds for splatting. The thresholds above are a rule of thumb.
- I found no published tool or script that automates this whole checklist.
