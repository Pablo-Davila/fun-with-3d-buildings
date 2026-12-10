import { Lighting, LightsNode } from 'three/webgpu';
import { If, dot, vec3 } from 'three/tsl';

/*
 * Lighting in which a light that gives no light costs nothing: each surface works out a light's share (its shadow
 * too) only while the light's colour times its intensity is above black. Which lights there are stays the same, so
 * switching one on or off rebuilds no shader (lighting.js).
 */
class ShiningLightsNode extends LightsNode {
  setupDirectLight(builder, lightNode, lightData) {
    const colour = lightNode.baseColorNode ?? lightNode.colorNode;
    If(dot(colour, vec3(1)).greaterThan(0), () => super.setupDirectLight(builder, lightNode, lightData));
  }
}

export class ShiningLighting extends Lighting {
  createNode(lights = []) {
    return new ShiningLightsNode().setLights(lights);
  }
}
