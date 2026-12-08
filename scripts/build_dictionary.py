"""Convert official JMdict XML gzip to an attributed local spelling JSON.
Usage: python3 scripts/build_dictionary.py /path/to/JMdict_e.gz
Refresh the official input regularly before publishing; no invented spellings.
"""
import argparse, gzip, hashlib, json, sys, unicodedata, xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
root=Path(__file__).resolve().parent.parent
parser=argparse.ArgumentParser();parser.add_argument('source',type=Path);parser.add_argument('--names',type=Path);parser.add_argument('--supplement',type=Path);args=parser.parse_args()
source=args.source; words=set(); entries=0
with gzip.open(source,'rb') as stream:
    for _,entry in ET.iterparse(stream,events=('end',)):
        if entry.tag!='entry': continue
        entries+=1
        for element in [*entry.findall('k_ele/keb'),*entry.findall('r_ele/reb')]:
            word=unicodedata.normalize('NFKC',element.text or '')
            if len(word)>=1 and all(unicodedata.category(c)[0] in 'LM' or c in 'ー々〆' for c in word) and not any('LATIN' in unicodedata.name(c,'') for c in word):
                words.add(word)
        entry.clear()
metadata={'source':'https://www.edrdg.org/pub/Nihongo/JMdict_e.gz','project':'https://www.edrdg.org/jmdict/j_jmdict.html','copyright':'JMdict © Electronic Dictionary Research and Development Group','license':'CC-BY-SA-4.0','licenseURL':'https://www.edrdg.org/edrdg/licence.html','builtUTC':datetime.now(timezone.utc).isoformat(),'sourceSHA256':hashlib.sha256(source.read_bytes()).hexdigest(),'entries':entries,'spellings':len(words),'conversion':'Exact keb/reb spellings, NFKC, minimum 2 characters, Japanese letter/mark forms only; deduplicated. No synthetic kana conversions.'}
base=set(words)
if args.supplement:
    extra=json.loads(args.supplement.read_text())
    words.update(unicodedata.normalize('NFKC',w) for w in extra['words'] if isinstance(w,str) and w)
    metadata['supplement']={'source':extra.get('source_url'),'sourceSHA256':extra.get('source_sha256'),'fileSHA256':hashlib.sha256(args.supplement.read_bytes()).hexdigest(),'suppliedSpellings':len(extra['words']),'addedAfterNormalization':len(words-base)}
if args.names:
    before=set(words); matched=0
    with gzip.open(args.names,'rb') as stream:
        for _,entry in ET.iterparse(stream,events=('end',)):
            if entry.tag!='entry':continue
            types={n.text for n in entry.findall('trans/name_type')}
            if types and types <= {'place name','railway station'}:
                matched+=1
                for element in [*entry.findall('k_ele/keb'),*entry.findall('r_ele/reb')]:
                    word=unicodedata.normalize('NFKC',element.text or '')
                    if len(word)>=2 and all(unicodedata.category(c)[0] in 'LM' or c in 'ー々〆' for c in word) and not any('LATIN' in unicodedata.name(c,'') for c in word):words.add(word)
            entry.clear()
    metadata['namedEntities']={'source':'https://www.edrdg.org/pub/Nihongo/JMnedict.xml.gz','documentation':'https://www.edrdg.org/enamdict/enamdict_doc.html','sourceSHA256':hashlib.sha256(args.names.read_bytes()).hexdigest(),'categories':['place name','railway station'],'entries':matched,'addedSpellings':len(words-before),'license':'CC-BY-SA-4.0'}
metadata['spellings']=len(words)
metadata['playableSpellings']=len(base)
metadata['playableScoreSpellings']=sum(len(w)>=2 for w in base)
metadata['playablePolicy']='Only exact JMdict written forms/readings. JMnedict and user-supplied supplemental forms are archived but excluded from generation and scoring.'
metadata['scoreEligibleSpellings']=sum(len(w)>=2 for w in words)
metadata['oneCharacterSpellings']=sum(len(w)==1 for w in words)
metadata['conversion']='JMdict written forms/readings and optional supplied JSON, NFKC and deduplicated. JMnedict restricted to place names and railway stations; personal-name categories excluded. No synthetic words. Scoring minimum remains 2.'
(root/'assets/jmdict-words.json').write_text(json.dumps(sorted(words),ensure_ascii=False,separators=(',',':'))+'\n')
(root/'assets/jmdict-data.js').write_text('// JMdict / JMnedict / EDRDG · CC BY-SA 4.0. See licenses/JMdict-licence.html\nexport default '+json.dumps(sorted(base),ensure_ascii=False,separators=(',',':'))+';\n')
(root/'assets/jmdict-metadata.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(metadata,ensure_ascii=False,indent=2))
