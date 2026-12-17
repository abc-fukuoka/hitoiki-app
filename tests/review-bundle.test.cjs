const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const root=process.env.REVIEW_SOURCE?path.dirname(process.env.REVIEW_SOURCE):path.join(__dirname,'..');
function files(dir,prefix=''){
 return fs.readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?files(path.join(dir,x.name),prefix+x.name+'/'):[prefix+x.name]);
}
test('release bundle rebuild removes stale data and excludes trial/development assets',()=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'hitoiki-bundle-review-'));
 try{
  fs.cpSync(path.join(root,'public'),path.join(temp,'public'),{recursive:true});
  fs.mkdirSync(path.join(temp,'scripts'));fs.copyFileSync(path.join(root,'scripts/build-bundle.sh'),path.join(temp,'scripts/build-bundle.sh'));
  fs.mkdirSync(path.join(temp,'native/web'),{recursive:true});
  for(const name of ['old-records.json','trial.js','unexpected.txt'])fs.writeFileSync(path.join(temp,'native/web',name),'synthetic test data');
  execFileSync('bash',['scripts/build-bundle.sh'],{cwd:temp});
  const out=path.join(temp,'native/web'),first=files(out).sort();
  for(const name of ['old-records.json','trial.js','unexpected.txt','community.js','offline.js','trial.css','coin.png','gift.png','valley.png'])assert.ok(!first.includes(name),name);
  const html=fs.readFileSync(path.join(out,'index.html'),'utf8');
  for(const [,asset] of html.matchAll(/(?:src|href)="\/([^"?]+)"/g))assert.ok(fs.existsSync(path.join(out,asset)),asset);
  assert.ok(first.includes('vendor/html2canvas.js'));assert.ok(first.includes('vendor/html2canvas.LICENSE'));
  const runtime=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(out,'scene-names.js'),'utf8'),runtime);
  const sceneNames=vm.runInContext('sceneNames',runtime);
  assert.equal(sceneNames.length,175);assert.equal(first.filter(x=>x.startsWith('scenes/')).length,700);
  assert.equal(first.filter(x=>x.startsWith('awards/')).length,22);
  fs.writeFileSync(path.join(out,'again-old-records.json'),'test data');
  execFileSync('bash',['scripts/build-bundle.sh'],{cwd:temp});
  assert.deepEqual(files(out).sort(),first);
 }finally{fs.rmSync(temp,{recursive:true,force:true})}
});
