"""Synthetic pass through all four experts, including both loss shapes."""
from model import compat as train
import numpy as np
from model import notorch, reference

rng = np.random.default_rng(723)
p = train.initialize()
for k in (4, 5):
    x = rng.normal(size=(11, k, 24)).astype('f')
    matrix = x.reshape(-1, 24)
    actual = notorch.score(p, matrix)
    target = reference.score(p, matrix)
    np.testing.assert_allclose(actual, target, rtol=0, atol=2e-6)
    loss, grad = notorch.loss_gradient(p, x)
    expected, check = reference.loss_gradient(p, x)
    g = notorch.flatten(grad)
    np.testing.assert_allclose(g, notorch.flatten(check), rtol=0, atol=1e-6)
    np.testing.assert_allclose(loss, expected, rtol=0, atol=1e-6)
    # Central differences at the strongest coordinate of each tensor.
    for t, dt in zip(p, grad):
        j = np.unravel_index(np.argmax(np.abs(dt)), t.shape)
        saved = t[j]
        t[j] = saved + .003
        hi = notorch.loss_gradient(p, x)[0]
        t[j] = saved - .003
        lo = notorch.loss_gradient(p, x)[0]
        t[j] = saved
        np.testing.assert_allclose((hi-lo)/.006, dt[j], rtol=.002, atol=5e-5)
    fitted, _ = train.fit(notorch, p, [x], 717, 11, .007, epochs=8)
    assert notorch.loss_gradient(fitted, x)[0] < loss
    print(k, 'options, max forward error', np.max(abs(actual-target)),
          'max gradient error', np.max(abs(g-notorch.flatten(check))))
    x[0, 1, 2] = np.nan
    with np.testing.assert_raises(ArithmeticError):
        notorch.loss_gradient(p, x)
with np.testing.assert_raises(ValueError):
    notorch.score(p, np.zeros((1, 23)))
