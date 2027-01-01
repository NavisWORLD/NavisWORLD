import assert from 'node:assert/strict';
import {coachingCard,wantsCameraLesson,mountCoachingCard} from '../docs/zeref-brain/teacher-coaching.mjs';
const teacher={status:'candidate',candidate:{label:'TEACHER_NOT_BEAST_VOICE',trainingStatus:'candidate_not_trained',candidate:'A sample clue <img src=x>.'}};
assert.equal(wantsCameraLesson('But what do you see use your eyes'),true);
assert.equal(wantsCameraLesson('Do you see me'),true);
assert.equal(wantsCameraLesson('Write me a song'),false);
assert.equal(coachingCard({question:'What color is my shirt?'}).camera,true);
assert.equal(coachingCard({question:'What is fruit?',teacher,kept:true}).title,'Teacher clue · used in native prompt');
assert.equal(coachingCard({question:'hello',teacher:{...teacher,status:'revoked'}}),null);
assert.equal(coachingCard({question:'hello',teacher:{...teacher,candidate:{...teacher.candidate,sensorContextPrivate:true}}}),null);
const vision={schema:'zeref-teacher-one-frame/v1',label:'ESTIMATE',source:'TEACHER_NOT_BEAST_VOICE',model:'@cf/google/gemma-4-26b-a4b-it',description:'Example shape looks red.'};
assert.equal(coachingCard({question:'What do you see?',vision}).camera,false);
assert.equal(coachingCard({question:'What do you see?',vision}).clue,vision.description);
class Elem{constructor(tag){this.tag=tag;this.children=[];this.attrs={};}append(...nodes){this.children.push(...nodes);}setAttribute(k,v){this.attrs[k]=v;}set innerHTML(_){throw Error('never use HTML from teacher');}}
const root=new Elem('div');const doc={createElement:tag=>new Elem(tag)};
const result=mountCoachingCard(doc,root,{question:'What do you see?',teacher,kept:true});
assert.equal(result.open,true);assert.equal(root.children.length,1);const body=result.children[1];assert.equal(body.children[0].textContent,teacher.candidate.candidate);assert.equal(body.children.at(-1).attrs['data-permissions-open'],'');assert.equal(body.children.at(-1).type,'button');
assert.equal(mountCoachingCard(doc,root,{question:'Hello'}),null);
console.log('Teacher coaching: source distinction, evidence limits, explicit permission shortcut, safe text only');
