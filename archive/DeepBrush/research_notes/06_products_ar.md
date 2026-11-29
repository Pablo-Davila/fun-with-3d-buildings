# Products, SDKs and platforms for lighting-aware, surface-following painting (landscape as of 2026-11-19)

Scope: shipping products and SDKs that do some part of "paint on a real surface and keep its lighting and curvature". This is context for a "3D Deep Brush" on Gaussian splats in a web three.js viewer. Web research only, about 27 searches. Several facts come from search-result summaries rather than full-page fetches. Those are marked **Confirmed** only where a primary or official source was among the results; everything else is **Inferred** or flagged.

Overall picture: no shipping product found does the full Deep Brush loop (intrinsic decomposition, then painting on albedo, then re-shading, then surface-following warp) on a 3D reconstruction. The pieces exist separately:
- Paint visualisers: wall segmentation plus approximately luminance-preserving recolour, in 2D or live AR.
- AR SDKs: a mesh plus a coarse lighting estimate.
- Mockup and try-on tools: displacement maps or diffusion for folds.
- Gen-AI editors: prompt-based, mostly maskless local edits and relighting.
- Splat editors: selection plus colour grading or SDF tint, with baked lighting and no relighting.

---

## 1. Paint visualisers (Sherwin-Williams, Dulux, etc. and providers like Perfect Corp / ModiFace)

### Takeaway
Consumer paint visualisers segment walls (live AR or photo upload) and overlay colour on the mask. Reviewers say the AR modes look flat and ignore texture and lighting. None of the sources found states that they use intrinsic decomposition, and none paints on 3D scans. Their shading preservation appears to be luminance or blend-mode based (Inferred).

