"""What the lines a pilot played instead of its deck's plan really gained, by kind of move:
  python3 scripts/pilot-checks.py <label> [<label> ...]
The labels are batches of pilot-train.mjs played with audit=<n>: each such line and the plan's were played to the end of the game on n
guesses at the hidden cards. Ends with 3 when a kind of move clearly loses: the net is wrong about it (docs/ai/pilot-new-deck.md, step 6)."""
import collections, json, math, re, sys

checks = []
for label in sys.argv[1:]:
    with open(f'.tune/pilot/{label}.jsonl') as lines:
        for line in lines:
            checks += json.loads(line).get('checks', [])
if not checks:
    sys.exit('no checked lines: play the batch with audit=4')


def row(name, found):
    means = [sum(c['gains']) / len(c['gains']) for c in found]
    n = len(means)
    mean = sum(means) / n
    error = math.sqrt(sum((m - mean) ** 2 for m in means) / max(1, n - 1) / n)
    claimed = sum(c['claimed'] for c in found) / n
    print(f'{name[:52]:52} {n:4} lines  claimed {100 * claimed:5.1f}  really {100 * mean:+6.1f} ± {100 * error:4.1f}')
    return n, mean, error


def kinds(moves):
    """(Where it is aimed is left out: too few lines of each.)"""
    return {re.sub(r' (active|\d+)$', '', move) for move in moves}


row('all', checks)
bad = []
for title, of in (
    ('played, where the plan did not', lambda c: kinds(c['moves']) - kinds(c['instead'])),
    ('left out, where the plan played it', lambda c: kinds(c['instead']) - kinds(c['moves'])),
):
    print(f'-- {title}')
    groups = collections.defaultdict(list)
    for check in checks:
        for kind in of(check):
            groups[kind].append(check)
    for kind, found in sorted(groups.items(), key=lambda g: -len(g[1])):
        if len(found) < 8:
            continue
        n, mean, error = row(kind, found)
        if n >= 20 and mean < -2.5 * error:
            bad.append(f'{kind} ({title})')
if bad:
    print('CLEARLY LOSES: ' + '; '.join(bad))
    sys.exit(3)
