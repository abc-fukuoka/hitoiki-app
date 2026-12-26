const fs=require('fs'),assert=require('assert');
const css=fs.readFileSync('public/app.css','utf8');
const html=fs.readFileSync('public/index.html','utf8');
assert(/input,select,textarea \{[^}]*font-size:16px/.test(css),'all inputs 16px');
assert(/maximum-scale=1/.test(html)&&/user-scalable=no/.test(html),'viewport no zoom');
const community=fs.readFileSync('public/community.js','utf8');
assert(/\.ht-board-dialog input[^{]*\{[^}]*font-size:16px/.test(community),'board inputs 16px');
console.log('input zoom ok');
