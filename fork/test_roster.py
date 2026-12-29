"""Controls for selecting the active experts on different dialogues."""
from panels import components
from roster import compare, masked, MASKS

rows = [
    {'messages': [{'role': 'user', 'content': q}, {'role': 'assistant', 'content': a}]}
    for q, a in [('Tea?', 'Hot.'), ('Coffee?', 'hot!'), ('COFFEE.', 'Cold.'), ('Ice', 'Frozen')]
]
assert components(rows) == ['Tea?', 'Tea?', 'Tea?', 'Ice']
values = [8, .125, .125, .25, .5, 0, 2, 3, 4]
assert masked(values, '1234') == [8]
assert masked(values, '3') == [3]
assert masked(values, '12') == [1]
assert masked(values, '14') == [3.200000047683716]

# A reversal in evaluation fold zero may change the measured score there.
# It must never change which panel that fold receives.
table = {m: [[10, 6 if m == '1' else 5, 10.] for _ in range(5)] for m in MASKS}
before = compare({'x': table})['voices']['x']
table['1'][0][1] = 0
table['2'][0][1] = 10
after = compare({'x': table})['voices']['x']
for k in before:
    assert before[k]['masks'][0] == after[k]['masks'][0]
assert after['5']['masks'] == ['1', '2', '2', '2', '2']
print('Roster masks, linked duplicates and fold isolation passed')
