import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ColorCorrectionShader } from 'three/addons/shaders/ColorCorrectionShader.js';
import { HorizontalTiltShiftShader } from 'three/addons/shaders/HorizontalTiltShiftShader.js';
import { VerticalTiltShiftShader } from 'three/addons/shaders/VerticalTiltShiftShader.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';

/*
 * Finishing effects, all three.js passes: background blur on close-ups (Bokeh),
 * glow around bright lights (Unreal bloom), the toy-world look (tilt-shift), a
 * colour grade and a vignette. A pass whose amount is near zero is skipped.
 */
export function createPost(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  const bokeh = new BokehPass(scene, camera, { focus: 5, aperture: 0, maxblur: .01 });
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, .6, 1);
  const tiltH = new ShaderPass(HorizontalTiltShiftShader), tiltV = new ShaderPass(VerticalTiltShiftShader);
  const grade = new ShaderPass(ColorCorrectionShader);
  grade.uniforms.powRGB.value.set(1, 1, 1);
  const vignette = new ShaderPass(VignetteShader);
  for (const pass of [new RenderPass(scene, camera), bokeh, bloom, tiltH, tiltV, grade, vignette, new OutputPass()]) composer.addPass(pass);

  return {
    setSize: (width, height) => composer.setSize(width, height),
    // blur 0–1 at `focusDistance` metres; bloom strength; miniature 0–1; grade colour; vignette 0–1.
    render({ blur, focusDistance, bloom: glow, miniature, tint, darkEdges }) {
      bokeh.enabled = blur > .01;
      bokeh.uniforms.focus.value = focusDistance;
      bokeh.uniforms.aperture.value = .004 * blur;
      bokeh.uniforms.maxblur.value = .012 * blur;
      bloom.enabled = glow > .01;
      bloom.strength = glow;
      tiltH.enabled = tiltV.enabled = miniature > .01;
      tiltH.uniforms.r.value = tiltV.uniforms.r.value = .5;
      tiltH.uniforms.h.value = miniature * 2.5 / composer.renderTarget1.width;
      tiltV.uniforms.v.value = miniature * 2.5 / composer.renderTarget1.height;
      grade.uniforms.mulRGB.value.set(tint.r, tint.g, tint.b);
      vignette.enabled = darkEdges > .01;
      vignette.uniforms.offset.value = 1;
      vignette.uniforms.darkness.value = darkEdges * 1.4;
      composer.render();
    },
  };
}
