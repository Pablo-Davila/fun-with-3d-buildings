// One reference calibration pair, followed by diverse stress assets/transforms and
// explicit blocked cases. Every placement method receives these same inputs.
export const CONTACT_CASES = [
  { id: 'reference', label: 'Reference · farmer + summer oak' },
  { id: 'woman', label: 'Different character · casual woman', actorId: 'casual_woman' },
  { id: 'explorer', label: 'Different character · explorer', actorId: 'explorer' },
  { id: 'witch', label: 'Different character · witch', actorId: 'witch' },
  { id: 'mannequin', label: 'Different rig · Mixamo mannequin', actorId: 'mannequin' },
  { id: 'dancer', label: 'Different rig · Mixamo woman', actorId: 'dancer' },
  { id: 'birch', label: 'Different tree · birch', targetId: 'birch_tree' },
  { id: 'pine', label: 'Different tree · pine', targetId: 'pine_tree' },
  { id: 'palm', label: 'Different tree · palm', targetId: 'palm_tree' },
  { id: 'autumn', label: 'Season · autumn oak', form: 'autumn' },
  { id: 'snow', label: 'Season · leafless oak', form: 'dead' },
  { id: 'dead', label: 'Shape · bare oak', form: 'dead' },
  { id: 'short', label: 'Scale · smaller character', actorScale: .75 },
  { id: 'tall', label: 'Scale · larger character', actorScale: 1.25 },
  { id: 'small-tree', label: 'Scale · smaller tree', treeScale: .75 },
  { id: 'large-tree', label: 'Scale · larger tree', treeScale: 1.25 },
  { id: 'transformed', label: 'Translated and rotated tree', treeYaw: Math.PI / 4, treeX: 3, treeZ: -2 },
  { id: 'combined', label: 'Combined · scale + rotation + position', actorScale: .8, treeScale: 1.2, treeYaw: -Math.PI / 3, treeX: -1.5, treeZ: 2 },
  { id: 'blocked-side', label: 'Clutter · preferred side blocked', obstacles: [{ min: [-1.6, 0, -.9], max: [-.7, 2.2, .1] }] },
  { id: 'wall', label: 'Clutter · wall beside the tree', obstacles: [{ min: [-1.4, 0, -3], max: [-.8, 2.5, 3] }] },
  { id: 'blocked-all', label: 'Failure case · all nearby stances blocked', expectedFailure: true, obstacles: [{ min: [-2, 0, -2], max: [2, 3, 2] }] },
];

// Chopping makes transient contact: the axe should withdraw either side of the
// strike. Window error is descriptive, while penetration is checked over a cycle.
export const placementPasses = metrics => metrics.feasible && metrics.strikeError <= .05 && metrics.maxCycleTipPenetration <= .03;
