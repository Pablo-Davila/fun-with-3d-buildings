import * as THREE from 'three/webgpu';
import { pass, mrt, output, emissive, diffuseColor, normalView, renderOutput, uniform, vec4, select } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { vignette } from 'three/addons/tsl/display/CRT.js';
import { pencilDrawing } from './pencil.js';
import { ghibliPainting } from './ghibli.js';

/*
 * Finishing effects on three.js's render pipeline: the sky's fog (@pmndrs/sky: geometry fades
 * toward the sky behind it with distance; its amount is set on the sky), then, from three.js's
 * own add-ons, glow around bright lights (bloom), the toy-world look (depth of field: sharp at the subject, blurred
 * nearer and farther), a colour grade (the picture times the grade colour) and a vignette.
 * Glow and vignette are always in the pipeline (at zero they change nothing), so turning them
 * on doesn't rebuild its shaders mid-story; depth of field, which costs several full-screen
 * passes, is in it only while the miniature look is on. A drawing style, when one is chosen,
 * replaces the finished picture: it is drawn from the picture as shown (tone-mapped, sRGB).
 */

export function createPost(renderer, scene, camera, sky) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // Glow comes from the light surfaces give off (flames, bulbs, the moon, the sun),
  // rendered alongside the picture, so brightly lit things don't glow. For drawing styles, a
  // third target holds in w which way each surface faces (view-space normal z, 0.01–1), and a
  // fourth each surface's own colour, unlit (`diffuseColor`: its colour, texture and vertex
  // colours). They are always rendered: changing what the pass renders would rebuild every
  // material's shader.
  const facing = normalView.z.mul(.495).add(.505);
  // What is see-through and leaves no depth (rain, ripples, clouds) writes 0 to `surface`, which
  // its blending adds nothing of, so its invisible quads leave no edges. What is see-through but
  // hides what lies behind it (the sea: it writes depth) writes w 1 (facing the camera), so its
  // blending covers what is behind it rather than mixing their facings.
  const cover = uniform(1).onObjectUpdate(({ object }) => {
    const materials = [object.material].flat();
    return !materials.some(material => material.transparent) ? 1 : materials.some(material => material.depthWrite) ? 2 : 0;
  });
  const targets = mrt({ output, emissive, surface: vec4(0, 0, 0, select(cover.equal(2), 1, facing)).mul(cover.min(1)), albedo: diffuseColor });
  // Both blend as the picture does (MRT targets default to none), so see-through things lay
  // their colour over what is behind them, or leave `surface` be. `albedo` is cleared
  // see-through, so its alpha is how much surface was drawn there (none where the sky shows).
  targets.setBlendMode('surface', new THREE.BlendMode(THREE.MaterialBlending));
  targets.setBlendMode('albedo', new THREE.BlendMode(THREE.MaterialBlending));
  targets.setClearColor('albedo', new THREE.Color(0, 0, 0), 0);
  scenePass.setMRT(targets);
  const color = scenePass.getTextureNode('output'), light = scenePass.getTextureNode('emissive');
  const surface = scenePass.getTextureNode('surface'), depth = scenePass.getTextureNode('depth'), albedo = scenePass.getTextureNode('albedo');
  const u = {
    focus: uniform(10), blurReach: uniform(4), bokeh: uniform(0), tint: uniform(new THREE.Color(1, 1, 1)), darkness: uniform(0),
    stride: uniform(1),
  };
  // Drawing styles: each draws a new picture from the one shown (stride: CSS pixels to screen pixels).
  const STYLES = {
    pencil: shown => pencilDrawing(shown, { surface, depth, camera, stride: u.stride }),
    ghibli: shown => ghibliPainting(shown, { albedo }),
  };
  const glow = bloom(light, 0, .6, 0);
  let built = null;

  function build(miniature, style) {
    let node = sky.applyFog(color, { scenePass }).add(glow);
    if (miniature) node = dof(node, scenePass.getViewZNode(), u.focus, u.blurReach, u.bokeh);
    node = vec4(vignette(node.rgb.mul(u.tint), u.darkness), 1);
    // A style draws from the picture as shown, so the renderer's tone mapping and colour space
    // come first (named here: the style copies the picture into its own pass, which has neither).
    const drawn = STYLES[style];
    pipeline.outputColorTransform = !drawn;
    pipeline.outputNode = drawn ? drawn(renderOutput(node, renderer.toneMapping, renderer.outputColorSpace)) : node;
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
    // Bloom strength; miniature 0–1; focus: metres from the camera to the subject; grade colour;
    // vignette 0–1; drawing style (a key of STYLES, or 'none').
    render({ bloom: strength, miniature, focus, tint, darkEdges, style }) {
      const on = miniature > .01, key = `${on} ${style}`;
      if (key !== built) { built = key; build(on, style); }
      u.stride.value = renderer.getPixelRatio();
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
