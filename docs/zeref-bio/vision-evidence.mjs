// One-shot category evidence, distinct from the trained cond62 contract.
// No raw pixels, identities, storage, network or teacher access.
export const VISION_QUESTION='What object did the camera estimate?';
export const VISION_SOURCE='ESTIMATE local object classifier';
export function validateSelectedVision(value, now=Date.now()) {
 if(!value||value.selected!==true||value.schema!=='cst-local-vision-estimate/v1'||
    value.source!=='camera_classifier'||value.label!=='ESTIMATE'||
    value.engine!=='EfficientNet-Lite0/ImageNet (MediaPipe 0.10.21)'||
    typeof value.category!=='string'||value.category.length>96||
    !/^[\p{L}\p{N} ,.'()/-]+$/u.test(value.category)||!value.category.trim()||
    !Number.isFinite(value.confidence)||value.confidence<.32||value.confidence>1||
    !Number.isSafeInteger(value.atMs)||!Number.isSafeInteger(now)||
    now-value.atMs<0||now-value.atMs>15000) return null;
 return Object.freeze({category:value.category.trim(),confidence:value.confidence,atMs:value.atMs});
}
export function selectedVisionGrounding(value,text,now=Date.now()){
 if(text!==VISION_QUESTION)return null;
 const v=validateSelectedVision(value,now);
 if(!v)return null;
 return {source:VISION_SOURCE,fact:'ESTIMATE camera classifier category: '+v.category+'. This is an uncertain local category estimate, not verified object or person identification.'};
}
