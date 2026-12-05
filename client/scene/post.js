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
 * Glow and vignette are always in the pipeline (at zero they change nothing), so turning them
 * on doesn't rebuild its shaders mid-story; depth of field, which costs several full-screen
 * passes, is in it only while the miniature look is on.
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
  const glow = bloom(light, 0, .6, 0);
  let built = null;

  function build(miniature) {
    let node = sky.applyFog(color, { scenePass }).add(glow);
    if (miniature) node = dof(node, scenePass.getViewZNode(), u.focus, u.blurReach, u.bokeh);
    node = vec4(vignette(node.rgb.mul(u.tint), u.darkness), 1);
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
  // The renderer as a job in its turn uses it: its compiles run straight away, not after the job.
  const unqueued = new Proxy(renderer, {
    get: (target, key) => key === 'compileAsync' ? compileAsync : typeof target[key] === 'function' ? target[key].bind(target) : target[key],
  });

  return {
    /*
     * Compiles the shaders `object` needs to be drawn into `scene` by this pipeline (as
     * three.js's PassNode.compileAsync does for a whole pass), in the background, so the
     * frame it first shows in doesn't stall on them. Everything in it is compiled, also
     * what is off screen or hidden now, for the lights on now. `look` ({ environment,
     * background }) compiles it as the scene would draw it with those (they are part of the
     * shaders), rather than as now. Resolves when done.
     */
    compile: (object, look = {}) => inTurn(() => {
      const previous = { target: renderer.getRenderTarget(), mrt: renderer.getMRT(), environment: scene.environment, background: scene.background }, hidden = [], culled = [];
      Object.assign(scene, look);
      object.traverse(node => {
        // Hidden lights stay hidden: which lights are on is part of every shader.
        if (!node.visible && !node.isLight) { node.visible = true; hidden.push(node); }
        if (node.frustumCulled) { node.frustumCulled = false; culled.push(node); }
      });
      scenePass.renderTarget.samples = scenePass.options.samples ?? renderer.samples;
      renderer.setRenderTarget(scenePass.renderTarget);
      renderer.setMRT(scenePass.getMRT());
      // compileAsync gathers what it compiles before it first waits, so the settings are put
      // back straight away; it sets the render target and MRT again each time it resumes, so
      // those are put back once more at the end (each frame restores the target it found, so a
      // target left set would stay for good, and impostor bakes would compile for it).
      const restore = () => { renderer.setRenderTarget(previous.target); renderer.setMRT(previous.mrt); };
      try { return compileAsync(object, camera, scene).finally(restore); } finally {
        renderer.setRenderTarget(previous.target);
        renderer.setMRT(previous.mrt);
        Object.assign(scene, { environment: previous.environment, background: previous.background });
        for (const node of hidden) node.visible = false;
        for (const node of culled) node.frustumCulled = true;
      }
    }),
    // Runs job(renderer) (it may be async) in the compiles' turn: no other compile runs while it
    // does. A compile leaves the scene pass's render targets set on the renderer while it waits,
    // so renders into targets of their own (plant impostor bakes) take a turn too. Resolves with
    // its result.
    inTurn: job => inTurn(() => job(unqueued)),
    setSize() {},  // the pipeline follows the renderer's size
    // Bloom strength; miniature 0–1; focus: metres from the camera to the subject; grade colour; vignette 0–1.
    render({ bloom: strength, miniature, focus, tint, darkEdges }) {
      const on = miniature > .01;
      if (on !== built) { built = on; build(on); }
      glow.strength.value = strength;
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
