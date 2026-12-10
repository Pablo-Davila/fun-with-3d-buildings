// The labs, in one list: the header every lab page shares and the labs home (/labs) both read it.
export const LABS = [
  {
    page: 'scene-eval.html',
    name: 'Scene evaluation',
    about: 'Multi-page stories, checked after each page: who is there, what they hold, what changed.',
  },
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
    page: 'agent.html',
    name: 'Live agent',
    about: 'Type a sentence: Jev picks the interaction, local tools fit and play it. Uses Jev credit.',
  },
];

const link = (href, text, current) => `<a href="${href}"${current ? ' aria-current="page"' : ''}>${text}</a>`;
const here = location.pathname.split('/').pop();
const header = document.createElement('header');
header.className = 'labs-nav';
header.innerHTML =
  link('/', '← Storybook') +
  link('/labs', 'Labs', !here.endsWith('.html')) +
  `<nav aria-label="Labs">${LABS.map(lab => link(`/labs/pages/${lab.page}`, lab.name, lab.page === here)).join('')}</nav>`;
document.body.prepend(header);
