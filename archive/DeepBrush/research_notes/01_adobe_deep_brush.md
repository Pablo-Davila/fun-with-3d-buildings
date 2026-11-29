# Adobe Project Deep Brush (MAX Sneaks 2026), related Adobe sneaks, and the research behind them

Research date: 2026-11-19. Labels: **Confirmed** means a cited source states it; **Inferred** is my reasoning.

## Q1. What exactly is Project Deep Brush, who presented it, and who is on the team?

### Takeaway
Deep Brush is an Adobe Labs research project. Iliyan Georgiev (Research Scientist, Adobe Research London) presented it at the MAX 2026 Sneaks on 2026-11-11 and leads its seven-person team. Unlike most sneaks, it is publicly usable right now as a research preview in the new "Adobe Labs Playground" at projectdeepbrush.adobelabs.com. Adobe publishes no paper or model details for it.

### Cited Findings
- **Confirmed:** the learn-more short link `adobe.ly/4it6zJW` 301-redirects to `https://labs.adobe.com/sneaks/deep-brush`. — [adobe.ly redirect, fetched 2026-11-19](https://adobe.ly/4it6zJW)
- **Confirmed:** the Labs page names **Iliyan Georgiev** as presenter and team lead. The team is **Iliyan Georgiev (lead), Nathan Carr, Giorgio Gori, Tuanfeng Wang, Daichi Ito, Sam Sartor, Adria Navarro**. — [Adobe Labs: Project Deep Brush](https://labs.adobe.com/sneaks/deep-brush)
- **Confirmed:** Labs page description:
  - It separates images into "physically decomposed layers" for painting, retouching and lighting, and "each stroke respects shadows, geometry, and lighting".
  - The AI infers geometry, lighting and surface colour from a single photo.
  - The team worked with a professional artist.
  - Features named: Warp Mode (paint follows curved surfaces), masking (including a colour mask), and light painting and lighting adjustment.
  - Use cases named: graffiti, signage, wraps, product mockups, and makeup or hair colour changes.
  - "Try it" link: projectdeepbrush.adobelabs.com. Sneak video: video.tv.adobe.com/v/3492660.
  - The page lists no papers, model or hardware details.
  - Related Adobe tools it lists: Generative Fill, Object Selection, Illustrator Mockups, and Substance 3D Painter. It notes that Painter needs a 3D model rather than inferring geometry from a 2D photo.

  — [Adobe Labs: Project Deep Brush](https://labs.adobe.com/sneaks/deep-brush)
- **Confirmed:** the preview app at projectdeepbrush.adobelabs.com has the page title "Project Deep Brush (Preview) | Adobe Labs". The body is client-rendered, so no text could be fetched. — [projectdeepbrush.adobelabs.com](https://projectdeepbrush.adobelabs.com)
- **Confirmed:** Georgiev is a "Research Scientist at Adobe" based at Adobe Research London. — [Iliyan Georgiev home page](http://xn--h1aaij3g.com/)
- **Confirmed:** Adobe Blog's one-liner: Deep Brush "uses AI to understand an image's shape, color and lighting". Brushstrokes follow surface contours, colour changes keep natural shadows, and light can be painted into a scene.
  - It is a research preview in the new **Adobe Labs Playground**, alongside Project Hands On and "Project Custom Filters" (described as a capability being explored for Photoshop).
  - Feedback goes to labs@adobe.com.

  — [Adobe Blog, MAX 2026 Sneaks (2026-11-11)](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks)
- **Confirmed:** Adobe Research's MAX 2026 news post describes Deep Brush as separating images into "physically decomposed layers", with the quote "It feels like applying paint in the real world, respecting shadows, geometry, and lighting." The post does not name presenters or papers. — [Adobe Research news, MAX 2026](https://research.adobe.com/news/adobe-max-2026-adobe-research-puts-more-control-in-creators-hands-with-new-ai-tools/)
- **Confirmed:** Sneaks event details:
  - Held 2026-11-11 during MAX (Nov 10–12, Miami Beach Convention Center).
  - Hosted by Terry Crews, with co-host Kelsey Slay (per a Spanish-language report).
  - Deep Brush and Hands On can be tried through Adobe Labs, and Adobe has not committed to shipping any of them.

  — [Agile Brand Guide](https://agilebrandguide.com/adobe-max-2026-sneaks-preview-10-research-projects-across-video-audio-and-design/); [DIYPhotography](https://www.diyphotography.net/adobe-max-2026-sneaks-preview/); [ReasonWhy (ES)](https://www.reasonwhy.es/actualidad/adobe-max-2026-sneaks-diez-proyectos-inteligencia-artificial-creatividad); [MakeUseOf](https://www.makeuseof.com/saw-adobes-wildest-experiments-at-max-and-you-can-try-two-of-them-right-now/)
- **Confirmed:** the full MAX 2026 Sneaks list (10):
  1. **Scene Sweep:** one edit applied across video cuts and camera angles.
  2. **Screen Test:** builds an AI character's look, voice and personality.
  3. **Live Set:** directs video during playback.
  4. **On Cue:** an editable timing signal for generated video and audio.
  5. **Sound Bender:** extracts sounds from a mix and reshapes them.
  6. **Deep Brush.**
  7. **Sight Span:** a single image becomes a navigable 3D-like world.
  8. **Hands On:** on-canvas drag controls, "powered by Project Helios".
  9. **Rinse Repeat:** copies an edit to another part of an image, rebuilt with native Photoshop tools.
  10. **Link Up:** drag-to-place design elements with perspective and scale adaptation, output as vectors.

  — [Adobe Blog](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks); [Adobe Research news](https://research.adobe.com/news/adobe-max-2026-adobe-research-puts-more-control-in-creators-hands-with-new-ai-tools/)

### Inferences
- **Inferred:** the auto-caption spellings "Ilan Gorg" / "Ilian Gorgf" are mis-transcriptions of "Iliyan Georgiev". The Labs page names him as presenter, which resolves the coordinator's hypothesis.
- **Inferred:** the team covers what the demo needs:
  - Georgiev: rendering and intrinsic diffusion (RGB↔X, IntrinsicEdit).
  - Tuanfeng Wang: humans and 3D; also V-RGBX and Can3Tok with Georgiev. This fits the face/neck tattoo demo.
  - Giorgio Gori and Nathan Carr: geometry processing. This fits Warp-mode surface parameterisation.
  - Sam Sartor: multi-channel diffusion adaptation (Teamwork) for intrinsic decomposition and neural shading.
  - Daichi Ito: Adobe's 3D/Substance and artist-facing side; likely the "professional artist" link, but unverified.
- **Inferred:** Adria Navarro's role and affiliation are unknown (possibly an intern or engineer).

### Gaps
- No primary Adobe source gives Georgiev's exact title for the sneak or the team members' roles.
- Adobe published no paper, model card or technical write-up for Deep Brush. The preview app's text could not be fetched, so its terms, supported inputs and limits are unknown.
- No coverage from The Verge, PetaPixel or CNET specifically on Deep Brush was found in my searches.

## Q2. Which research is Deep Brush likely built on?

### Takeaway
Adobe does not link any paper to Deep Brush. The strongest candidates are Georgiev's own intrinsic-diffusion line: RGB↔X (2024) → IntrinsicEdit (2025) → V-RGBX (CVPR 2026). Sartor's Teamwork (SIGGRAPH Asia 2025) and Overpainting (2026) also fit, as do the UniLight lighting representation (CVPR 2026) and the material-selection papers (MatSelection, MAOAM). All of these links are **inferred** from shared authors and matching capabilities. Careaga & Aksoy's colourful-diffuse decomposition is an SFU paper with no confirmed Adobe link.

### Cited Findings
**Georgiev's 2024–2026 papers, as listed on his home page.** — [home page](http://xn--h1aaij3g.com/)
- Image editing and intrinsics:
  - RGB↔X (SIGGRAPH 2024)
  - IntrinsicEdit (SIGGRAPH 2025, TOG)
  - V-RGBX (CVPR 2026)
  - UniLight: unified lighting representation (CVPR 2026). Zhang, Georgiev, Fischer, Hold-Geoffroy, Lalonde, Deschaintre. Code: github.com/lvsn/UniLight.
  - ResEdit: residual embeddings for precise generative editing (EGSR 2026)
  - Overpainting: localized context-aware diffusion editing (arXiv 2026). Sartor, Georgiev, Fischer, Deschaintre, Peers.
- Material selection:
  - Fine-grained spatially varying material selection (SIGGRAPH Asia 2025)
  - MAOAM: unified object & material selection with VLMs (SIGGRAPH 2026). Code: github.com/adobe-research/obj-and-mat-selection.
  - SAMa: material-aware 3D selection (3DV 2026)
- Gaussian splats:
  - Can3Tok: scene-level 3D Gaussian tokenisation (ICCV 2025). Gao, Georgiev, T. Y. Wang, Singh, Neumann, Yoon.
  - Stochastic ray tracing of transparent 3D Gaussians (EGSR 2025)
  - Stochastic ray tracing for 3DGS reconstruction (CVPR 2026)

**RGB↔X** (Zeng, Deschaintre, Georgiev, Hold-Geoffroy, Hu, Luan, Yan, Hašan; Adobe Research; SIGGRAPH 2024)
- **Confirmed:** two conditional diffusion models built on Stable Diffusion 2.1. RGB→X estimates albedo, normal, roughness, metallicity and irradiance; X→RGB synthesises an image from full or partial channels. — [arXiv 2405.00666](https://arxiv.org/html/2405.00666v1)
- **Confirmed:** code is at github.com/zheng95z/rgbx (Diffusers-based). Weights are on Hugging Face as `zheng95z/rgb-to-x` and `zheng95z/x-to-rgb`.
  - NVIDIA GPU only; ≥12 GB VRAM recommended.
  - The paper's exact checkpoint was lost, and the released demo predicts roughness and metallicity separately.

  — [GitHub rgbx](https://github.com/zheng95z/rgbx)
- **Confirmed (via IntrinsicEdit):** RGB↔X was trained mostly on indoor data, so outdoor scenes and humans are poorly handled. — [IntrinsicEdit arXiv](https://arxiv.org/html/2505.08889v2)

**IntrinsicEdit** (Lyu, Deschaintre, Hold-Geoffroy, Hašan, Yoon, Leimkühler, Theobalt, Georgiev; MPI Informatik + Adobe; SIGGRAPH 2025 / ACM TOG; DOI 10.1145/3731173; arXiv 2505.08889, May 2025)
- **Confirmed:** builds on RGB↔X.
  - Input: an RGB image plus user edits to the intrinsic channels (albedo, normal, roughness, irradiance; metallicity was dropped as unreliable).
  - Output: an edited RGB image in which shadows, reflections and global illumination update to match.
  - Uses exact diffusion inversion and disentangled channel manipulation, with no fine-tuning.
  - Tasks: material and texture edits, relighting via irradiance, object removal and object insertion.
- **Confirmed:** speed on an H100 at 512²: about 75 s of pre-processing (≈20 s decomposition, 15 s prompt optimisation, 40 s inversion), then about 5 s per edit. 1920×1080 takes about 500 s; 4K is infeasible because of memory.
- **Confirmed:** limitations:
  - Outdoor scenes and humans are weak.
  - Roughness edits are less reliable than albedo edits.
  - Metals, transparency, skin, hair, fur and fabric are hard.
  - The SD 2.1 VAE loses detail, so identity is not fully preserved.
  - Slow compared with feed-forward methods.

  — [IntrinsicEdit arXiv v2](https://arxiv.org/html/2505.08889v2); [Adobe Research publication page](https://research.adobe.com/publication/intrinsicedit-precise-generative-image-manipulation-in-intrinsic-space)
- **Confirmed:** Georgiev's page links code at github.com/LinjieLyu/IntrisinEdit; the project page is intrinsic-edit.github.io. — [home page](http://xn--h1aaij3g.com/)

**V-RGBX** (Fang, Wu, Deschaintre, Ceylan, Georgiev, C.-H. P. Huang, Hu, X. Chen, **Tuanfeng Y. Wang**; arXiv 2512.11799, Dec 2025; CVPR 2026 per Georgiev's page)
- **Confirmed:** end-to-end, intrinsic-aware video editing.
  - Does video inverse rendering into albedo, normal, material and irradiance, and synthesises video back from them.
  - Keyframe edits in any intrinsic channel propagate through the video via "interleaved conditioning".
  - Applications: appearance editing and relighting.
  - Project page: aleafy.github.io/vrgbx; code listed as github.com/Aleafy/V-RGBX.

  — [arXiv 2512.11799](https://arxiv.org/abs/2512.11799); [home page](http://xn--h1aaij3g.com/)

**Teamwork** (Sam Sartor, Pieter Peers; arXiv 2510.05532, Oct 2025; SIGGRAPH Asia 2025, DOI 10.1145/3757377.3763870)
- **Confirmed:** coordinates several LoRA-adapted copies ("teammates") of a pretrained diffusion model, which adds input and output channels without changing the architecture.
  - Tasks: inpainting, single-image SVBRDF estimation, intrinsic decomposition, neural shading and intrinsic image synthesis.
  - No code link is given on the arXiv page.

  — [arXiv 2510.05532](https://arxiv.org/abs/2510.05532)

**Overpainting** (Sartor, Georgiev, Fischer, Deschaintre, Peers; arXiv 2609.10811, 2026)
- **Confirmed:** localised editing driven by a trimap: white = must edit, grey = may edit, black = must not edit.
  - Inputs: source image + trimap + text prompt.
  - Method: a Teamwork LoRA fine-tuned on FLUX.1 Kontext.
  - Code and model are "coming soon"; the test set is public.

  — [overpainting.github.io](https://overpainting.github.io); [home page](http://xn--h1aaij3g.com/)

**Colorful Diffuse Intrinsic Image Decomposition in the Wild** (Careaga & Aksoy, Simon Fraser University; ACM TOG 43(6), Art. 178, Dec 2024 / SIGGRAPH Asia 2024; arXiv 2409.13690)
- **Confirmed:** decomposes an image into diffuse albedo, *colourful* diffuse shading and a non-diffuse (specular) residual.
- **Confirmed:** applications include specularity removal, per-pixel white balance, HDR reconstruction and relighting.
- **Confirmed:** no Adobe link appeared in the results.

  — [arXiv 2409.13690](https://arxiv.org/abs/2409.13690)

### Inferences
- **Inferred:** the demo's decomposition is albedo + shading + specular/residual, plus depth and normals:
  - Painting on albedo keeps the cast shadows.
  - A Tone panel has a "Specular" slider, and each light has its own specularity.
  - Distance and Orientation masks need depth and normals.

  This matches an RGB→X-style estimator (RGB↔X / V-RGBX / Teamwork intrinsic decomposition), or a Careaga-style albedo/shading/residual split.
- **Inferred:** the demo is interactive in real time (live cursor, stamps, warped text). That suggests decomposition runs once per image and strokes are recomposited as albedo′ × shading + residual. Light painting probably shades from normals with per-light masks, possibly refined by an X→RGB / neural-shading pass. A full IntrinsicEdit-style inversion takes ~75 s plus ~5 s per edit, which is too slow for per-stroke updates.
- **Inferred:** the portrait tattoo works on a human face. RGB↔X and IntrinsicEdit both report weakness on humans, so Deep Brush likely uses newer or extra models (V-RGBX, Teamwork-style adapters on newer bases such as FLUX). Tuanfeng Wang's human-focused work may contribute.
- **Inferred:** Warp/Tilt brush shapes and the surface-aware cursor are geometry processing over monocular depth and normals: local tangent frames, plus geodesic or exponential-map parameterisation for Warp. This fits Gori and Carr's expertise. No paper on it was found.
- **Inferred:** the material-selection papers (MatSelection 2025, MAOAM 2026, SAMa 2026; Deschaintre and Fischer, same London group) may inform the Colour/"smart" masks. Unconfirmed.
- **Inferred:** UniLight (CVPR 2026) is a plausible base for the multi-light representation. Unconfirmed.

### Gaps
- No Adobe source ties any paper to Deep Brush.
- Runtime, resolution limits and the model backbone of the preview are unknown.
- Searches did not reach Giorgio Gori's, Nathan Carr's or Daichi Ito's 2025–26 publications.
- Searches turned up no "Intrinsic Image Diffusion", "LightLab" or "ZeroComp" paper with Adobe Deep Brush authors.
  - Intrinsic Image Diffusion is Kocsis/Sitzmann/Nießner (TUM).
  - LightLab is Google.
  - ZeroComp is Zhang, Hold-Geoffroy, Lalonde et al. (Université Laval with Adobe co-authors). Its details were not verified in this session.

## Q3. Related Adobe MAX sneaks (2023–2026) in relighting, materials, surface-aware editing and 3D, and their status

### Takeaway
Two relighting/compositing sneaks verifiably shipped in Photoshop:
- Perfect Blend (MAX 2024) → **Harmonize**.
- Light Touch (MAX 2025) → **Relight**: Photoshop beta in Sept 2026, moving to the main app on 2026-11-10. Adobe Research says "from a MAX Sneak to Photoshop in one year", without naming Light Touch.

The material and 3D sneaks from 2025 (Surface Swap, New Depths, Turn Style, Scene It, Trace Erase) have no confirmed release in my sources.

### Cited Findings
- **MAX 2024 Sneaks (9, co-hosted by Awkwafina):**
  - Perfect Blend: insert people or objects with matched colour, lighting and shadows.
  - Clean Machine: removes flashes and briefly blocking objects.
  - In Motion: text-to-animation from an After Effects project.
  - Know How: Content Credentials via fingerprinting and watermarking.
  - Turntable: rotate 2D vector art in 3D.
  - Super Sonic: video sound effects from prompts or clicks.
  - Scenic: 3D layout copilot guiding 2D generation.
  - Remix A Lot: sketches to adaptable designs.
  - Hi-Fi: screen capture to guided image generation.

  — [Adobe Blog 2024-10-16](https://blog.adobe.com/en/publish/2024/10/16/new-adobe-max-sneaks-transform-photo-video-audio-3d-creation)
- **Confirmed:** Perfect Blend is "now available in Photoshop" as **Harmonize**. After the 2024 sneak, Research built an API with Adobe's services team and integrated it with the Photoshop team. — [Adobe Research: research behind Harmonize](https://research.adobe.com/news/the-research-behind-harmonize/)
- **MAX 2025 Sneaks (10, host Jessica Williams):**
  - **Surface Swap:** swaps materials or textures while keeping lighting and perspective.
  - **Light Touch:** reshapes light sources after capture, e.g. day to night.
  - **Turn Style:** rotates 2D objects as if they were 3D.
  - **Trace Erase:** removes objects with their shadows and reflections.
  - **New Depths:** edits "radiance fields" / 3D photos.
  - **Scene It:** 3D scene structure and style control.
  - **Frame Forward:** video edit propagated from one frame.
  - **Motion Map:** animates vectors.
  - **Sound Stager:** soundscapes from video.
  - **Clean Take:** dialogue fixes.

  — [Adobe Blog 2025-10-30](https://blog.adobe.com/en/publish/2025/10/30/adobe-max-2025-sneaks-where-ai-creativity-play-collide); [Digital Camera World](https://www.digitalcameraworld.com/tech/software/i-just-got-a-glimpse-at-the-future-of-photoshop-adobe-teases-tools-for-relighting-photos-creating-composites-and-swapping-surfaces); [dpreview 2025](https://www.dpreview.com/news/1828770470/adobe-max-sneaks-2025-show/)
- **Confirmed:** the Light Touch demo included a 3D workspace for dragging the light position and changing its colour. CNET's video names the presenter as Adobe research scientist "Zhixin Shin". — [CNET TikTok](https://www.tiktok.com/@cnetdotcom/video/7566704086024801550)
- **Confirmed:** Relight timeline:
  - A Photoshop (beta) Relight launch was posted 2026-09-28, describing real-time lighting changes. — [Kris Kashtanova on X](https://x.com/icreatelife/status/2104579494082208252)
  - On 2026-11-10, Relight was reported as "moving from Photoshop's public beta into the main application". It adds up to 3 virtual lights (position, colour, size), lives on a dedicated layer, and costs 30 generative credits (previewing is free). dpreview says it "echoes Project Light Touch". — [dpreview 2026-11-10](https://www.dpreview.com/news/adobe-brings-new-lighting-and-editing-tools-to-photoshop-and-lightroom/)
- **Confirmed:** the same 2026-11-10 report covers other shipping features:
  - **Generative Restyle** (leaving beta): prompt-based look and time-of-day changes, 80 credits.
  - **Remove**: now also removes shadows, reflections, ripples, dust and fog, 10 credits.
  - **Lightroom Glow.**

  — [dpreview 2026-11-10](https://www.dpreview.com/news/adobe-brings-new-lighting-and-editing-tools-to-photoshop-and-lightroom/)
- **Confirmed:** Adobe Research's MAX 2026 post says Relight went "From a MAX Sneak to Photoshop in just one year" and "Relight is available now in Photoshop". — [Adobe Research news, MAX 2026](https://research.adobe.com/news/adobe-max-2026-adobe-research-puts-more-control-in-creators-hands-with-new-ai-tools/)
- **Confirmed (single niche source):** Project New Depths (MAX 2025) is a radiance-field editor built on **Gaussian splatting**. Coverage describes it as moving objects through real 3D space inside a photo; no release status is given. — [radiancefields.com](https://radiancefields.com/adobe-s-project-new-depths-brings-radiance-field-editing-to-the-creative-mainstream)
- **Commentary:** one commentator thought Trace Erase looked the most likely to ship. The 2026-11-10 expansion of Remove to shadows and reflections overlaps with it, but no source links the two. — [Digital Camera World](https://www.digitalcameraworld.com/tech/software/i-just-got-a-glimpse-at-the-future-of-photoshop-adobe-teases-tools-for-relighting-photos-creating-composites-and-swapping-surfaces); [dpreview 2026](https://www.dpreview.com/news/adobe-brings-new-lighting-and-editing-tools-to-photoshop-and-lightroom/)
- **Confirmed (per press reports):** Adobe says about half of past Sneaks later appear in products. — [DIYPhotography](https://www.diyphotography.net/adobe-max-2026-sneaks-preview/) (via search summary)

### Inferences
- **Inferred:** Relight (Light Touch) is the shipped sibling of Deep Brush's "paint light" mode, but differs from it:
  - Relight is a generative, credit-metered layer with ≤3 lights.
  - Deep Brush paints a grey-level mask for each light and keeps the albedo editable.
- **Inferred:** Surface Swap (2025) is Deep Brush's closest material-editing ancestor: material replacement that keeps lighting.
- **Inferred:** "CNET: Zhixin Shin" is probably Adobe Research scientist Zhixin Shu. This is unverified.
- **Inferred:** Trace Erase likely fed into the expanded Remove tool. Unconfirmed.

### Gaps
- MAX 2023 Sneaks were not verified in this session: the names Stardust, Res Up, Primrose, Glyph Ease, Neo and others, and their statuses.
- Project Neo's current status (a 3D design web app, beta in 2024) was not verified.
- No status found for Surface Swap, Turn Style, Scene It, Turntable or Scenic.
- Adobe Research's MAX 2026 news index reportedly mentions a "first sneak peek of Project Turntable". That conflicts with Turntable being a 2024 sneak and was not resolved.

## Q4. Is Deep Brush (or any part) shipping, and has Adobe released any 3D or Gaussian-splat painting or relighting tool?

### Takeaway
As of 2026-11-19, Deep Brush is **not** in Photoshop or Firefly. It exists only as a public research preview in the Adobe Labs Playground. Adjacent features have shipped in Photoshop: Relight, Harmonize, Restyle and the expanded Remove. Adobe ships Gaussian splats in Photoshop's **Rotate Object** (SPZ-based, per one niche source). I found no Adobe splat **painting** or splat **relighting** product. Substance 3D Viewer, which offered splats, was discontinued on 2025-10-16. Substance 3D Painter works on meshes.

### Cited Findings
- **Confirmed:** Deep Brush is a research preview in the Adobe Labs Playground, and Adobe has not committed to shipping it. — [Adobe Blog](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks); [MakeUseOf](https://www.makeuseof.com/saw-adobes-wildest-experiments-at-max-and-you-can-try-two-of-them-right-now/)
- **Confirmed:** the Labs page contrasts Deep Brush with Substance 3D Painter, which needs a 3D model, whereas Deep Brush infers geometry from a 2D photo. — [Adobe Labs](https://labs.adobe.com/sneaks/deep-brush)
- **Confirmed (single niche source):** Photoshop 27.6 shipped **Rotate Object** on 2026-04-28.
  - It uses 3D Gaussian splats in Niantic's SPZ format, with an Adobe vendor extension 0xADBE0002 ("Safe Orbit Camera").
  - The result is blended back into the image with a Harmonize step.
  - Niantic reports 800k SPZ files created in Photoshop over two months.
- **Confirmed (same source):** Substance 3D Viewer did Text-to-3D with splat or mesh output and had a Photoshop plugin. It was discontinued on 2025-10-16.

  — [radiancefields.com/platforms/adobe](https://radiancefields.com/platforms/adobe)
- **Confirmed:** Adobe Research has splat papers with Georgiev:
  - Stochastic ray tracing of transparent 3D Gaussians (EGSR 2025).
  - Stochastic ray tracing for 3DGS reconstruction (CVPR 2026; code github.com/XuPaya/Stoch3DGS).
  - Can3Tok (ICCV 2025).
  - SAMa: material-aware 3D selection (3DV 2026).

  — [Georgiev home page](http://xn--h1aaij3g.com/)
- **Confirmed:** MAX 2026's Project Sight Span turns a single image into a navigable 3D-like world. — [Adobe Blog](https://blog.adobe.com/en/publish/2026/11/11/adobe-max-sneaks)

### Inferences
- **Inferred:** Adobe already has the pieces for "Deep Brush on splats" in research: splat reconstruction and rendering, material-aware 3D selection (SAMa) and intrinsic decomposition. No source shows them combined, and Deep Brush itself is 2D, working per image.
- **Inferred:** for a splat-painting project, Deep Brush's useful ideas are:
  - Edit albedo, keep shading.
  - Masks from depth and normals.
  - Brush footprints that follow the surface.
  - Light painted per light with masks.

  Normals and depth come for free from a splat or mesh, so the hard single-image inference step is replaced by known geometry.

### Gaps
- The Rotate Object / SPZ details come from one niche outlet (radiancefields.com); I did not find Adobe release notes to confirm them.
- I could not confirm whether Substance 3D Painter or another Substance app gained splat support in 2026.
- Whether Firefly offers any intrinsic-layer or "Adjust lighting" feature as of Nov 2026 was not verified.
