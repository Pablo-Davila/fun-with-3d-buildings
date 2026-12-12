# Labs

Experiments and evaluations for object interactions: can a character's hands, tools and body meet what they touch? They run the storybook's own code (`client/interaction/`, `shared/`) but are not part of it.

Run `npm start` and open http://127.0.0.1:4173/labs.

| Page              | Shows                                                                     | Data from                                       |
| ----------------- | ------------------------------------------------------------------------- | ----------------------------------------------- |
| Interaction cases | 32 interactions in 436 variations: what each needs and what is missing    | `npm run lab:audit`, `npm run lab:interactions` |
| Chopping contact  | One chop placed three ways: default spacing, a hand-set point, and fitted | `npm run lab:contact -- --write`                |
| Contact profiles  | Strike, grasp and sit, default against fitted, in 18 cases                | `npm run lab:profiles`                          |
| Scene evaluation  | 28 short stories (48 steps), checked after each step                      | `npm run lab:scenes`                            |
| Live agent        | Type a sentence; Jev picks the interaction and it is fitted and played    | Live (uses Jev credit)                          |

The commands run offline on the real models and write to `results/`.

`npm run lab:pages` is the one evaluation of the whole pipeline: it draws 43 pages (`specs/pages.js`) with the live LLM and Jev, checks who is there and how many, the place, light, weather, actions, what is held and what is lit, and says which pages got better or worse since the last run saved. It uses Jev credit (about 1M tokens) and draws nothing on screen. Add a page to it when one goes wrong in the app.

```
pages/    the lab pages (views.js draws their 3D views in the storybook's pencil style; list.js lists them;
          their look and menu are the site's, client/site/)
images/   the drawings on the labs' home page
specs/    the cases and what each expects
scripts/  the commands above
results/  their output (generated)
test/     tests of the labs, part of npm test
```

## How a fit works

1. **Find the moment of contact** in the clip. For a chop: where the tool reaches farthest forward on its way down.
2. **Find the contact on the target** from its mesh: the trunk's surface, an object's centre (or its near side, if too deep for a hand), the broadest upward patch of a seat.
3. **Move and turn the character** so the two meet. Sitting also bends the legs so the feet reach the floor or a footrest.
4. **Check it** against the profile's limits (`shared/interaction-profiles.js`). A fit that misses is refused, not played; in the app, a missed pickup plays with the object coming to the hand.

| Profile | Contact            | Limit | Also checked                                                                |
| ------- | ------------------ | ----- | --------------------------------------------------------------------------- |
| Strike  | Tool to wood       | 5 cm  | Tool at most 3 cm into the trunk over the swing; body at least 4 cm clear   |
| Grasp   | Palm to the object | 3 cm  | A hand-sized object stays fixed in the hand; feet within 8 cm of the ground |
| Support | Pelvis to the seat | 3 cm  | Feet within 8 cm of the floor or footrest; thighs run forward               |

## Results

| Evaluation         | Default | Hand-set point | Fitted |
| ------------------ | ------- | -------------- | ------ |
| Chopping, 19 cases | 0       | 0              | 19     |
| Strike profile, 2  | 0       | –              | 2      |
| Grasp profile, 8   | 0       | –              | 3      |
| Support profile, 6 | 0       | –              | 6      |

- **Impossible cases** (a blocked tree, busy hands, an occupied seat) are all declined, as they should be.
- **Grasp** fails when the object is out of the pickup clip's reach.
- **Scene evaluation:** of 48 steps, 31 pass, 2 fail and 15 need something not built. The two failures:
  - changing a fallen tree's season stands it up and fells it again;
  - removing a tree from the story leaves it on screen.

## Reading the results

- They measure contact, not whether an interaction looks right. Fingers, full body collisions and timing are not checked.
- A fitted gap is near zero by construction, so the other checks matter more.
- Cases were visible during development: this is not a held-out benchmark.
- The offline scene evaluation starts from the correct answers, so it doesn't test Jev. `npm run lab:pages` does; so does the page's live button, for one story at a time.
- Results depend on the models. Run the commands again after replacing one.
