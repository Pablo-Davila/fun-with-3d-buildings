import * as THREE from 'three/webgpu';
import { pass, mrt, output, emissive, uniform, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { vignette } from 'three/addons/tsl/display/CRT.js';

/*
 * Finishing effects on three.js's render pipeline: the sky's fog (@pmndrs/sky: geometry fades
 * toward the sky behind it with distance; its amount is set on the sky), then, from three.js's
 * own add-ons, glow around bright lights (bloom), the toy-world look (depth of field: sharp at the subject, blurred
 * nearer and farther), a colour grade (the picture times the grade colour) and a vignette.
 * Effects whose amount is near zero are left out of the pipeline.
 */

export function createPost(renderer, scene, camera, sky) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // Glow comes from the light surfaces give off (flames, bulbs, the moon, the sun),
  // rendered alongside the picture, so brightly lit things don't glow.
  scenePass.setMRT(mrt({ output, emissive }));
  const color = scenePass.getTextureNode('output'), light = scenePass.getTextureNode('emissive');
  const u = {
    focus: uniform(10), blurReach: uniform(4), bokeh: uniform(0), tint: uniform(new THREE.Color(1, 1, 1)), darkness: uniform(0),
  };
  let glow = null, built = '';

  function build(on) {
    let node = sky.applyFog(color, { scenePass });
    glow = null;
    if (on.glow) { glow = bloom(light, 0, .6, 0); node = node.add(glow); }
    if (on.miniature) node = dof(node, scenePass.getViewZNode(), u.focus, u.blurReach, u.bokeh);
    node = vec4(node.rgb.mul(u.tint), 1);
    if (on.vignette) node = vec4(vignette(node.rgb, u.darkness), 1);
    pipeline.outputNode = node;
    pipeline.needsUpdate = true;
  }

  // three.js keeps a compile's progress on the renderer, so two at once (a model's and a
  // plant bake's, say) trip over each other: every compile takes its turn, and the next
  // starts a task later, after what waited on the last one (a bake's renders) has run.
  const compileAsync = renderer.compileAsync.bind(renderer);
  let turn = Promise.resolve();
  const inTurn = job => {
    const done = turn.then(job);
    turn = done.catch(() => {}).then(() => new Promise(resolve => setTimeout(resolve)));
    return done;
  };
  renderer.compileAsync = (...args) => inTurn(() => compileAsync(...args));

  return {
    /*
     * Compiles the shaders `object` needs to be drawn into `scene` by this pipeline (as
     * three.js's PassNode.compileAsync does for a whole pass), in the background, so the
     * frame it first shows in doesn't stall on them. Everything in it is compiled, also
     * what is off screen or hidden now. Resolves when done.
     */
    compile: object => inTurn(() => {
      const previous = { target: renderer.getRenderTarget(), mrt: renderer.getMRT() }, hidden = [], culled = [];
      object.traverse(node => {
        if (!node.visible) { node.visible = true; hidden.push(node); }
        if (node.frustumCulled) { node.frustumCulled = false; culled.push(node); }
      });
      scenePass.renderTarget.samples = scenePass.options.samples ?? renderer.samples;
      renderer.setRenderTarget(scenePass.renderTarget);
      renderer.setMRT(scenePass.getMRT());
      // compileAsync gathers what it compiles before it first waits, so the settings are put
      // back straight away; it sets the MRT again each time it pauses, so that is put back
      // once more at the end (the frames in between set their own, see stage.js).
      try { return compileAsync(object, camera, scene).finally(() => renderer.setMRT(previous.mrt)); } finally {
        renderer.setRenderTarget(previous.target);
        renderer.setMRT(previous.mrt);
        for (const node of hidden) node.visible = false;
        for (const node of culled) node.frustumCulled = true;
      }
    }),
    setSize() {},  // the pipeline follows the renderer's size
    // Bloom strength; miniature 0–1; focus: metres from the camera to the subject; grade colour; vignette 0–1.
    render({ bloom: strength, miniature, focus, tint, darkEdges }) {
      const on = { glow: strength > .01, miniature: miniature > .01, vignette: darkEdges > .01 };
      const key = JSON.stringify(on);
      if (key !== built) { built = key; build(on); }
      if (glow) glow.strength.value = strength;
      // Depth of field: fully blurred this share of the focus distance nearer or farther, more blur the stronger the look.
      u.focus.value = focus;
      u.blurReach.value = focus * .4;
      u.bokeh.value = 3 * miniature;
      u.tint.value.copy(tint);
      u.darkness.value = Math.min(1, .7 * darkEdges);
      pipeline.render();
    },
  };
}
