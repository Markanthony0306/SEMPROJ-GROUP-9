"""Rebuild this conversation's edits in scratch without running historical shell commands."""
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

root = Path.cwd().resolve()
scratch = root / 'output' / 'recovery' / 'reconstructed-v3'
scratch.mkdir(parents=True, exist_ok=True)
engine = Path('C:/Program Files/WindowsApps/OpenAI.Codex_26.1120.6357.0_x64__2p2nqsd0c76g0/app/resources/codex.exe')
patches = json.loads((root / 'output/recovery/patches.json').read_text(encoding='utf-8'))
allowed = ('src/', 'server/', 'scripts/', 'shared/', 'docs/', 'supabase/', 'hardware/')
initialized = set()
failures = []
applied = 0

def relative_path(value):
    normalized = value.replace('\\', '/')
    prefix = root.as_posix() + '/'
    if normalized.lower().startswith(prefix.lower()):
        normalized = normalized[len(prefix):]
    if ':' in normalized or normalized.startswith('/') or '..' in normalized.split('/'):
        raise ValueError('Path outside recovery scope: ' + value)
    if not normalized.startswith(allowed):
        raise ValueError('Unrelated recovery path: ' + value)
    return normalized

groups = {}
for index, record in enumerate(patches):
    blocks = re.split(r'(?=^\*\*\* (?:Update File|Add File|Delete File): )', record['patch'], flags=re.M)[1:]
    for block in blocks:
        original = block.splitlines()[0].split(': ', 1)[1]
        try:
            relative = relative_path(original)
        except ValueError:
            continue
        block = block.removesuffix('*** End Patch').rstrip('\n')
        patch = '*** Begin Patch\n' + block + '\n*** End Patch'
        groups.setdefault(relative, []).append((index, record['timestamp'], original, patch))

def replay_file(item):
    relative, history = item
    target = (scratch / relative).resolve()
    assert target.is_relative_to(scratch)
    baseline = subprocess.run(['git', 'show', 'd38c24f3:' + relative], capture_output=True)
    if baseline.returncode == 0:
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(baseline.stdout)
    errors = []
    count = 0
    for index, timestamp, original, patch in history:
        patch = patch.replace(': ' + original + '\n', ': ' + target.as_posix() + '\n')
        result = subprocess.run([str(engine), '--codex-run-as-apply-patch', patch],
                                cwd=scratch, capture_output=True, text=True, encoding='utf-8')
        if result.returncode:
            errors.append({'index': index, 'timestamp': timestamp, 'paths': [relative],
                           'message': (result.stdout + result.stderr)[:1600]})
        else:
            count += 1
    return count, errors

with ThreadPoolExecutor(max_workers=6) as pool:
    for count, errors in pool.map(replay_file, groups.items()):
        applied += count
        failures.extend(errors)
initialized = set(groups)

report = { 'applied': applied, 'files': sorted(initialized), 'failures': failures }
(root / 'output/recovery/replay-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(f'Applied {applied} historical patches across {len(initialized)} files in scratch. {len(failures)} patches need inspection.')
for failure in failures:
    print(failure['index'], failure['timestamp'], ', '.join(failure['paths']), failure['message'][:230])
