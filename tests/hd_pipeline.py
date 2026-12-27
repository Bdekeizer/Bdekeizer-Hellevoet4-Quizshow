"""Motion, cut and auto-correction tests with synthetic input only."""
import sys
import unittest
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools/video/hd"))
from motion import resample
from scenes import analyse, check_export
from render import enhance

options = dict(ai=False, color=True, stabilize=True)


class Pipeline(unittest.TestCase):
    def test_jitter_is_damped_and_boundaries_stay_covered(self):
        image = np.random.default_rng(42).integers(90, 150, (80, 160, 3), dtype=np.uint8)
        seq = [np.roll(image, i % 2, axis=1) for i in range(10)]
        scene, = analyse(seq, options, 30)
        self.assertTrue(0 < scene.inset <= .015)
        out = [enhance(x, scene, i, (160,80)) for i,x in enumerate(seq)]
        self.assertGreater(min(x.min() for x in out), 0)
        def jitter(arr):
            return np.abs(np.diff(np.array(arr, float), axis=0)).mean()
        self.assertLess(jitter(out), jitter(seq))

    def test_color_reduces_mild_cast_and_resets_at_cuts(self):
        rgb = np.full((32,32,3), [221,213,206], np.uint8)
        blue = np.full_like(rgb, [0,20,255])
        a,b = analyse([rgb,rgb,blue,blue],options,24)
        self.assertLess(np.ptp(enhance(rgb,a,0,(32,32))[0,0]),np.ptp(rgb[0,0]))
        np.testing.assert_array_equal(b.gain, np.ones(3))
        self.assertEqual(b.inset, 0)

    def test_intermediate_motion_and_exact_count(self):
        image = np.zeros((60,96,3), np.uint8)
        image[20:40,24:50,:] = 200
        seq = [image,np.roll(image, 4, axis=1),np.full_like(image,220)]
        scenes = analyse(seq, options, 24)
        self.assertEqual(len(scenes), 2)
        out = [x for x,_,_ in resample(seq,scenes,2.5)]
        self.assertEqual(len(out), 8)
        self.assertTrue(24 < np.nonzero(out[1][30,:,0] > 100)[0].min() < 28)
        np.testing.assert_array_equal(out[4],seq[1])
        np.testing.assert_array_equal(out[5],seq[2])

    def test_black_frame_and_pillar_are_flagged(self):
        gray = np.full((32,32,3), 110, np.uint8)
        gray[:,:5] = 0
        report = check_export([gray,gray*0])
        self.assertEqual(report['darkEdges'],1)
        self.assertEqual(report['blackFrames'],1)
        self.assertTrue(report['warnings'])


if __name__ == '__main__':
    unittest.main()
