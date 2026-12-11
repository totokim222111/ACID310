"""Check the text front end without Python packages or a singer download."""
from acid310_singer import pronounce, syllable, validate


def phones(text):
    return [p for p, _ in pronounce([[i * .25, (i + 1) * .25, 60, .7, t] for i, t in enumerate(text)])]


assert phones('불이') == [['ko/b', 'ko/u'], ['ko/r', 'ko/i']]
assert phones('젖은') == [['ko/j', 'ko/eo'], ['ko/j', 'ko/eu', 'ko/N']]
assert phones('걸을래') == [['ko/g', 'ko/eo'], ['ko/r', 'ko/eu', 'ko/L'], ['ko/l', 'ko/e']]
assert phones('밤+') == [['ko/b', 'ko/a'], ['ko/a', 'ko/M']]
assert phones('국물')[0][-1] == 'ko/NG'
assert phones('쳐') == [['ko/ch', 'ko/eo']]
assert phones('켜') == [['ko/k', 'ko/y', 'ko/eo']]
for cp in range(0xac00, 0xd7a4):
    assert len(syllable(chr(cp))) == 4
    assert phones(chr(cp))[0]
try:
    validate({'duration': 1, 'notes': [[0, .001, 60, .7, '아']]})
    raise AssertionError('note too short')
except ValueError:
    pass
print('Korean syllables, liaison, codas, melisma and duration checks passed.')
