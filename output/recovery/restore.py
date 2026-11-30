"""Promote recovered application sources after checking the original checkout."""
from pathlib import Path
import io
import json
import subprocess
import zipfile

root = Path.cwd().resolve()
source = root / 'output/recovery/reconstructed-v3'
report = json.loads((root / 'output/recovery/replay-report.json').read_text(encoding='utf-8'))
archive = zipfile.ZipFile(io.BytesIO(subprocess.check_output([
    'git', 'archive', '--format=zip', 'becc36b3', 'src', 'server'
])))
saved_files = {
    'src/components/DashboardShell.css',
    'src/components/mobile/mobile.css',
    'src/components/ActivityChart.css',
    'server/services/ProfileUpdateService.js',
    'server/services/ProfileUpdateWorkflow.js',
    'server/repositories/ProfileUpdateRepository.js',
    'server/routes/profileUpdateRoutes.test.js'
}
assert subprocess.check_output(['git', 'branch', '--show-current'], text=True).strip() == 'codex/recover-conversation-version'
assert subprocess.check_output(['git', 'diff', '--name-only'], text=True).strip() == ''
restored = []
for name in report['files']:
    recovered = source / name
    if not recovered.exists():
        continue
    data = archive.read(name) if name in saved_files else recovered.read_bytes()
    if name == 'src/components/DashboardShell.css':
        # The later saved branch hid the page title and added experimental tooltips.
        # Retain this conversation's visible title with the recovered loading/motion styles.
        start = data.index(b'.dashboard-page-title {')
        end = data.index(b'.sidebar-footer {', start)
        original = recovered.read_bytes()
        title = original[original.index(b'.dashboard-page-title {'):original.index(b'.sidebar-footer {')]
        data = data[:start] + title + data[end:]
    target = (root / name).resolve()
    assert target.is_relative_to(root) and not name.startswith(('.git/', '.env'))
    if target.exists() and target.read_bytes() == data:
        continue
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    restored.append(name)
(root / 'output/recovery/restored-files.json').write_text(json.dumps(restored, indent=2), encoding='utf-8')
print(f'Restored {len(restored)} application, test and migration files.')
