import * as THREE from 'three/webgpu';
import { pass, mrt, output, emissive, normalView, renderOutput, uniform, vec4, select } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { pencilDrawing } from './pencil.js';

/*
 * Finishing effects on three.js's render pipeline, for the stage's scene and the page turn's
 * (turn.js): the sky's fog, if there is a sky (@pmndrs/sky: geometry fades toward the sky behind
 * it with distance; its amount is set on the sky), then glow around bright lights (bloom,
 * three.js's add-on). Glow is always in the pipeline (at zero it changes nothing), so turning it
 * on doesn't rebuild its shaders mid-story. The picture is then shown (tone-mapped by
 * `toneMapping`, sRGB); a drawing style, when one is chosen, replaces it: it is drawn from the
 * picture as shown, except what shows a drawing already (an object with `userData.drawn`: a
 * page's picture), which it leaves as it is.
 */

// Each renderer's compiles take their turns in one queue, whichever pipeline asks (see compile).
const queues = new WeakMap();
function queueOf(renderer) {
  if (queues.has(renderer)) return queues.get(renderer);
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
  const queue = { compileAsync, inTurn, unqueued };
  queues.set(renderer, queue);
  return queue;
}

export function createPost(renderer, scene, camera, { sky = null, toneMapping = renderer.toneMapping } = {}) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // Glow comes from the light surfaces give off (flames, bulbs, the moon, the sun),
  // rendered alongside the picture, so brightly lit things don't glow. For drawing styles, a
  // third target holds in w which way each surface faces (view-space normal z, 0.01–1), in x
  // whether it belongs to the cast (a story model: 1) rather than the scenery (0), and in y
  // whether it shows a drawing already (1). It is always rendered: changing what the pass
  // renders would rebuild every material's shader.
  const facing = normalView.z.mul(.495).add(.505);
  // What is see-through and leaves no depth (rain, ripples, clouds) writes 0 to `surface`, which
  // its blending adds nothing of, so its invisible quads leave no edges. What is see-through but
  // hides what lies behind it (the sea: it writes depth) writes w 1 (facing the camera), so its
  // blending covers what is behind it rather than mixing their facings.
  const cover = uniform(1).onObjectUpdate(({ object }) => {
    const materials = [object.material].flat();
    return !materials.some(material => material.transparent) ? 1 : materials.some(material => material.depthWrite) ? 2 : 0;
  });
  const cast = uniform(0).onObjectUpdate(({ object }) => object.userData.cast ? 1 : 0);
  const drawn = uniform(0).onObjectUpdate(({ object }) => object.userData.drawn ? 1 : 0);
  const targets = mrt({ output, emissive, surface: vec4(cast, drawn, 0, select(cover.equal(2), 1, facing)).mul(cover.min(1)) });
  // It blends as the picture does (MRT targets default to none), so see-through things leave it be.
  targets.setBlendMode('surface', new THREE.BlendMode(THREE.MaterialBlending));
  scenePass.setMRT(targets);
  const color = scenePass.getTextureNode('output'), light = scenePass.getTextureNode('emissive');
  const surface = scenePass.getTextureNode('surface'), depth = scenePass.getTextureNode('depth');
  const stride = uniform(1);
  // Drawing styles: each draws a new picture from the one shown (stride: CSS pixels to screen pixels).
  const STYLES = {
    pencil: shown => pencilDrawing(shown, { surface, depth, camera, stride }),
  };
  const glow = bloom(light, 0, .6, 0);
  let built = null;

  function build(style) {
    const node = vec4((sky ? sky.applyFog(color, { scenePass }) : color).add(glow).rgb, 1);
    // A style draws from the picture as shown, so the tone mapping and colour space come first
    // (named here: the style copies the picture into its own pass, which has neither).
    const shown = renderOutput(node, toneMapping, renderer.outputColorSpace), drawIn = STYLES[style];
    pipeline.outputColorTransform = false;
    pipeline.outputNode = drawIn ? drawIn(shown) : shown;
    pipeline.needsUpdate = true;
  }

  const { compileAsync, inTurn, unqueued } = queueOf(renderer);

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
    // Bloom strength; drawing style (a key of STYLES, or 'none').
    render({ bloom: strength, style }) {
      if (style !== built) { built = style; build(style); }
      stride.value = renderer.getPixelRatio();
      glow.strength.value = strength;
      pipeline.render();
    },
  };
}
