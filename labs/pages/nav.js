// The labs, in one list: the links at the top of every lab page and the labs home (/labs) both read it.
export const LABS = [
  {
    page: 'interaction-suite.html',
    name: 'Interaction cases',
    about: 'Interactions by family: the situations, the assets they use, missing motions and the checks each needs.',
  },
  {
    page: 'contact.html',
    name: 'Chopping contact',
    about: 'One chop, played as placed by default and as fitted so the axe meets the tree.',
  },
  {
    page: 'profile.html',
    name: 'Contact profiles',
    about: 'Strike, grasp and support contacts, each fitted its own way.',
  },
  {
    page: 'scene-eval.html',
    name: 'Scene evaluation',
    about: 'Multi-page stories, checked after each page: who is there, what they hold, what changed.',
  },
  {
    page: 'agent.html',
    name: 'Live agent',
    about: 'Type a sentence: Jev picks the interaction, local tools fit and play it. Uses Jev credit.',
  },
];

const link = (href, text, current) => `<a href="${href}"${current ? ' aria-current="page"' : ''}>${text}</a>`;
const here = location.pathname.split('/').pop();
const nav = document.createElement('nav');
nav.className = 'site-nav';
nav.ariaLabel = 'Labs';
nav.innerHTML =
  link('/', '← Storybook') +
  `<div>${link('/labs', 'Labs', !here.endsWith('.html'))}${LABS.map(lab => link(`/labs/pages/${lab.page}`, lab.name, lab.page === here)).join('')}</div>`;
document.body.prepend(nav);
