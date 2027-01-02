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
intent=(root/'App/AskXTIntent.swift').read_text()
assert 'AppIntent' not in '\n'.join(p.read_text() for p in root.joinpath('App').glob('*.swift') if p.name!='AskXTIntent.swift')
assert 'openAppWhenRun: Bool { false }' in intent and 'IntentModes { .background }' in intent
assert '.requiresAuthentication' in intent and 'AppShortcutsProvider' in intent
# Siri receives the original transcript in value and visual result;
# the fallback dialog is speech-cleaned. Cancelled results remain empty.
assert '& ReturnsValue<String> & ShowsSnippetView' in intent
completed=intent.split('case .completed(let transcript):',1)[1].split('case .needsConnection:',1)[0]
assert 'value=transcript' in completed and 'completedTranscript=transcript' in completed
assert 'SpeechPlanner.cleaned(transcript,language:SpeechPlanner.language(transcript))' in completed
assert 'IntentDialog(full:' in completed and 'supporting:' in completed
assert 'var completedTranscript:String? = nil' in intent
assert 'try Task.checkCancellation()\n        return .result(value:value,dialog:dialog,view:XTNativeSiriTranscript(transcript:completedTranscript))' in intent
assert 'Text(verbatim:transcript)' in intent and 'if let transcript {' in intent
info=plistlib.loads((root/'App/Info.plist').read_bytes())
assert info['CFBundleDisplayName']=='XT'
assert info['INAlternativeAppNames']==[{'INAlternativeAppName':'星语'}]
assert 'static func refreshRegistration()' in intent and 'updateAppShortcutParameters()' in intent
assert 'XTShortcuts.refreshRegistration()' in (root/'App/SolarDialogueApp.swift').read_text()
assert 'static var title: LocalizedStringResource = "问问星语"' in intent
assert 'shortTitle: "问问星语"' in intent
for forbidden in ('HistoryStore','AVSpeechSynthesizer','UIApplication','Credentials.save','print('):
 assert forbidden not in intent+(root/'Core/VoiceQuestion.swift').read_text(), forbidden
for lang in ['zh-Hans','zh-Hant','en']:
 path=f'{lang}.lproj/AppShortcuts.strings'
 assert path in project
 lines=(root/'App'/path).read_text().splitlines()
 token='$'+'{applicationName}'
 localized={'zh-Hans':f'问问{token}','zh-Hant':f'問問{token}','en':f'Ask {token} a question'}[lang]
 assert lines == [f'"问问{token}" = "{localized}";']
 assert r'phrases: ["问问\(.applicationName)"]' in intent
assert 'saveSiri(' not in '\n'.join(p.read_text() for p in swift)
assert '/api/siri' not in '\n'.join(p.read_text() for p in swift)
assert 'dialogue-endpoint-v2' in (root/'Core/Credentials.swift').read_text()
assert 'siri-endpoint-v1' not in (root/'Core/Credentials.swift').read_text()
# The former global WebKit prohibition is narrowed to the independent workbench browser.
# Ordinary XT chat, credentials, transport and Siri remain native.
for p in swift:
 if p.name != 'WorkbenchBrowserController.swift':
  assert 'WKWebView' not in p.read_text(),p
assert 'import WebKit' in (root/'App/WorkbenchBrowserController.swift').read_text()
assert '.nonPersistent()' in (root/'App/WorkbenchBrowserController.swift').read_text()
assert 'SIRI_ACCESS_TOKEN=' not in '\n'.join(p.read_text() for p in swift)
# System-only speech: the application must not download or link either
# retired custom model/runtime and must not ship prerecorded voice samples.
for forbidden in ("BreezeVoiceBridge", "KokoroVoiceEngine", "OfflineSynthesis", "OfflineVoiceStore", "onnxruntime", "sherpa-onnx", "CoreML", "VoiceSamples", "VoiceLicenses", "SWIFT_OBJC_BRIDGING_HEADER"):
 assert forbidden not in project,forbidden
assert not (root/'Native').exists() or not list((root/'Native').glob('*'))
assert not (root/'App/VoiceSamples').exists()
speech=(root/'App/Speech.swift').read_text()
assert 'AVSpeechSynthesizer' in speech and 'URLSession' not in speech
assert 'huggingface.co' not in speech
assert 'AVSpeechSynthesisVoice' in speech
print(f'Validated {len(swift)} Swift file references, project scheme, plist/privacy, assets and basic secret checks.')
