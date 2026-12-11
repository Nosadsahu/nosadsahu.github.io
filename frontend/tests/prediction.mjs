import assert from 'node:assert/strict';
import test from 'node:test';
import {evaluate, estimates} from '../lib/prediction.ts';

const ids = Array.from({length: 100}, (_, i) => 'ABCD'[i % 4] + i);
const X = ids.map((_, i) => [i / 99, 4]);
const y = X.map(([x]) => (x - 0.53) ** 2);
const block = ids.map(id => id[0]);
const data = {X, y, ids, block};
const fit = data => evaluate(data, 'prefix', () => {});

test('nonlinear models are reproducible and isolate held-out outcomes', () => {
  const result = fit(data);
  assert.deepEqual(fit(data), result);
  assert.equal(result.folds, 4);
  for (const model of result.metrics.slice(1)) assert.ok(model.rmse < result.metrics[0].rmse / 2);
  const perturbed = fit({...data, y: y.map((v, i) => block[i] === 'A' ? v + 10 : v)});
  for (const [i, row] of result.held.entries()) {
    if (block[i] === 'A') {
      for (const key of ['mean','forest','gam']) assert.equal(row[key], perturbed.held[i][key]);
    }
  }
  const base = estimates(result.models, [.53, 4]);
  const changed = estimates(result.models, [.99, 4]);
  assert.ok(changed.gam > base.gam && changed.forest > base.forest);
});

test('constant predictors produce finite held-out estimates', () => {
  const result = fit({...data, X: X.map(() => [3, 3])});
  assert.ok(result.metrics.every(m => Number.isFinite(m.rmse)));
});
