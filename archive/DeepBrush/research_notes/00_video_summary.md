# Demo video: what Project Deep Brush shows (watched directly by the coordinator, 2026-11-19)

Source: https://www.youtube.com/watch?v=QBCukXJZGOY
- Title: "Project Deep Brush | Adobe MAX Sneaks 2026 | Adobe". Channel: Adobe (official). Uploaded 2026-11-12. Length 9:08. About 24.8K views on 2026-11-19.
- Description (paraphrased): it separates images into physically decomposed layers, giving control over painting, retouching and lighting design. Paint behaves like real paint, respecting shadows, geometry and lighting, including controlling where paint lands and making lighting-aware edits. Learn-more link: adobe.ly/4it6zJW.
- Presenter: the auto-captions spell the name "Ilan Gorg" or "Ilian Gorgf"; the host apologises for mispronouncing it. He calls himself a "scientist" and appears as a man in the video. **Inferred:** probably Iliyan Georgiev (Adobe Research, rendering); researchers must verify.
- Co-hosts: Terry Crews (MAX 2026 Sneaks co-host) and a second co-host named Kelsey. The event is in Miami Beach (MAX 2026).
- The app's title bar reads "Adobe Labs — Project Deep Brush (Preview)". It is a standalone web app running at `localhost:8080`, not Photoshop.

## Capabilities by timestamp (confirmed from screenshots + transcript)
- **1:09–1:40, problem setup in Photoshop 2026.** The ordinary brush paints flat red X's across both the concrete wall and the person. "A regular brush … all it sees is pixels."
- **1:44.** "It sees the geometry in the scene, the intrinsic color, the lighting." In other words, a per-image decomposition into geometry (depth/normals), albedo and lighting/shading.
- **1:46–1:52, surface-aware cursor.** The round brush cursor becomes a foreshortened ellipse that lies on the slanted concrete wall and changes shape as it moves across planes. This implies per-pixel normals and depth.
- **2:49–3:00, paint on intrinsic colour.** "I can paint on the surface color … and preserve the original lighting … keep the result realistic." Red letters "MAX" painted on the wall come out visibly darker where the cast shadow (of a pole) falls across them, and the concrete texture and shading show through. This is effectively edited albedo × original shading.
- **3:00–3:40, smart masking.** The "Masking" panel has **Color**, **Distance** (depth) and **Orientation** (normal) sliders. With Orientation = 52, yellow paint ("26") stays on the wall and goes *under/behind* the climber's arm; blue paint goes behind the shoe. Occluding foreground objects are not painted.
- **4:03–4:30, fabric (crumpled cream cloth) and brush shapes.** Under Advanced, **Shape: Flat / Tilt / Warp** ("Flat ignores the surface, Tilt leans with it, Warp wraps around it"), **Sizing: Fixed / Distance-scaled**, and a Show-outline option. In Warp mode the dab deforms to follow the folds, and the magenta paint keeps the fold shading.
- **4:45–4:55, text tool.** A font picker, and the same Flat/Tilt/Warp setting. Warped text "MAX" is shown with a bounding box that bends with the fabric. The text can be dragged, resized and rotated.
- **5:21–5:50, stamp tool.** It has an image stamp (palm tree, then a beach-icon set), opacity and spacing settings, colour = Original/Foreground, and **Randomization** (image, size, rotation and hue jitter, like a scatter brush), plus masking. A **Layers panel** (Normal blend mode, opacity, text layers, "Original" locked) and a "Channels" section are also shown.
- **6:20–7:40, portrait tattoo.** Tattoo-art stamps (a dragon, then a "MAMA" heart) are placed on the presenter's face and neck and follow the face and neck curvature and shading. A colour mask keeps paint off the eye. Masking uses Color 48 and Distance 67.
- **7:47–8:35, painting light (relighting).** "We can paint not only color, we can paint light too." A **Lights panel** holds multiple lights (each with colour, a direction set on a sphere widget, strength and specularity). The user **paints a grey-level mask for each light** ("Editing mask for Light 1. Paint grey levels from the mask value swatch"). A **Tone panel** has Brightness, Highlights, Shadows and Specular. A "Show mask as / Lit image" strip at the bottom switches between views (e.g. lit result vs. mask). The result adds a teal rim/back light and a moodier portrait.
- **8:52.** The tagline: "Paint beyond the pixels with Project Deep Brush."

## Implied technical ingredients (inferred, not stated)
- Single-image intrinsic decomposition into albedo + diffuse shading (+ probably a specular/residual layer, given the "Specular" tone slider and per-light specularity).
- Monocular depth and normals, used for the cursor, Tilt/Warp mapping, Distance/Orientation masks and occlusion-aware painting.
- Warp mode needs a surface parameterization (UV, geodesic or exponential map) built over a depth/normal-derived surface.
- Relighting from normals + albedo (and possibly a neural renderer) with per-light painted masks.
- Interactive speed: the decomposition probably runs once per image, and the strokes are then composited in real time.
