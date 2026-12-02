import * as THREE from 'three/webgpu';
import { pass, mrt, output, emissive, uniform, screenUV, smoothstep, vec4, dot, convertToTexture } from 'three/tsl';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { hashBlur } from 'three/addons/tsl/display/hashBlur.js';

/*
 * Finishing effects on three.js's render pipeline: background blur on close-ups
 * (depth of field), glow around bright lights (bloom), the toy-world look
 * (tilt-shift: blur toward the top and bottom of the frame), a colour grade and a
 * vignette. Effects whose amount is near zero are left out of the pipeline.
 */

export function createPost(renderer, scene, camera) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // Glow comes from the light surfaces give off (flames, bulbs, the moon, the sun),
  // rendered alongside the picture, so brightly lit things don't glow.
  scenePass.setMRT(mrt({ output, emissive }));
  const color = scenePass.getTextureNode('output'), light = scenePass.getTextureNode('emissive');
  const u = {
    focus: uniform(5), focalLength: uniform(10), bokeh: uniform(1),
    miniature: uniform(0), tint: uniform(new THREE.Color(1, 1, 1)), darkness: uniform(0),
  };
  let glow = null, built = '';


  function build(on) {
    let node = color;
    glow = null;
    if (on.blur) node = dof(node, scenePass.getViewZNode(), u.focus, u.focalLength, u.bokeh);
    if (on.glow) { glow = bloom(light, 0, .6, 0); node = node.add(glow); }
    // Tilt-shift: no blur across the middle band, more toward the top and bottom edges.
    if (on.miniature) node = hashBlur(convertToTexture(node), u.miniature.mul(.025).mul(smoothstep(.1, .5, screenUV.y.sub(.5).abs())), { repeats: 30 });
    node = vec4(node.rgb.mul(u.tint), 1);
    if (on.vignette) {
      // Darken toward the corners (the colour is still linear here: tone mapping comes after).
      const offset = screenUV.sub(.5);
      node = vec4(node.rgb.mul(dot(offset, offset).mul(u.darkness).oneMinus().max(0)), 1);
    }
    pipeline.outputNode = node;
    pipeline.needsUpdate = true;
  }

  return {
    setSize() {},  // the pipeline follows the renderer's size
    // blur 0–1 at `focusDistance` metres; bloom strength; miniature 0–1; grade colour; vignette 0–1.
    render({ blur, focusDistance, bloom: strength, miniature, tint, darkEdges }) {
      const on = { blur: blur > .01, glow: strength > .01, miniature: miniature > .01, vignette: darkEdges > .01 };
      const key = JSON.stringify(on);
      if (key !== built) { built = key; build(on); }
      u.focus.value = focusDistance;
      // Fully out of focus this many metres from the focus distance: nearer as the blur grows.
      u.focalLength.value = Math.max(.5, focusDistance * (1.2 - blur));
      u.bokeh.value = 1 + 2 * blur;
      if (glow) glow.strength.value = strength;
      u.miniature.value = miniature;
      u.tint.value.copy(tint);
      u.darkness.value = darkEdges * 1.4;
      pipeline.render();
    },
  };
}
