import {extractOwnerCorrection,bindOwnerCorrection} from '../docs/zeref-brain/live-learning.mjs';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
function stable(value){if(value===null||typeof value!=='object')return JSON.stringify(value);if(Array.isArray(value))return '['+value.map(stable).join(',')+']';return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';}
const rows=[];let head='0'.repeat(64);const provenance={training_steps:59504,checkpoint_sha256:'3061a7357d7016e10946e84321b0078495bcdd315ca8885bd61445fdb448bc37'};
function append(type,content,metadata){const event={schema:'zeref-memory-event-v1',identity:'bb-deada969',sequence:rows.length+1,previousHash:head,timestamp:'2026-12-30T02:10:00Z',type,content:stable(content),metadata};head=createHash('sha256').update(stable(event)).digest('hex');const record={...event,hash:head};rows.push(record);return record;}
for(const prompt of ['When I say Favorite color, please say Blue','When I say greeting, say Hello Zeref.','Heya means Hello','Please say Thank you','When I say sky, say Bright','When I say star, say 🐈']){
 const turn=append('zeref_turn',{prompt,response:'native fixture'},{source:'zeref_pinned_brain',trainingStatus:'experience_record',checkpointStep:provenance.training_steps,checkpointSha256:provenance.checkpoint_sha256});
 const correction=extractOwnerCorrection(prompt), linked=bindOwnerCorrection(correction,turn,provenance);
 if(!linked)throw Error('link absent');append('correction_lesson',linked.content,linked.metadata);
}
fs.writeFileSync(process.argv[2] || 'owner-linked-fixture.jsonl',[stable({schema:'zeref-git-memory-bundle-v1',identity:'bb-deada969',head,eventCount:rows.length}),...rows.map(stable)].join('\n')+'\n');
