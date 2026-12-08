"""Import a supplied, licensed filtered JSON list for generation AND word scoring.
Usage: python3 scripts/import_dictionary.py DICTIONARY.json LICENSE.txt
The large historical archive is kept; only the playable set is replaced.
"""
import argparse,hashlib,json,shutil,unicodedata
from datetime import datetime,timezone
from pathlib import Path
parser=argparse.ArgumentParser();parser.add_argument('dictionary',type=Path);parser.add_argument('license',type=Path);args=parser.parse_args()
root=Path(__file__).resolve().parent.parent
raw=args.dictionary.read_bytes();data=json.loads(raw)
if not isinstance(data,list) or not all(isinstance(w,str) and w for w in data):raise ValueError('Expected a nonempty-string word list')
license_text=args.license.read_text()
if 'CC BY-SA 4.0' not in license_text or 'JMdict' not in license_text:raise ValueError('Review the dictionary licence before importing this source')
words=sorted({unicodedata.normalize('NFKC',w) for w in data})
metadata_path=root/'assets/jmdict-metadata.json';metadata=json.loads(metadata_path.read_text())
if 'sourceSHA256' in metadata:metadata['archiveSourceSHA256']=metadata.pop('sourceSHA256')
metadata.update({'builtUTC':datetime.now(timezone.utc).isoformat(),'playableSpellings':len(words),'playableScoreSpellings':sum(len(w)>=2 for w in words),'playableInputSpellings':sum(1<=len(w)<=8 for w in words),'playablePolicy':'Supplied filtered JMdict list only, normalized NFKC. Exact matches required for input and scoring. Archive/JMnedict entries excluded.','filteredDictionary':{'file':'japanese_dictionary.json','fileSHA256':hashlib.sha256(raw).hexdigest(),'licenseFile':'japanese_dictionary_LICENSE.txt','licenseSHA256':hashlib.sha256(args.license.read_bytes()).hexdigest(),'suppliedSpellings':len(data),'providedSourceSnapshot':'2026-12-08','normalization':'NFKC at import; source supplied as NFC'}})
(root/'assets/jmdict-data.js').write_text('// Filtered JMdict / EDRDG · CC BY-SA 4.0. See licenses/japanese_dictionary_LICENSE.txt\nexport default '+json.dumps(words,ensure_ascii=False,separators=(',',':'))+';\n')
shutil.copyfile(args.dictionary,root/'assets/japanese_dictionary.json')
shutil.copyfile(args.license,root/'licenses/japanese_dictionary_LICENSE.txt')
metadata_path.write_text(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n')
print('Playable:',len(words),'scoring:',metadata['playableScoreSpellings'],'input 1–8:',metadata['playableInputSpellings'])
