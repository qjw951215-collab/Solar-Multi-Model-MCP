#!/usr/bin/env python3
from pathlib import Path
import plistlib,json,re,xml.etree.ElementTree as ET
root=Path(__file__).resolve().parent.parent
swift=[*root.joinpath('App').glob('*.swift'),*root.joinpath('Core').glob('*.swift'),*root.joinpath('UITests').glob('*.swift')]
project=(root/'SolarDialogue.xcodeproj/project.pbxproj').read_text()
for p in swift:
 assert f'path = "{p.name}"' in project,p
 text=p.read_text()
 assert '||!' not in text and '&&!' not in text,p
 assert not re.search(r'Bearer [a-fA-F0-9]{64}',text),p
 assert not re.search(r'https://[\w.-]+\.workers\.dev',text),p
for path in [root/'App/Info.plist',root/'App/PrivacyInfo.xcprivacy']:
 plistlib.loads(path.read_bytes())
for path in root.joinpath('App/Assets.xcassets').rglob('Contents.json'):json.loads(path.read_text())
ET.parse(root/'SolarDialogue.xcodeproj/xcshareddata/xcschemes/SolarDialogue.xcscheme')
assert 'AppIntent' not in '\n'.join(p.read_text() for p in root.joinpath('App').glob('*.swift'))
assert 'saveSiri(' not in '\n'.join(p.read_text() for p in swift)
assert '/api/siri' not in '\n'.join(p.read_text() for p in swift)
assert 'dialogue-endpoint-v1' in (root/'Core/Credentials.swift').read_text()
assert 'siri-endpoint-v1' not in (root/'Core/Credentials.swift').read_text()
assert 'WKWebView' not in '\n'.join(p.read_text() for p in swift)
assert 'SIRI_ACCESS_TOKEN=' not in '\n'.join(p.read_text() for p in swift)
print(f'Validated {len(swift)} Swift file references, project scheme, plist/privacy, assets and basic secret checks.')
