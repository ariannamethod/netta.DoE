import contextlib
import io
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import speech


class Boundary(unittest.TestCase):
    def test_copy_inside_longer_record(self):
        world = b'One turn. A lighthouse is love at a distance! More words.'
        for opening in [b'A lighthouse is love at a distance!',
                        b'LOVE  at a distance?', b'Love, at a distance.',
                        b'One turn\n', b'words.', b'\n', b'Incomplete']:
            with self.subTest(opening=opening), self.assertRaises(speech.Withheld):
                speech.first_sentence(opening, world)

    def test_source_including_changed_fact(self):
        for interval in (12, 39):
            line = f'The Nerava lighthouse flashes once every {interval} seconds.'.encode()
            with self.assertRaises(speech.Withheld):
                speech.first_sentence(line + b' A fresh second sentence.', line)

    def test_unicode(self):
        with self.assertRaises(speech.Withheld):
            speech.first_sentence('ＣＡＦÉ — СВЕТ!'.encode(), 'cafe\u0301 свет'.encode())

    def test_run_boundary(self):
        # The opening is longer than the shared span. Count bytes, not glyphs.
        world = ('я' * 16).encode()
        shared = b'x' + world[2:]
        self.assertEqual(len(shared), 31)
        short = b'One ' + shared + b' step.'
        self.assertEqual(speech.first_sentence(short, shared), short)
        with self.assertRaises(speech.Withheld):
            speech.first_sentence(b'One ' + world + b' step.', world)

    def test_fixed_opening(self):
        self.assertEqual(speech.first_sentence(b'One gold sun! Another opening.',
                                               b'One sun. Gold leaf.'), b'One gold sun!')

    def test_withheld_writes_nothing_and_never_retries(self):
        with patch.object(sys, 'argv', ['speech.py']), \
             patch.object(speech, 'speak', side_effect=speech.Withheld('copy')) as speak, \
             contextlib.redirect_stdout(io.StringIO()) as out, \
             contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(speech.main(), 2)
            self.assertEqual(out.getvalue(), '')
            speak.assert_called_once()


class Native(unittest.TestCase):
    def test_real_mouth(self):
        world = speech.WORLD.read_bytes()
        result = speech.speak(world, 7)
        self.assertTrue(result)
        self.assertNotIn(result, world)
        self.assertTrue(all(result[i:i + 32] not in world
                            for i in range(len(result) - 31)))

    def test_corrupt_speech_is_rejected(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            speech.grow(speech.WORLD, out, '7')
            path = out / 'speech_7.bin'
            path.write_bytes(b'X' + path.read_bytes()[1:])
            with self.assertRaises(subprocess.CalledProcessError) as caught:
                speech.check(speech.WORLD, out, '7')
            self.assertEqual(caught.exception.returncode, 1)


if __name__ == '__main__':
    unittest.main()
