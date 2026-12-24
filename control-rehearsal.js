// Local acceptance fixture. A positive rating is evidence only for its source revision.
const decisions = [
  {id:'notice-a', expected:'Draft opening hours', observed:'Draft opening hours'},
  {id:'notice-b', expected:'Draft collection times', observed:'Draft collection times'}
];

function newRehearsal() {
  return {revision:1, ratings:new Map(), shadow:false, held:false};
}

function recordReview(state, item) {
  if (state.held) return;
  if (item.expected !== item.observed) {
    state.ratings.delete(item.id);
    state.shadow = false;
    state.held = true;
    return;
  }
  state.ratings.set(item.id, state.revision);
}

function canEnterShadow(state) {
  return !state.held && decisions.every(item => state.ratings.get(item.id) === state.revision);
}

function reviewStep(step) {
  const state = newRehearsal();
  if (step >= 1) decisions.forEach(item => recordReview(state, item));
  if (step >= 2) state.shadow = canEnterShadow(state);
  if (step >= 3) {
    state.revision++;
    state.shadow = false;
    state.held = true;
  }
  return state;
}

const stages = [
  ['Agree the scope', 'Two fictional enquiries use notice version 1. A reviewer checks both drafts. The operator can authorise shadow mode only after both match the expected results.'],
  ['Check two outcomes', 'The opening-hours reply and collection-times reply each match the agreed action. Repeating one result counts once.'],
  ['Authorise shadow mode', 'The example operator grants shadow mode for these two routine enquiries. A reviewer can compare the proposed replies.'],
  ['Withdraw the source', 'Notice version 2 replaces version 1. Both approvals refer to the old notice. The next reply is held for a person to check.']
];

function drawRehearsal(host, step) {
  const state = reviewStep(step);
  host.querySelector('[data-count]').textContent = 'Step ' + (step + 1) + ' of ' + stages.length;
  host.querySelector('[data-heading]').textContent = stages[step][0];
  host.querySelector('[data-explanation]').textContent = stages[step][1];
  const current = [...state.ratings.values()].filter(v => v === state.revision).length;
  const verdict = state.held ? 'Human review required' : state.shadow ? 'Shadow mode enabled' : 'Human review';
  host.querySelector('[data-state]').textContent = verdict + ' · notice v' + state.revision + ' · ' + current + ' current approvals';
  host.querySelector('[data-back]').disabled = step === 0;
  host.querySelector('[data-next]').textContent = step === stages.length - 1 ? 'Replay example' : 'Next';
}

if (typeof document !== 'undefined') {
  const tour = document.getElementById('governed-rehearsal');
  tour.querySelector('.tour-controls').hidden = false;
  let step = 0;
  drawRehearsal(tour, step);
  tour.addEventListener('click', event => {
    if (event.target.closest('[data-back]')) step = Math.max(0, step - 1);
    else if (event.target.closest('[data-next]')) step = (step + 1) % stages.length;
    else return;
    drawRehearsal(tour, step);
    if (step === 0) tour.querySelector('[data-next]').focus();
  });
}
