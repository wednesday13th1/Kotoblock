import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,writeFileSync,rmSync,symlinkSync,unlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const root=resolve(import.meta.dirname,'..');
test('release allowlist excludes credentials, backend scripts, tests and SQL even when present',()=>{
  const dir=mkdtempSync(join(tmpdir(),'kotoblock-release-'));
  try {
    const source=join(dir,'source');cpSync(root,source,{recursive:true});
    for(const name of ['unexpected.php','dump.sql','.env'])writeFileSync(join(source,name),'test-only canary');
    const output=join(dir,'public.zip');
    const build=spawnSync('python3',[join(root,'scripts/package.py'),'--source',source,'--output',output],{encoding:'utf8'});
    assert.equal(build.status,0,build.stderr);
    const inspect=spawnSync('python3',['-c','import json,sys,zipfile;print(json.dumps(zipfile.ZipFile(sys.argv[1]).namelist()))',output],{encoding:'utf8'});
    assert.equal(inspect.status,0,inspect.stderr);const files=JSON.parse(inspect.stdout);
    assert.ok(files.includes('.htaccess'));assert.ok(files.includes('words.js'));assert.equal(files.length,24);
    assert.ok(!files.some(name=>/tests\/|scripts\/|\.env$|\.php$|\.sql$|package\.json$/.test(name)));
    unlinkSync(join(source,'assets/icon.svg'));symlinkSync(join(source,'.env'),join(source,'assets/icon.svg'));
    const unsafe=spawnSync('python3',[join(root,'scripts/package.py'),'--source',source,'--output',join(dir,'unsafe.zip')],{encoding:'utf8'});
    assert.notEqual(unsafe.status,0);assert.match(unsafe.stderr,/Symlink/);
  } finally {rmSync(dir,{recursive:true,force:true});}
});
