"""Run with python tests/test_pronunciation.py; the voicebank is not needed."""
import runpy
import unittest
from pathlib import Path
pronounce = runpy.run_path(str(Path(__file__).resolve().parents[1]/'scripts'/'acid310_singer.py'))['pronounce']

def read(text, pause=0):
    notes = [(i*(.4+pause),i*(.4+pause)+.4,65,.8,ch) for i,ch in enumerate(text)]
    return [''.join(p[3:] for p in phones) for phones,_ in pronounce(notes)]

class TestKorean(unittest.TestCase):
    def test_coda(self):
        self.assertEqual(read('달을'),['da','reuL'])
        self.assertEqual(read('같이'),['ga','chi'])
        self.assertEqual(read('많아'),['ma','na'])
        self.assertEqual(read('읽히다'),['iL','ki','da'])
        self.assertEqual(read('국물'),['guNG','muL'])
        self.assertEqual(read('좋다'),['jo','ta'])

    def test_tie_and_rest(self):
        self.assertEqual(read('달+을'),['da','a','reuL'])
        self.assertEqual(read('달을',.25),['daL','euL'])
        self.assertEqual(read('문+'),['mu','uN'])

if __name__ == '__main__':
    unittest.main()
