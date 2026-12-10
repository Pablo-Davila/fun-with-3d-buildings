import * as THREE from 'three/webgpu';
import { pass, mrt, output, emissive, normalView, renderOutput, uniform, vec4, select } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { pencilDrawing } from './pencil.js';

/*
 * Finishing effects, for the stage and the page turn (turn.js): the sky's fog, then glow (bloom), then tone
 * mapping, then the drawing style, if one is chosen. The style leaves alone what is already drawn (an object
 * with `userData.drawn`: a page's picture). Glow is always in the pipeline: adding it later would rebuild its
 * shaders.
 */

// One queue of compiles per renderer, whichever pipeline asks.
const queues = new WeakMap();
function queueOf(renderer) {
  if (queues.has(renderer)) return queues.get(renderer);
  // three.js keeps a compile's progress on the renderer, so two at once break each other. Each takes its
  // turn, and the next starts a task later, once what waited on the last has run.
  const compileAsync = renderer.compileAsync.bind(renderer);
  let turn = Promise.resolve();
  const inTurn = job => {
    const done = turn.then(job);
    turn = done.catch(() => {}).then(() => new Promise(resolve => setTimeout(resolve)));
    return done;
  };
  renderer.compileAsync = (...args) => inTurn(() => compileAsync(...args));
  // The renderer as a job in its turn sees it: its own compiles run at once.
  const unqueued = new Proxy(renderer, {
    get: (target, key) =>
      key === 'compileAsync'
        ? compileAsync
        : typeof target[key] === 'function'
          ? target[key].bind(target)
          : target[key],
  });
  const queue = { compileAsync, inTurn, unqueued };
  queues.set(renderer, queue);
  return queue;
}

export function createPost(renderer, scene, camera, { sky = null, toneMapping = renderer.toneMapping } = {}) {
  const pipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  // Glow comes only from surfaces that give off light (`emissive`), not brightly lit ones. `surface` is for
  // the drawing styles: x 1 on the cast, 0 on scenery; y 1 on what is already drawn; w the way it faces
  // (view-space normal z, 0.01–1). Both are always rendered: changing a pass's targets rebuilds every shader.
  const facing = normalView.z.mul(0.495).add(0.505);
  // See-through things without depth (rain, clouds) add nothing to `surface`, so their quads leave no edges.
  // The sea writes depth, so it covers what is behind it (w 1) rather than mixing with it.
  const cover = uniform(1).onObjectUpdate(({ object }) => {
    const materials = [object.material].flat();
    return !materials.some(material => material.transparent)
      ? 1
      : materials.some(material => material.depthWrite)
        ? 2
        : 0;
  });
  const cast = uniform(0).onObjectUpdate(({ object }) => (object.userData.cast ? 1 : 0));
  const drawn = uniform(0).onObjectUpdate(({ object }) => (object.userData.drawn ? 1 : 0));
  const targets = mrt({
    output,
    emissive,
    surface: vec4(cast, drawn, 0, select(cover.equal(2), 1, facing)).mul(cover.min(1)),
  });
  // Blends as the picture does (extra targets default to no blending).
  targets.setBlendMode('surface', new THREE.BlendMode(THREE.MaterialBlending));
  scenePass.setMRT(targets);
  const color = scenePass.getTextureNode('output'),
    light = scenePass.getTextureNode('emissive');
  const surface = scenePass.getTextureNode('surface'),
    depth = scenePass.getTextureNode('depth');
  const stride = uniform(1);
  // Each draws a new picture from the one shown. stride: CSS pixels to screen pixels.
  const STYLES = {
    pencil: shown => pencilDrawing(shown, { surface, depth, camera, stride }),
  };
  const glow = bloom(light, 0, 0.6, 0);
  let built = null;

  function build(style) {
    const node = vec4((sky ? sky.applyFog(color, { scenePass }) : color).add(glow).rgb, 1);
    // A style draws from the picture as shown, so tone mapping and colour space come first.
    const shown = renderOutput(node, toneMapping, renderer.outputColorSpace),
      drawIn = STYLES[style];
    pipeline.outputColorTransform = false;
    pipeline.outputNode = drawIn ? drawIn(shown) : shown;
    pipeline.needsUpdate = true;
  }

  const { compileAsync, inTurn, unqueued } = queueOf(renderer);

  return {
    /*
     * Compiles the shaders `object` needs in the background, so its first frame doesn't stall: everything in
     * it, hidden or off screen too, for the lights on now. `look` ({ environment, background }) compiles it
     * for those rather than the scene's now.
     */
    compile: (object, look = {}) =>
      inTurn(() => {
        const previous = {
            target: renderer.getRenderTarget(),
            mrt: renderer.getMRT(),
            environment: scene.environment,
            background: scene.background,
          },
          hidden = [],
          culled = [];
        Object.assign(scene, look);
        object.traverse(node => {
          // Hidden lights stay hidden: which lights are on is part of every shader.
          if (!node.visible && !node.isLight) {
            node.visible = true;
            hidden.push(node);
          }
          if (node.frustumCulled) {
            node.frustumCulled = false;
            culled.push(node);
          }
        });
        scenePass.renderTarget.samples = scenePass.options.samples ?? renderer.samples;
        renderer.setRenderTarget(scenePass.renderTarget);
        renderer.setMRT(scenePass.getMRT());
        // compileAsync gathers its work before it first waits, so the settings go straight back. It sets the
        // render target and MRT again whenever it resumes, so those are put back at the end too.
        const restore = () => {
          renderer.setRenderTarget(previous.target);
          renderer.setMRT(previous.mrt);
        };
        try {
          return compileAsync(object, camera, scene).finally(restore);
        } finally {
          renderer.setRenderTarget(previous.target);
          renderer.setMRT(previous.mrt);
          Object.assign(scene, { environment: previous.environment, background: previous.background });
          for (const node of hidden) node.visible = false;
          for (const node of culled) node.frustumCulled = true;
        }
      }),
    // Runs job(renderer) while no other compile runs, and resolves with its result. Renders into other
    // targets (impostor bakes) need this: a waiting compile leaves its own targets set.
    inTurn: job => inTurn(() => job(unqueued)),
    setSize() {}, // the pipeline follows the renderer's size
    // Bloom strength; drawing style (a key of STYLES, or 'none').
    render({ bloom: strength, style }) {
      if (style !== built) {
        built = style;
        build(style);
      }
      stride.value = renderer.getPixelRatio();
      glow.strength.value = strength;
      pipeline.render();
    },
  };
}
