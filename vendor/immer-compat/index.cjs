const immer = require('immer-runtime');

// Preserve frozen state and symbol/non-enumerable traversal. The optional
// array-method plugin stays disabled: its callback semantics differ.
immer.setAutoFreeze(true);
immer.setUseStrictIteration(true);
immer.setUseStrictShallowCopy(false);

// boardgame.io 0.50 expects a default callable; application code uses names.
module.exports = { ...immer, default: immer.produce };
