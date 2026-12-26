#!/usr/bin/env node
/* How good is the splitter, on words the model never saw?
 *
 * The gold set is every split checked by hand, including the words that should
 * not be split at all. Overrides are switched off, so the engine has to work
 * each one out. "Unseen" is 5-fold cross-validation: train on four fifths,
 * score the fifth that was held back, and rotate.
 *
 * The set is harder than real use. Words are in it because they were tricky.
 */
const { loadEngine, goldSet } = require("./lib.js");
const { prepare, fit, score, crossValidate } = require("./model.js");

const W = loadEngine(false);
const examples = prepare(W, goldSet(W));
const pct = ([a, b]) => (100 * a / b).toFixed(1).padStart(5) + "%";
const row = (name, r) => console.log(name.padEnd(22), "comes apart", pct(r.split),
  "  stays whole", pct(r.whole), "  overall",
  pct([r.split[0] + r.whole[0], r.split[1] + r.whole[1]]));

console.log(examples.length, "checked words,", examples.filter(e => e.reachable).length, "reachable by the search\n");
row("rules, no training", score(examples, {}));
row("unseen (5-fold)", crossValidate(examples, 5));
row("ceiling of the search", { split: [examples.filter(e => !e.whole && e.reachable).length,
  examples.filter(e => !e.whole).length], whole: [1, 1] });
module.exports = { unseen: () => crossValidate(examples, 5) };
