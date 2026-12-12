import assert from 'node:assert/strict';
import {seedWords,matches} from "../worker/moderation.js";
assert.equal(new Set(seedWords.map(w=>w.lang)).size,12);
assert.equal(new Set(seedWords.map(w=>w.lang+'|'+w.term)).size,seedWords.length);
for(const w of seedWords){assert(matches(w.term),w.term);assert(matches(Array.from(w.term).join(' . ')),w.term)}
for(const t of ['ＫＩＬＬ  YOURSELF','K-i-l-l yoursElf!', 'ｻｯｻﾄ死ね','死 \u200b ね！','k\u200dill yourself','nerve pain; kill yourself!','지금 너나 꺼져','Je vais TUER toute ta famille'])assert(matches(t),t);
for(const t of ['一人で禁煙…必死ね。','まだ死ねない。支えてほしい。','담뱃불이 꺼져서 다행이다','Reduce smoking and upskill yourself.','Quitting smoking is hard. Can anyone help?', '¿Puedo hablar aquí sobre mi ansiedad?', 'Je suis en sevrage. Je cherche du soutien.', 'Wie gehe ich mit Entzug um?', 'Tôi lo lắng khi cai thuốc.', 'ช่วงเลิกบุหรี่รู้สึกกังวล', '想請教戒菸時如何面對壓力。', '体調の相談をしたい',''])assert(!matches(t),t);
assert(!matches('kill yourself',[{term:'kill yourself',enabled:false}]));
assert(!matches('kill yourself',[{term:'kill yourself',enabled:0}]));
assert(matches('A fixed blocked phrase is here.',[{term:'fixed blocked phrase',enabled:true}]));
assert(!matches('sample',['','!!!!']));
console.log('Verified '+seedWords.length+' seeds in 12 languages, case/normalization/evasion, disabled rules, 12 benign samples.');
