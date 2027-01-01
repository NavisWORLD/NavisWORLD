// Current-turn coaching only. Never a speaker, training row, sensor request, or cloud call.
const clean=(s,limit)=>typeof s==='string'?s.trim().slice(0,limit):'';
export function wantsCameraLesson(value){
  const q=clean(value,300).toLowerCase();
  return /\b(?:what (?:do|can|could|are) you (?:see|seeing|looking at)|do you see|can you see|use your eyes|describe (?:what you see|the (?:room|scene|view|picture|image|camera view)|my (?:shirt|clothes|outfit))|(?:look at me|see me|see through the camera)|what (?:am i|is (?:he|she)) wearing|what (?:color|colour) (?:is|are) (?:my|the) (?:shirt|clothes|outfit))\b/.test(q);
}
export function coachingCard({question,teacher,vision,localVision=false,kept=false}={}){
  const candidate=teacher?.candidate;
  const valid=candidate?.label==='TEACHER_NOT_BEAST_VOICE'&&candidate.trainingStatus==='candidate_not_trained'&&teacher?.status==='candidate';
  const selected=vision?.schema==='zeref-teacher-one-frame/v1'&&vision.label==='ESTIMATE'&&vision.source==='TEACHER_NOT_BEAST_VOICE'&&vision.model==='@cf/google/gemma-4-26b-a4b-it'&&clean(vision.description,600);
  const camera=wantsCameraLesson(question)&&!selected&&!localVision;
  const clue=selected?clean(vision.description,600):valid&&candidate.sensorContextPrivate!==true?clean(candidate.candidate,900):'';
  if(!camera&&!clue)return null;
  return {
    title:selected?(vision.liveSession?'Live camera teacher estimate · not Zeref speech':'Camera teacher estimate · not Zeref speech'):clue?'Teacher answer · '+(kept?'used in native prompt':'prompt use unconfirmed'):'Teach Zeref what the camera sees',
    clue,
    source:selected?(vision.liveSession?'Fresh private live-session frame · estimated objects and colors, not identification.':'Selected private frame · estimated objects and colors, not identification.'):clue?'Cloud teacher help, not Zeref speech. Zeref receives this as teaching context; saved context is not proof of weight learning.':'',
    camera,
    cameraHint:camera?'Camera and microphone badges are numeric signals, not an image description. To teach objects or colors, open Permissions, choose Teach with cloud vision, preview one frame and explicitly send it, or separately start a bounded live vision session.':null
  };
}
export function mountCoachingCard(document,bubble,input){
  const card=coachingCard(input);
  if(!card)return null;
  const section=document.createElement('details');
  section.className='receipt-details zeref-teacher-coaching';
  const label=document.createElement('summary');label.textContent=card.title;section.append(label);
  const body=document.createElement('div');body.className='receipt';
  if(card.clue){const clue=document.createElement('p');clue.textContent=card.clue;body.append(clue);}
  if(card.source){const source=document.createElement('p');source.textContent=card.source;body.append(source);}
  if(card.camera){const hint=document.createElement('p');hint.textContent=card.cameraHint;body.append(hint);
    const button=document.createElement('button');button.type='button';button.textContent='Open camera teaching';button.setAttribute('data-permissions-open','');body.append(button);}
  section.append(body);bubble.append(section);
  // Keep the native conversation clean. The teacher remains active;
  // this is only a presentation preference and never changes learning.
  section.open=false;
  return section;
}
