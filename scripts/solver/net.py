"""Makes net.bin, the weights of the network in estimate.h, from the deals of net-deals.ts.

python scripts/solver/net.py <folder>   (numpy; twenty minutes)

Prints how far the estimates are off (standard deviation, in tricks) on deals not learned from.
"""

import glob
import os
import sys
from itertools import permutations

import numpy as np

INPUTS, FIRST, SECOND = 209, 512, 32  # as in estimate.h
NOTRUMP = 208
SCALE = 512
PASSES, BATCH = 48, 1024
random = np.random.default_rng(1)

files = sorted(glob.glob(os.path.join(sys.argv[1], "*.bin")))
parts = [np.fromfile(f, np.uint8).reshape(-1, 54) for f in files]
test, deals = parts[-1], np.concatenate(parts[:-1])

# The side suits may change places; so may all four at notrump.
places = np.array([[0, *p] for p in permutations((1, 2, 3))])


def inputs(rows, shuffled):
    on = rows[:, :53].astype(np.int64)
    if shuffled:
        order = places[random.integers(0, len(places), len(rows))]
        free = np.where(on[:, 52] == NOTRUMP)[0]
        order[free] = random.permuted(order[free], axis=1)
        suits, cards = np.divmod(on[:, :52], 52)
        on[:, :52] = np.take_along_axis(order, suits, 1) * 52 + cards
    x = np.zeros((len(rows), INPUTS + 1), np.float32)
    x[np.arange(len(rows))[:, None], on] = 1
    return x[:, :INPUTS]


def start(before, after, on):
    return (random.standard_normal((before, after)) * np.sqrt(2 / on)).astype(np.float32)


weights = [
    start(INPUTS, FIRST, 53),
    np.zeros(FIRST, np.float32),
    start(FIRST, SECOND, FIRST),
    np.zeros(SECOND, np.float32),
    start(SECOND, 1, SECOND),
    np.full(1, 6.5, np.float32),
]


def run(x):
    cards, first, mix, second, last, base = weights
    a = np.maximum(x @ cards + first, 0)
    b = np.maximum(a @ mix + second, 0)
    return a, b, (b @ last + base)[:, 0]


mean = [np.zeros_like(w) for w in weights]
square = [np.zeros_like(w) for w in weights]
steps = PASSES * (len(deals) // BATCH)
step = 0
for turn in range(PASSES):
    order = random.permutation(len(deals))
    for at in range(len(deals) // BATCH):
        rows = deals[order[at * BATCH : (at + 1) * BATCH]]
        x = inputs(rows, True)
        a, b, y = run(x)
        # Being far off counts no more than being two tricks off.
        off = np.clip(y - rows[:, 53], -2, 2)[:, None] * 2 / BATCH
        to_b = (off @ weights[4].T) * (b > 0)
        to_a = (to_b @ weights[2].T) * (a > 0)
        slopes = [x.T @ to_a, to_a.sum(0), a.T @ to_b, to_b.sum(0), b.T @ off, off.sum(0)]
        step += 1
        rate = 2e-3 * min(1, step / 500) * 0.5 * (1 + np.cos(np.pi * step / steps)) + 1e-6
        for w, m, s, slope in zip(weights, mean, square, slopes):
            m += 0.1 * (slope - m)
            s += 0.001 * (slope**2 - s)
            w -= rate * (m / (1 - 0.9**step)) / (np.sqrt(s / (1 - 0.999**step)) + 1e-8)
    if turn % 10 == 9:
        wrong = run(inputs(test, False))[2] - test[:, 53]
        flat = test[:, 52] == NOTRUMP
        print(f"{turn + 1}: suits {wrong[~flat].std():.3f}, notrump {wrong[flat].std():.3f}")

cards = np.rint(weights[0] * SCALE)
# The most the 53 inputs that are on could add up to must fit in 16 bits.
assert np.sort(abs(cards), 0)[-53:].sum(0).max() < 2**15
with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "net.bin"), "wb") as out:
    out.write(cards.astype("<i2").tobytes())
    for w in weights[1:]:
        out.write(w.astype("<f4").tobytes())
