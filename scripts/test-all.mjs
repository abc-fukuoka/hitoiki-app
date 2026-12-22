import {readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url));
const files=readdirSync(join(root,'tests')).filter(f=>/\.(cjs|mjs)$/.test(f)).sort();
let failed=0;
for(const f of files){
 console.log('\n=== '+f+' ===');
 const r=spawnSync(process.execPath,[join(root,'tests',f)],{cwd:root,stdio:'inherit'});
 if(r.status!==0){failed++;console.error('FAIL '+f)}
}
console.log((files.length-failed)+'/'+files.length+' test files passed');
process.exitCode=failed?1:0;