### Cited Findings
- **Sherwin-Williams ColorSnap Visualizer, "Instant Paint" AR (Confirmed, official page).**
  - What it does: the mobile app previews about 1,500 colours on walls "in real time" with an AR feature called Instant Paint. — [Sherwin-Williams](https://www.sherwin-williams.com/home-builders/colorsnap-mobile)
  - How it works: the camera "instantly recognize[s] walls in a three-dimensional space", and the user taps a wall to try a colour. — [Builder Online](https://www.builderonline.com/design/technology/sherwin-williams-adds-instant-paint-feature-to-colorsnap-visualizer-app_o/)
  - Platform: AR-capable Android phones and iPhone 6+ on iOS 11+. ARKit/ARCore-based (Inferred from the iOS 11 requirement). — [Google Play](https://play.google.com/store/apps/details?id=com.colorsnap&hl=en&gl=US)
- **ColorSnap limitations (Inferred; third-party reviews of mixed quality).**
  - One review says the AR mode overlays a flat colour on a segmented mask rather than rendering realistic shading, and loses fidelity on stucco and brick. — [facadecolorizer.com review 2026](https://facadecolorizer.com/us/blog/sherwin-williams-paint-visualizer-review-2026)
  - A Play Store review reports weak wall recognition and colour drift. — [Google Play](https://play.google.com/store/apps/details?id=com.colorsnap&hl=en&gl=US)
  - CompositePaint names lighting as the main constraint on live AR. — [CompositePaint](https://compositepaint.com/tools/paint-color-visualizer-apps/)
  - Conflict: facadecolorizer says Sherwin-Williams' separate "Color Expert" app (late 2024) took over live AR. The official SW page still places Instant Paint inside ColorSnap. — [facadecolorizer comparison](https://facadecolorizer.com/us/blog/paint-color-visualizer-apps-comparison-2026) vs [Sherwin-Williams](https://www.sherwin-williams.com/home-builders/colorsnap-mobile)
- **Dulux Visualizer (AkzoNobel) (Confirmed as an AR app; shading method not disclosed).**
  - Tap-to-colour AR on phones and tablets. Reviewers say it separates walls from furniture and fixtures and tracks edges as the camera moves. — [App Store (ZA)](https://apps.apple.com/za/app/dulux-visualizer-za/id973145545); [Betanews 2014](https://betanews.com/2014/07/02/view-your-rooms-in-any-color-with-dulux-visualizer)
  - Built with the agency Webcredible. — [creativebrief](https://www.creativebrief.com/bite/hot-pick/webcredible)
  - No source found describes how it simulates light or shadow. Dulux's own guide recommends physical samples because lighting changes colour. — [Dulux HK](https://www.dulux.com.hk/en/colour-inspiration/5022)
- **Perfect Corp (YouCam API/SDK) (Confirmed product; method is marketing language).**
  - Hair-colour try-on API: preset or HEX colours, ombre patterns, colour/shine intensity, blend strength and coverage ratio. — [Perfect Corp hair colour API](https://yce.perfectcorp.com/features/api-hair-color-changer)
  - Marketing claims "natural shading" and "base-tone adaptive" rendering rather than a uniform paint layer. This is the closest analogue to shading-preserving recolour, but no technical documentation was found. — [Perfect Corp showcase](https://perfectcorp.com/business/showcase/hair-color)
  - A mobile SDK exists. — [Perfect Corp SDK](https://www.perfectcorp.com/business/services/sdk)
  - June 2026: a Hair & Beard API suite was launched. — [BusinessWire 2026-06-16](https://www.businesswire.com/news/home/20260616828286/en/)
  - No Perfect Corp wall-paint product was found.
- **ModiFace (L'Oréal-owned)** is described as focused on AR beauty effects. No public SDK documentation on its recolour method was found. — [Perfect Corp blog (competitor framing)](https://www.perfectcorp.com/business/blog/commerce/how-beauty-tech-is-revolutionizing-the-customer-experience)

### Inferences
- The industry-standard live-AR wall recolour is a segmentation mask plus a blend that keeps the camera image's luminance (e.g. a colour/hue blend, or multiplying a target albedo by a normalised luminance). This explains why reviewers see "flat" colour on textured walls and drift under changing exposure. This is a technique inference, not vendor-disclosed.
- Hair-colour try-on (Perfect Corp, ModiFace) is the most mature "recolour while keeping shading" product category. It works per frame in 2D, with no 3D.
- For splats: the paint-visualiser trick translates directly to per-Gaussian colour. Keep each Gaussian's luminance (or SH band-0 brightness) and swap its chroma. Deep Brush's albedo × shading approach is a step up from this.

### Gaps
- Behr, Benjamin Moore Color Portfolio, Valspar, Home Depot/Lowe's, Asian Paints, Chameleon Power, Wizart, Remodel AI and "Paint my room AI" were not researched; the search budget ran out. Wizart and Remodel AI are likely diffusion- or segmentation-based room redesign tools (Inferred, unverified).
- No vendor discloses whether it uses intrinsic decomposition. No paint visualiser was found that works on a 3D scan or mesh rather than live video or photos.

---

## 2. AR platforms (ARKit, ARCore, Meta Quest, Snap, 8th Wall, visionOS)

### Takeaway
Every major AR SDK gives a live mesh or depth with ray-cast normals. Only ARCore (Environmental HDR) and ARKit/visionOS (environment probes and texturing) give a lighting estimate richer than ambient intensity. That estimate is a global or per-probe estimate, not per-pixel shading, so shading-aware decals still need the camera image itself (luminance transfer) to look right. 8th Wall, the main WebAR platform, has shut down its hosted service and was open-sourced in 2026.

### Cited Findings
- **ARCore lighting estimation (Confirmed, Google docs).**
  - Three modes: Environmental HDR, Ambient Intensity and Disabled, chosen once per session.
  - Environmental HDR returns a main directional light (usable for shadows), ambient spherical harmonics, and a linear-space HDR cubemap for reflections. It is synthesised by ML from camera images in real time. — [ARCore Get the lighting right](https://developers.google.com/ar/develop/lighting-estimation?authuser=6); [ARCore C developer guide](https://developers.google.com/ar/develop/c/lighting-estimation/developer-guide?authuser=6)
- **ARKit / visionOS (Confirmed, Apple docs).**
  - visionOS `SceneReconstructionProvider` supplies a live mesh of the surroundings. — [ARKit in visionOS](https://developer.apple.com/documentation/arkit/arkit-in-visionos.md)
  - `ARMeshClassification` labels mesh faces as wall, floor, ceiling, door, window, seat, table or none. It is enabled with `.meshWithClassification`. — [ARMeshClassification](https://developer.apple.com/documentation/arkit/armeshclassification.md); [Visualizing a reconstructed scene](https://developer.apple.com/documentation/arkit/visualizing-and-interacting-with-a-reconstructed-scene.md)
  - visionOS also exposes `EnvironmentProbeAnchor`. — [ARKit in visionOS](https://developer.apple.com/documentation/arkit/arkit-in-visionos.md)
  - Gap: environment texturing and light-estimation details were not fetched this session.
- **Meta Quest Passthrough Camera API (Confirmed).**
  - Experimental in Meta XR Core SDK v74 (March 2025). Shippable in Horizon Store apps from v76 (April 2025), after review.
  - Gives Quest 3/3S forward RGB camera frames. HzOS v83 added 1280×1280 alongside 1280×960. Docs updated 2026-04-21.
  - Sources: [UploadVR (store)](https://www.uploadvr.com/quest-passthrough-camera-api-now-shippable-on-store/); [UploadVR (experimental)](https://www.uploadvr.com/quest-passthrough-camera-api-experimental-out-now/); [Meta PCA overview](https://developers.meta.com/horizon/documentation/unity/unity-pca-overview/)
  - On-device ML/CV is possible via Unity Inference Engine (Sentis) on camera frames. — [Meta docs](https://developers.meta.com/vr/documentation/unity/unity-pca-sentis/)
- **Meta Depth API, Scene API and MRUK (Confirmed).**
  - The Depth API overview was updated 2026-10-07. It requires Quest 3, Quest 3S or "Meta VR Glasses". Both the Depth and Scene APIs support raycasting. — [Depth API overview](https://developers.meta.com/vr/documentation/unity/unity-depthapi-overview/)
  - From MRUK v81, instant placement no longer requires the Depth API. — [MRUK environment raycast](https://developers.meta.com/horizon/documentation/unity/unity-mr-utility-kit-environment-raycast/)
  - A destructible global-mesh sample was updated 2026-08-11. — [Destructible Mesh sample](https://developers.meta.com/vr/documentation/unity/unity-sample-mruk-destructible-mesh/)
  - Horizon Browser 40.4 moved WebXR hit testing onto the Depth API rather than the Scene Mesh. — [UploadVR](https://www.uploadvr.com/quest-browser-depth-api-webxr-hit-testing-instant-placement/)
  - No Meta lighting-estimation API was found.
- **Snap Lens Studio World Mesh (Confirmed, Snap docs).**
  - World Mesh is available on LiDAR devices, recent ARKit/ARCore phones and Spectacles. It refines over time on non-LiDAR devices.
  - Raycasts return hit points and normals. On LiDAR devices, hits return a surface class (wall, floor, table, window).
  - The `WorldQueryModule` gives cheaper raycasts on Spectacles.
  - Source: [Snap World Mesh & Depth Texture](https://developers.snap.com/lens-studio/features/ar-tracking/world/world-mesh-and-depth-texture)
  - No official surface-painting template was found. A community Spectacles "AR Gallery" lens places art on detected walls. — [paperworkstud.io](https://paperworkstud.io/2025/06/20/snap-gallery.html)
- **8th Wall (Niantic → Niantic Spatial) (Confirmed by multiple trade sources; details conflict).**
  - Wind-down announced November 2025. Hosted editing and exports ended 2026-02-28, and hosting is decommissioned after 2027-02-28.
  - Open-sourced in March 2026: the engine framework is MIT-licensed, and per Road to VR the SLAM is not included. One source claims the engine binary includes closed SLAM.
  - Agog announced maintenance support in August 2026.
  - Sources: [Road to VR](https://roadtovr.com/niantic-webar-platform-8th-wall-open-source/); [Remix Reality](https://www.remixreality.com/8th-wall-to-shut-down-after-seven-years-of-advancing-webar/); [grant-bartlett.com](https://grant-bartlett.com/blog/8th-wall-is-now-open-source-what-this-means-for-web-ar)
  - Niantic Spatial was spun off on 2025-05-29 with $250M. — [Wikipedia](https://en.wikipedia.org/wiki/Niantic_Spatial)

### Inferences
- **The best "mesh + lighting" pair for shading-aware decals** is ARCore (Depth plus Environmental HDR: directional light, SH and cubemap) or ARKit/visionOS (reconstruction mesh plus environment probes).
  - Both estimate illumination arriving at the camera or probe, not the shading baked into each surface point.
  - For paint that keeps real shadows (as in the Deep Brush "MAX" letters under a pole shadow), the camera pixel itself must modulate the paint, i.e. a ratio or luminance transfer.
- **Quest** gives mesh/depth plus raw camera frames (since 2025) but no lighting estimate. Apps must do their own intrinsic or luminance estimation on PCA frames.
- **For a web three.js splat viewer**, these AR SDKs are mostly not reusable directly. The relevant analogue is the splat's own baked radiance as "shading" (Inferred).
- WebXR on Quest Browser does expose depth-based hit testing. A future WebXR AR mode could use it (Inferred).

### Gaps
- Not researched: ARCore Scene Semantics (sky, building, etc.) and Geospatial/Streetscape details, Apple RoomPlan and Object Capture 2025–26 updates, visionOS 26 features, and Snap 2025–26 Spectacles OS ML segmentation updates.
- WebXR's lighting-estimation module support on Quest was not checked.

---

## 3. Virtual try-on, mockup generators, tattoo try-on

### Takeaway
Prints follow folds in three ways:
- **Displacement maps plus Multiply blending (classic Photoshop/PSD mockups).** The design is warped by a blurred greyscale copy of the photo, and the photo's shading is multiplied back on. This is the 2D ancestor of Deep Brush "Warp".
- **Diffusion-based try-on (FASHN, IDM-VTON etc.).** The model regenerates the garment and tries to keep logos.
- **Marker or body tracking (tattoo AR).** This is a simple planar overlay.

### Cited Findings
- **Photoshop displacement-map mockups (Confirmed, Adobe and tutorials).**
  - Desaturate and blur a copy of the base photo, save it as a PSD map, convert the art to a smart object, run Filter > Distort > Displace, and set blend mode to Multiply. — [CreativePro](https://creativepro.com/add-realistic-artwork-wrinkled-surface-photoshops-displacement-map/); [Adobe displacement map](https://www.adobe.com/products/photoshop/displacement-map.html); [PSD-Dude](https://psd-dude.com/tutorials/create-realistic-fabric-folds-in-photoshop-with-displacement-map.aspx)
  - Limitation: displacement maps often distort patterns inaccurately on complex folds. — [DIYPhotography](https://www.diyphotography.net/heres-how-to-add-pattern-to-any-fabric-in-photoshop/)
  - A real-time web version with Fabric.js displacement maps exists (dev.to article). — [scour.ing / dev.to](https://scour.ing/@tomasz/p/https://dev.to/javedblch/realistic-fabric-wrinkles-in-real-time-building-displacement-maps-with-fabricjs-nch)
- **FASHN.ai (Confirmed, vendor).**
  - Diffusion try-on API. The vendor claims it preserves colours, textures, prints, logos and text, while admitting that small lettering, occlusion and intricate patterns can vary. — [FASHN](https://fashn.ai/)
  - The "Try-On Max" endpoint (4 credits per image) improves logo and fabric preservation. — [FASHN changelog](https://fashn.ai/changelog/api-try-on-max-endpoint-now-available)
  - v1.6 is the current model. — [sandbase](https://www.sandbase.ai/model/fashn/tryon/v1.6)
  - v1.5 on fal.ai costs $0.075 per generation. — [fal.ai](https://fal.ai/models/fal-ai/fashn/tryon/v1.5)
  - Offline (seconds per image), 2D only.
- **InkHunter tattoo AR (Confirmed, older).**
  - The user draws a three-line "smile" marker on the skin, and the camera tracks it to place and scale the tattoo. Size, rotation and opacity are adjustable. ARKit-era app (2017 per iMore; a listing says 2015, so the sources conflict).
  - Reviewers report scaling and position struggles and poor masking on hairy skin.
  - Sources: [iMore](https://www.imore.com/apps/test-out-a-new-tattoo-without-the-needles-with-ar-iphone-app-inkhunter); [Reality News](https://mobile-ar.reality.news/how-to/use-app-test-out-tattoos-before-theyre-permanent-0171291)
  - No evidence was found that it wraps to curvature or keeps skin shading beyond opacity blending.

### Inferences
- The displacement-plus-Multiply mockup is exactly the "albedo × original shading + warp along a height proxy" idea, done by hand. Deep Brush automates it with real normals/depth and intrinsic shading.
- On a splat, the equivalent is to compute per-Gaussian shading (luminance) and multiply it into the painted albedo. The warp comes from projecting the brush onto the splat surface (depth/normals). No displacement map is needed because the geometry is real 3D.
- Diffusion try-on is too slow and not 3D-consistent for live painting. It could only serve as an offline "reference render" generator.

### Gaps
- Not researched: Google Shopping try-on and Doji; Zalando; Kling, IDM-VTON, CatVTON and OOTDiffusion model cards; Placeit, Smartmockups/Canva, Adobe Express Mockup, Kittl, Printful/Printify and Artboard Studio internals; Tattoodo AR.
- No primary source on Printful's or Printify's mockup pipeline was found. The search returned only generic Photoshop tutorials.

---

## 4. Gen-AI image editors: local, shading-preserving edits and relighting

### Takeaway
2025–26 editors are mostly instruction- or reference-based, not brush-mask based. Of those checked:
- FLUX.1 Fill and Photoshop Generative Fill (selection-based) take a true mask.
- Nano Banana Pro, GPT Image 1.5 and Seedream 4 are described by third parties as maskless or unreliable with masks.
- Lighting-specific tools (Photoshop Harmonize, Magnific/Clipdrop/Krea Relight, Beeble SwitchLight) handle compositing and relighting.
- Only Beeble outputs explicit PBR intrinsics (base colour, normal, roughness, etc.), and it does so for video. That is the closest shipping analogue to a Deep Brush decomposition.

Multi-view-consistent editing is a research topic: arXiv papers use FLUX-Kontext inside 3D editing loops. Qwen-Image-Edit-2511 adds multi-angle view generation.

### Cited Findings
- **Photoshop Harmonize (Confirmed).**
  - Previewed as "Project Perfect Blend" at MAX 2024. Shipped as a full feature in Photoshop 27.0 (Oct 2025).
  - Matches a composited layer's lighting, colour, contrast and shadows to the scene and offers 3 variations. Costs 5 generative credits per use.
  - Sources: [Digital Production 2025-10-29](https://digitalproduction.com/2025/10/29/photoshop-27-0-now-with-harmonise-upscale-firefly-video/); [Adobe What's new](https://helpx.adobe.com/photoshop/desktop/whats-new/whats-new-in-adobe-photoshop-on-desktop.html); [Creative Bloq](https://www.creativebloq.com/art/digital-art-software/photoshop-finally-has-an-ai-tool-thats-actually-useful)
  - Generative Fill (selection = mask) offers Firefly Fill & Expand, Firefly Image 5, Firefly Image 1 and partner models. — [Adobe What's new](https://helpx.adobe.com/photoshop/desktop/whats-new/whats-new-in-adobe-photoshop-on-desktop.html)
  - Whether Harmonize synthesises pixels or only adjusts existing ones is disputed between sources.
- **Nano Banana Pro / Gemini 3 Pro Image (Confirmed launch; mask support unclear).**
  - Google says it supports improved localised editing (select and refine part of an image) and adjusting lighting by prompt, with control over lighting, camera, focus and colour grading. — [Google blog](https://blog.google/innovation-and-ai/products/nano-banana-pro/); [Google developers blog](https://blog.google/technology/developers/gemini-3-pro-image-developers/)
  - fal.ai's endpoint is "semantic editing without masks" and claims edits respect depth, perspective and lighting. — [fal.ai](https://fal.ai/models/fal-ai/nano-banana-pro/edit)
  - A developer forum post reports weaker foreground preservation via the API than the web app. The poster attributes this to auto-segmentation in the web app. — [Google AI forum](https://discuss.ai.google.dev/t/title-critical-inconsistency-gemini-3-pro-image-nano-banana-pro-editing-performance-disparity-web-ui-vs-api/112093)
  - A guide warns that vague shadow prompts can change the whole lighting setup. — [DEV](https://dev.to/akaranjkar08/nano-banana-pro-gemini-3-pro-image-developer-guide-api-2026-104c)
- **GPT Image 1.5 (OpenAI) (Confirmed release; mask support disputed).**
  - Released December 2025 in the API and ChatGPT, with better precise editing and logo/face preservation. — [OpenAI community](https://community.openai.com/t/gpt-image-1-5-rolling-out-in-the-api-and-chatgpt/1369443?page=2); [Wikipedia GPT Image](https://en.wikipedia.org/wiki/GPT_Image)
  - One developer says mask inpainting still redraws the whole image. Each::labs' 1.5 edit endpoint has no mask input. — [eachlabs](https://www.eachlabs.ai/blog/best-ai-models-with-mask-editing)
- **FLUX family (Black Forest Labs) (Confirmed).**
  - FLUX.2 (Pro/Flex/Dev/Klein, with Klein under Apache-2.0) was announced 2025-11-25. It takes up to 10 reference images and edits at 4 MP. — [Wikipedia Flux](https://en.wikipedia.org/wiki/Flux_(text-to-image_model)); [wavespeed](https://wavespeed.ai/blog/posts/flux-2-vs-seedream-comparison-2026/)
  - FLUX.1 Fill is the mask-inpainting model. — [eachlabs](https://www.eachlabs.ai/blog/best-ai-models-with-mask-editing)
- **Seedream 4.0 (ByteDance) (Confirmed).** Released 2025-09-09 with unified generation and editing. — [ByteDance Seed blog](https://seed.bytedance.com/en/blog/seedream-4-0-officially-released-beyond-drawing-into-imagination)
  - Editing is instruction-based with no painted mask, per a third-party guide. — [eachlabs](https://www.eachlabs.ai/blog/best-ai-models-with-mask-editing)
  - Seedream 4.5 and 5.0 exist per comparison blogs. — [wavespeed](https://wavespeed.ai/blog/posts/seedream-5-0-vs-nano-banana-pro-gpt-image-flux-klein-qwen-image-comparison-2026/)
- **Qwen-Image-Edit (Alibaba, open weights) (Inferred from secondary sources).**
  - 2511 was released in late Dec 2025. It improves multi-image consistency, generates multi-angle views from a single reference, and keeps faces better.
  - Community relighting and light-transfer LoRAs exist.
  - Sources: [Diffusion Doodles](https://diffusiondoodles.substack.com/p/model-rundown-z-image-turbo-qwen); [Qwen-Image tech report](https://arxiv.org/pdf/2508.02324)
- **Multi-view-consistent 2D→3D editing (research, not product).**
  - "Edit in 2D, Verify in 3D" (arXiv 2603.03143) uses FLUX-Kontext as the 2D editor in a multi-view scene-editing loop. The baseline optimisation grows from about 3.5 to about 40 minutes per scene. — [arXiv 2603.03143](https://arxiv.org/pdf/2603.03143)
  - arXiv 2607.17833 adds consistent feature transport for relighting to FLUX.1 Kontext and Qwen-Image-Edit. — [arXiv 2607.17833](https://arxiv.org/pdf/2607.17833)
- **Relighting tools (Confirmed vendor pages).**
  - Magnific Relight (Freepik, now renamed Magnific): beta around mid-2024. Prompt, reference image or light-map control, a 3D draggable light preview, and a video relight variant. — [Magnific Relight](https://magnific.com/ai/relight); [The Decoder](https://the-decoder.com/magnific-ais-relight-uses-prompts-to-transform-image-lighting-and-backgrounds/)
  - Clipdrop Relight: launched 2022-09-07. Stills only, with draggable lights in the browser. — [Clipdrop](https://clipdrop.co/relight); [Clipdrop blog](https://clipdrop.co/blog/image-relight-launch)
  - Krea: prompt-based lighting change node. — [Krea](https://www.krea.ai/nodes/app/umiros/change-lighting)
  - No Adobe Firefly "Relight" feature for existing photos was found.
- **Beeble SwitchLight 3.0 / Beeble Studio (Confirmed).**
  - Late 2025 (Nov–Dec): a video-to-PBR model that processes multiple frames jointly; 2.0 was per-frame plus deflicker. Trained on 10× more data.
  - Beeble Studio runs locally on an NVIDIA GPU (Windows/Linux). Handles 4K, up to 1 h per job, and outputs 16-bit EXR AOVs: normal, base colour, metallic, roughness, specular, alpha and depth.
  - SwitchLight 2.0 added full-scene PBR without alpha masks, with export to Blender, Unreal, AE and Nuke.
  - Sources: [CG Channel](https://www.cgchannel.com/2025/11/beeble-launches-switchlight-3-0/); [Digital Production](https://digitalproduction.com/2025/12/10/beeble-studio-4k-ai-relighting-on-your-desktop/); [Beeble Studio](https://beeble.ai/beeble-studio); [Creative Cow](https://creativecow.net/beeble-launches-switchlight-2-0-bringing-ai-powered-relighting-to-any-footage/)

### Inferences
- For a splat Deep Brush, Beeble-style per-frame intrinsics (base colour plus normals) on the training views could be lifted onto Gaussians. Each Gaussian would get an albedo and a shading value, so painting edits albedo and re-multiplies by shading. This is the most "reusable" commercial path, but it is offline and licence-gated. Open research intrinsic models are covered by other researchers (Inferred).
- Mask-free editors (Nano Banana Pro, GPT Image 1.5, Seedream) suit "make the wall red" style whole-view edits followed by 3D distillation. They do not suit live brush strokes: they take seconds per edit, lack consistency across views, and may change lighting globally.
- FLUX.1 Fill and Photoshop Generative Fill accept masks, so a projected 3D stroke mask could drive them per view. That still needs a multi-view consistency step (the papers cited above).

### Gaps
- Not checked: the Firefly Image 5 model card, Runway, Luma Ray/Modify, the Krea product page, and whether any 2026 Nano Banana successor accepts explicit masks via the official Gemini API.
- Qwen-Image-Edit-2509/2511 HF model cards were not fetched directly.

---

## 5. Splat apps with painting / colour editing

### Takeaway
Shipping splat editors offer selection plus colour grading, or SDF-region tint, on baked radiance. There is no intrinsic or albedo separation and no relighting. Spark (three.js) is directly reusable for a web viewer: `SplatEdit` SDF shapes with multiply, overwrite-RGB or add-RGBA blend modes, plus a programmable GPU shader graph ("Dyno"). SuperSplat 3.0 (WebGPU) adds surface-following brush selection plus per-selection colour grading. Relighting splats is described as still a research problem.

### Cited Findings
- **SuperSplat (PlayCanvas, open source) (Confirmed, official manual).**
  - Editor 3.0 was rebuilt on WebGPU, with GPU compute selection and streamed PLY/SOG/SPZ export. PlayCanvas announced it about Sep 2026, though the date was inferred from search metadata. — [PlayCanvas on X](https://x.com/playcanvas/status/2097307578690584721); [Spatial Insiders](https://spatialinsiders.com/stories/supersplat-3-webgpu-3d-editor)
  - The Colors panel edits splat data: tint, temperature, saturation, brightness, tonal range and transparency. It previews live and is baked on Apply, and applies to the current selection or the whole splat. — [SuperSplat Color and Appearance](https://developer.playcanvas.com/user-manual/supersplat/editor/color-and-appearance/)
  - The 3D sphere brush depth-picks each stroke sample to a world position so selection follows the surface. Source: search summary of the official manual. — [SuperSplat manual](https://developer.playcanvas.com/user-manual/supersplat/editor/color-and-appearance/)
- **Spark (sparkjs, World Labs; three.js) (Confirmed, docs).**
  - The npm latest is 2.4.0. — [npm](https://www.npmjs.com/package/@sparkjsdev/spark)
  - `SplatEdit` holds SDF shapes. `rgbaBlendMode` defaults to multiply, with overwrite-RGB and add-RGBA as alternatives. Shapes take a `color`. Multiple shapes blend via softmax using `sdfSmooth` and `softEdge`.
  - SplatMesh takes a list of SplatEdits or picks up child SplatEdits automatically.
  - Source: [Spark splat editing](https://sparkjs.dev/docs/splat-editing/); [SplatMesh](https://sparkjs.dev/docs/splat-mesh/)
  - "Dyno" is a GPU shader-graph layer for procedural per-splat modification. — [DeepWiki](https://deepwiki.com/sparkjsdev/spark); [GitHub](https://github.com/sparkjsdev/spark)
  - Spark 2.0 added LoD and streaming. — [World Labs blog](https://worldlabs.ai/blog/spark-2.0)
- **Capture apps (Polycam, Luma, Scaniverse, Postshot) (Inferred, low-quality sources).**
  - No primary source confirms any splat relighting or brush-recolour feature.
  - A 2026 VFX guide: "lighting is baked in … relighting … is still a research problem." — [Visual Skies](https://visualskies.com/3d-scanning-for-film-and-tv/what-is-gaussian-splatting/)
  - One blog says Postshot has "adjust lighting, contrast" tools, which are probably exposure-style. — [design4real](https://design4real.de/en/gaussian-splatting-for-beginners-the-best-tools-for-creating-and-editing/)
  - One opinion piece says Luma is shifting away from splats toward 2D generative AI. — [design4real](https://design4real.de/en/gaussian-splatting-for-beginners-the-best-tools-for-creating-and-editing/)

### Inferences
- **Spark's `SplatEdit` multiply mode is a crude "paint keeping shading" operator.** Multiplying baked radiance by a tint keeps shading ratios but cannot change dark colours to light ones. A Dyno program could instead do `new_rgb = target_albedo × (lum(orig) / lum(est_albedo))`, i.e. Deep-Brush-style albedo replacement with a per-Gaussian shading estimate. This is the most direct reusable path for a three.js viewer.
- **SuperSplat's surface-following brush picking is the right interaction model** (stroke samples depth-picked onto the splat surface). Its colour ops are global grades, not painted albedo.

### Gaps
- Not checked: Gracia, Varjo Teleport, Arthur, KIRI, Spline, Niantic Scaniverse 2026, Quest/Vision Pro splat viewers, and PlayCanvas engine splat-shader hooks.
- No product with splat decals or relighting was found.

---

## 6. VR/AR graffiti or painting on scans

### Takeaway
Graffiti and painting apps either work in virtual environments (Kingspray) or draw free-floating 3D strokes over passthrough (Open Brush MR). No shipping app was found that projects paint onto the reconstructed real surface while keeping the real scene's lighting.

### Cited Findings
- **Kingspray Graffiti (Infectious Ape) (Confirmed).**
  - Spray simulator on Quest, Rift and Steam with pressure-sensitive spray, drips and cap types, multiplayer for up to 4 players, and 10 photoreal virtual environments. — [Meta blog](https://www.meta.com/blog/aerosol-art-get-creative-with-kingspray-graffiti-out-now-on-oculus-quest-/); [Reality Atlas 2026](https://www.reality-atlas.com/blog/best-meta-quest-art-apps)
  - A passthrough "tag your living room walls" mode is claimed only by a low-reliability Oct 2025 article, which also notes colour-accuracy limits. Unverified. — [metaversemedia](https://metaversemedia.co/2025/10/03/kingspray-graffiti-meta-quest/)
- **Open Brush (Icosa Foundation, Apache-2.0) (Confirmed).**
  - Passthrough MR via OpenXR since v2.0 (Jan 2023). v2.4 made scenes stay world-anchored in passthrough. v2.10 (May 2025) added multiplayer and Logitech MX Ink stylus support.
  - Strokes are free 3D geometry and do not adhere to or shade with real surfaces.
  - Sources: [Open Brush v2.0 notes](https://docs.openbrush.app/release-history/v2.0-xr-update); [UploadVR](https://uploadvr.com/open-brush-passthrough-quest-beta/); [80.lv 2.4](https://80.lv/articles/vr-painting-app-open-brush-2-4-added-new-transform-panel); [CG Channel 2.10](https://www.cgchannel.com/2025/05/open-brush-2-10-adds-multiplayer-vr-painting/)

### Inferences
- With the Quest Passthrough Camera API (2025), an app could sample real-surface luminance under each stroke and modulate the paint to keep shadows. No shipping app doing this was found.
- The project's own graffiti tool (painting on a splat) would therefore sit in an unoccupied niche, as long as it adds shading transfer.

### Gaps
- Not researched: Snap "world graffiti" lenses, Niantic graffiti demos, Google Geospatial Creator street-art projects, and academic AR graffiti on reconstructed walls.
- The Kingspray passthrough claim was not confirmed from an official store page.
