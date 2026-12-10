// The states each asset declares. Jev picks among them, and only known renderers show them.
export function assetStateCapabilities(def) {
  const caps = [];
  if (def.category === 'plants/trees')
    caps.push({
      field: 'posture',
      suffix: 'state.posture',
      type: 'choice',
      default: 'standing',
      workOnly: true,
      handler: 'tree_posture',
      instructions: `What is the final physical posture of the ${def.label}? Fallen means it fell, was felled, or is lying down. Chopping alone does not imply a fall. Negated falling or later corrections mean standing.`,
      choices: { standing: 'Standing upright; no fall is stated', fallen: 'Has fallen over or is falling down' },
    });
  if (def.toggle)
    caps.push({
      field: 'open',
      suffix: 'toggle',
      type: 'noul',
      default: false,
      handler: 'catalog_toggle',
      instructions: def.toggle.ask,
    });
  if (def.forms)
    caps.push({
      field: 'form',
      suffix: 'form',
      type: 'choice',
      default: Object.keys(def.forms)[0],
      handler: 'catalog_form',
      instructions: `Which version of the ${def.label} fits the scene (season, state)?`,
      choices: Object.fromEntries(Object.entries(def.forms).map(([k, v]) => [k, v.describe])),
    });
  return caps;
}
export function assetStateQuestions(def, { work = false } = {}) {
  return Object.fromEntries(
    assetStateCapabilities(def)
      .filter(c => !c.workOnly || work)
      .map(c => [
        `${def.id}.${c.suffix}`,
        { type: c.type, instructions: c.instructions, ...(c.choices ? { criteria: c.choices } : {}) },
      ]),
  );
}
export function readAssetStates(def, answers) {
  return Object.fromEntries(
    assetStateCapabilities(def).map(c => {
      const answer = answers[`${def.id}.${c.suffix}`];
      const value =
        c.type === 'choice'
          ? Object.hasOwn(c.choices, answer?.choice)
            ? answer.choice
            : c.default
          : Number.isFinite(answer?.noul)
            ? answer.noul >= 0.5
            : c.default;
      return [c.field, value];
    }),
  );
}
