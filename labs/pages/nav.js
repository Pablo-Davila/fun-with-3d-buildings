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
  link('/', '← Home') +
  `<div>${link('/labs', 'Labs', !here.endsWith('.html'))}${LABS.map(lab => link(`/labs/pages/${lab.page}`, lab.name, lab.page === here)).join('')}</div>` +
  link('/demo', 'Storybook →');
document.body.prepend(nav);

// The pencil filters labs.css draws its lines with, as on the landing page (client/landing/index.html): a wobble in
// three seeds (#pencil, #pencil-1, #pencil-2, between which a line boils), and #graphite, the wobble broken up by the
// paper's grain.
const wobble = seed => `
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="${seed}" result="wobble" />
  <feDisplacementMap in="SourceGraphic" in2="wobble" scale="3.5" xChannelSelector="R" yChannelSelector="G" result="drawn" />`;
const AREA = 'x="-5%" y="-5%" width="110%" height="110%"';
document.body.insertAdjacentHTML(
  'afterbegin',
  `<svg class="pencil-defs" aria-hidden="true" focusable="false">
    <filter id="pencil" ${AREA}>${wobble(3)}</filter>
    <filter id="pencil-1" ${AREA}>${wobble(11)}</filter>
    <filter id="pencil-2" ${AREA}>${wobble(27)}</filter>
    <filter id="graphite" ${AREA}>${wobble(5)}
      <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1" seed="8" result="grain" />
      <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1.3 0 0 0 1.35" result="speckle" />
      <feComposite in="drawn" in2="speckle" operator="in" />
    </filter>
  </svg>`,
);
