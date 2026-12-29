"""Exercise both CPU optimizers, record validation and the packed checkpoint."""
import hashlib
import json
import math
from pathlib import Path
import random
import sys
import unittest

from model import native as nt
from model.dialogue import read_pairs
from refit import refit, unpack_model


class NativeTest(unittest.TestCase):
    def test_input(self):
        q = [{'role': 'user', 'content': 'Hello'}, {'role': 'assistant', 'content': 'Hi'}]
        lines = [json.dumps(q), json.dumps({'messages': q})]
        self.assertEqual(read_pairs('\n'.join(lines).encode()), [('Hello', 'Hi')]*2)
        with self.assertRaises(ValueError):
            read_pairs(json.dumps(q[::-1]).encode())

    def test_adam(self):
        self.assertNotIn('numpy', sys.modules)
        rng = random.Random(1)
        for k in (4, 5):
            groups = [[rng.gauss(0, 1) for _ in range(k*24)] for _ in range(11)]
            p = nt.initialize()
            p2 = nt.initialize()
            losses = nt.fit(p, [groups], 717, 11, .007, epochs=8)
            self.assertLess(losses[-1], losses[0])
            nt.fit(p2, [groups], 717, 11, .007, epochs=8)
            self.assertEqual(bytes(p), bytes(p2))
            with nt.tape(p) as step:
                with self.assertRaises(RuntimeError), nt.tape(p2):
                    pass
                with self.assertRaises(ValueError):
                    step([groups[0][:-1]], .007)
                groups[0][3] = float('nan')
                with self.assertRaises(ArithmeticError):
                    step(groups, .007)
            with self.assertRaises(ValueError):
                step(groups, .007)

    def test_refit(self):
        src = Path('0002.amwf').read_bytes()
        self.assertEqual(hashlib.sha256(src).hexdigest(),
                         '2d79193b65815b43b5616136a62c7018763b9c1afc1dd653ed67d90643cd71ea')
        out, report = refit(src, steps=3)
        self.assertNotEqual(src[320:7632], out[320:7632])
        self.assertEqual(src[7632:], out[7632:])
        self.assertEqual(src[128:320], out[128:320])
        self.assertEqual(len(unpack_model(out)[0]), 2753)
        self.assertEqual(len(report['steps']), 3)
        self.assertTrue(all(math.isfinite(x['reward']) for x in report['steps']))
        self.assertEqual(out, refit(src, steps=3)[0])
        self.assertNotIn('numpy', sys.modules)


if __name__ == '__main__':
    unittest.main()
