// ==UserScript==
// @name         Zeta Text Flip (iframe edition)
// @namespace    https://github.com/zdbookmarklet/Text-Flip
// @version      2.0.2
// @description  Top-page floating UI with a local iframe editing bridge.
// @match        https://zeta-ai.io/*
// @match        https://frame.pingpong.ai/*
// @run-at       document-idle
// @all-frames   true
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// ==/UserScript==

(() => {
'use strict';
const SETTINGS='zeta-rules-v2-settings', CHAR='zeta-text-flip-room-character-v1', POS='zeta-text-flip-position-v1';
const sharedStorage={
 getItem(key){const value=GM_getValue('ztf:data:'+key,null);return value===null?null:String(value);},
 setItem(key,value){GM_setValue('ztf:data:'+key,String(value));},
 removeItem(key){GM_setValue('ztf:data:'+key,null);}
};
const isFrame=location.hostname==='frame.pingpong.ai';
if(isFrame){
const ownedEditors=new WeakSet();function getEditor(){const candidates=[...document.querySelectorAll('section')].filter(s=>s.querySelector('button[aria-label="Save edit"]')&&s.querySelector('textarea'));if(candidates.length!==1)throw Error(candidates.length?'편집창이 여러 개입니다. 하나만 열어주세요.':'제타 말풍선의 편집창을 먼저 열어주세요.');const s=candidates[0],ta=s.querySelector('textarea'),save=s.querySelector('button[aria-label="Save edit"]');if(!ta||!save||!ta.isConnected||!save.isConnected)throw Error('편집창을 확인할 수 없습니다.');return {ta,save,cancel:s.querySelector('button[aria-label="Cancel editing"]')};}function visible(el){const r=el.getBoundingClientRect();const st=getComputedStyle(el);return r.width>0&&r.height>0&&st.display!=='none'&&st.visibility!=='hidden';}function sleep(ms){return new Promise(r=>setTimeout(r,ms));}async function ensureEditor(){try{return getEditor();}catch(e){if(!String(e.message).includes('먼저 열어주세요'))throw e;}const buttons=[...document.querySelectorAll('button[aria-label="Edit message"]')].filter(b=>b.isConnected&&visible(b)&&!b.disabled);if(!buttons.length)throw Error('편집 버튼을 찾지 못했습니다. 최신 말풍선이 화면에 보이도록 해주세요.');const triggers=[...document.querySelectorAll('.message-context-menu-trigger')].filter(visible);if(!triggers.length)throw Error('말풍선 구조를 확인할 수 없어 잘못된 메시지 수정을 방지했습니다.');const lastTrigger=triggers[triggers.length-1];const lastButton=buttons[buttons.length-1];const rel=lastTrigger.compareDocumentPosition(lastButton);if(!(rel&Node.DOCUMENT_POSITION_FOLLOWING))throw Error('최신 말풍선과 편집 버튼의 순서를 확인할 수 없습니다.');lastButton.click();for(let i=0;i<16;i++){await sleep(100);try{const editor=getEditor();await sleep(180);const current=getEditor();ownedEditors.add(current.ta);return current;}catch(e){if(!String(e.message).includes('먼저 열어주세요'))throw e;}}throw Error('편집 버튼을 눌렀지만 편집창이 열리지 않았습니다.');}function update(ta,v){const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')?.set;if(!setter)throw Error('입력창 변경 기능을 찾지 못했습니다.');setter.call(ta,v);ta.dispatchEvent(new Event('input',{bubbles:true}));}function candidates(){const log=document.querySelector('[role="log"][aria-label="Chat messages"]');if(!log)return [];const names=new Set();for(const block of log.querySelectorAll('[id^="message-"]')){if(block.parentElement?.closest('[id^="message-"]'))continue;for(const el of block.querySelectorAll('span.caption1')){const n=el.textContent.trim();if(n&&n.length<=80&&!n.includes('\n'))names.add(n);}}return [...names];}
const ids=new WeakMap(), session=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);let seq=0,undo=null,working=false;
function editorId(ta){if(!ids.has(ta))ids.set(ta,session+':'+(++seq));return ids.get(ta);}
async function command(op,p){
 if(op==='names')return {names:candidates()};
 if(op==='open'){const e=await ensureEditor();return {id:editorId(e.ta),value:e.ta.value,owned:ownedEditors.has(e.ta),names:candidates()};}
 if(op==='undo'){if(!undo)throw Error('되돌릴 변경 사항이 없습니다.');const e=getEditor();if(e.ta!==undo.ta||e.ta.value!==undo.after)throw Error('편집창 또는 내용이 변경됐습니다.');update(e.ta,undo.before);undo=null;return {};}
 const e=getEditor();if(editorId(e.ta)!==p.id||e.ta.value!==p.before)throw Error('편집창 또는 내용이 변경됐습니다. 다시 시도하세요.');
 if(op==='cancel'){if(ownedEditors.has(e.ta)){if(!e.cancel||!e.cancel.isConnected||e.cancel.disabled)throw Error('취소 버튼을 확인할 수 없습니다. 저장하지 않았습니다.');e.cancel.click();ownedEditors.delete(e.ta);}return {};}
 if(op==='apply'){if(typeof p.after!=='string')throw Error('잘못된 변경 내용입니다.');if(p.after===p.before)return {unchanged:true};undo={ta:e.ta,before:p.before,after:p.after};update(e.ta,p.after);await sleep(80);if(e.ta.value!==p.after)throw Error('입력값 반영을 확인하지 못했습니다. 저장하지 않았습니다.');if(p.auto){const current=getEditor();if(current.ta!==e.ta||current.save.disabled||current.ta.value!==p.after)throw Error('저장 버튼 상태가 올바르지 않습니다. 수동으로 확인하세요.');current.save.click();}return {saved:!!p.auto};}
 throw Error('지원하지 않는 요청입니다.');
}
window.addEventListener('message',async e=>{
 if(e.origin!=='https://zeta-ai.io'||e.source!==window.parent)return;
 const m=e.data;if(!m||m.ztf!=='request-2'||typeof m.id!=='string'||!['names','open','apply','cancel','undo'].includes(m.op))return;
 const reply=(ok,data)=>e.source.postMessage({ztf:'response-2',id:m.id,ok,data},e.origin);
 if(working&&m.op!=='names'){reply(false,'다른 수정 작업이 진행 중입니다.');return;}
 const lock=m.op!=='names';if(lock)working=true;
 try{reply(true,await command(m.op,m.payload||{}));}catch(err){reply(false,String(err.message||err));}finally{if(lock)working=false;}
});

return;
}
if(window!==window.top)return;
for(const key of [SETTINGS,CHAR,POS]){if(sharedStorage.getItem(key)!==null)continue;try{const value=localStorage.getItem(key);if(value!==null)sharedStorage.setItem(key,value);}catch{}}

const pending=new Map();let requestSeq=0;
function chatFrame(){
 const frames=[...document.querySelectorAll('iframe')].filter(el=>{try{return new URL(el.src,location.href).hostname==='frame.pingpong.ai';}catch{return false;}});
 return frames.map(el=>({el,r:el.getBoundingClientRect()})).filter(({r})=>r.width>10&&r.height>10).sort((a,b)=>b.r.width*b.r.height-a.r.width*a.r.height)[0]?.el||null;
}
window.addEventListener('message',e=>{
 if(e.origin!=='https://frame.pingpong.ai')return;
 const m=e.data;if(!m||m.ztf!=='response-2')return;
 const p=pending.get(m.id);if(!p||e.source!==p.source)return;
 pending.delete(m.id);clearTimeout(p.timer);if(m.ok)p.resolve(m.data);else p.reject(Error(String(m.data)));
});
function frameCall(op,payload={},frame=chatFrame()){
 return new Promise((resolve,reject)=>{
  const source=frame?.contentWindow;if(!source){reject(Error('제타 채팅 iframe을 찾지 못했습니다.'));return;}
  const id=Date.now().toString(36)+'-'+(++requestSeq)+'-'+Math.random().toString(36).slice(2);
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('채팅 iframe 응답이 없습니다. 새로고침 후 다시 확인하세요.'));},5000);
  pending.set(id,{source,resolve,reject,timer});
  try{source.postMessage({ztf:'request-2',id,op,payload},'https://frame.pingpong.ai');}catch(e){clearTimeout(timer);pending.delete(id);reject(e);}
 });
}
let launched=false;
function launch(){if(launched||!document.body)return;launched=true;try{startTextFlip();}catch(e){launched=false;console.error('[Zeta Text Flip]',e);}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',launch,{once:true});else launch();

function startTextFlip(){
(()=>{'use strict';const ID='zeta-rules-v3',KEY='zeta-rules-v2-settings';const localStorage=sharedStorage;if(document.getElementById(ID))return;const ROOMKEY='zeta-text-flip-room-character-v1';const defaults={mode:'manual',rules:[],categories:[],categorySelections:{},deletionCleanup:{enabled:true,punctuation:true,brackets:true,spaces:true,mode:'safe'},format:{merge:false,spacing:'off',removeFirst:false,paragraphs:'keep',protectSpecial:false,attachDialogue:false,removeFirstSentence:false,dialoguePeriod:false,paragraphNarration:'separate'}};let state;try{const x=JSON.parse(localStorage.getItem(KEY)||'{}');state={mode:x.mode==='auto'?'auto':'manual',roomRules:x.roomRules&&typeof x.roomRules==='object'&&!Array.isArray(x.roomRules)?x.roomRules:{},roomPreferences:x.roomPreferences&&typeof x.roomPreferences==='object'&&!Array.isArray(x.roomPreferences)?x.roomPreferences:{},execution:x.execution&&typeof x.execution==='object'?x.execution:{},categories:Array.isArray(x.categories)?x.categories.filter(c=>c&&typeof c.name==='string'&&Array.isArray(c.rules)).map(c=>({id:String(c.id||Date.now()+Math.random()),name:c.name,rules:c.rules.filter(r=>r&&typeof r.find==='string').map(r=>({...r,on:r.on!==false}))})):[],categorySelections:x.categorySelections&&typeof x.categorySelections==='object'&&!Array.isArray(x.categorySelections)?x.categorySelections:{},deletionCleanup:{enabled:x.deletionCleanup?.enabled!==false,punctuation:x.deletionCleanup?.punctuation!==false,brackets:x.deletionCleanup?.brackets!==false,spaces:x.deletionCleanup?.spaces!==false,mode:x.deletionCleanup?.mode==='strong'?'strong':'safe'},format:{...x.format,merge:x.format?.merge===true,spacing:['off','attach','inline','single','double'].includes(x.format?.spacing)?x.format.spacing:'off',removeFirst:x.format?.removeFirst===true,paragraphs:['keep','2','3','all'].includes(x.format?.paragraphs)?x.format.paragraphs:'keep',protectSpecial:x.format?.protectSpecial===true,attachDialogue:x.format?.attachDialogue===true,removeFirstSentence:x.format?.removeFirstSentence===true,firstDelete:x.format?.firstDelete|| (x.format?.removeFirst?'narration':x.format?.removeFirstSentence?'sentence':'off'),lastDelete:x.format?.lastDelete||'off',dialoguePeriod:x.format?.dialoguePeriod===true,paragraphNarration:['merge','mergeAll'].includes(x.format?.paragraphNarration)?x.format.paragraphNarration:'separate',firstDeleteEnabled:x.format?.firstDeleteEnabled!==false,lastDeleteEnabled:x.format?.lastDeleteEnabled!==false,spacingEnabled:x.format?.spacingEnabled!==false,paragraphsEnabled:x.format?.paragraphsEnabled!==false,paragraphNarrationEnabled:x.format?.paragraphNarrationEnabled!==false},chat:x.chat&&typeof x.chat==='object'?x.chat:{},rules:Array.isArray(x.rules)?x.rules.filter(r=>r&&typeof r.find==='string').map(r=>({...r,id:r.id||String(Date.now()+Math.random()),find:r.find,repl:String(r.repl??''),scope:['all','narration','dialogue','narrationStart','narrationEnd','dialogueStart','dialogueEnd','narrationDelete','dialogueDelete','pairDelete','speakerDelete'].includes(r.scope)?r.scope:'all',word:!!r.word,whole:!!r.whole,match:['partial','exact','whole'].includes(r.match)?r.match:r.whole?'whole':r.word?'exact':'partial',on:r.on!==false})):[]};}catch{state=structuredClone(defaults);}if(!Array.isArray(state.categories))state.categories=[];if(!state.categorySelections||typeof state.categorySelections!=='object')state.categorySelections={};if(!state.roomRules||typeof state.roomRules!=='object')state.roomRules={};if(!state.roomPreferences||typeof state.roomPreferences!=='object'||Array.isArray(state.roomPreferences))state.roomPreferences={};const roomPreferences=()=>{const id=roomId();return id?(state.roomPreferences[id]||(state.roomPreferences[id]={})):null;};const scoped=(type)=>{const r=roomPreferences();return r&&r[type]&&typeof r[type]==='object'?r[type]:null;};const activeFormat=()=>scoped('format')||state.format;const execution=()=>{const id=roomId();const e=id&&state.execution[id]||state.execution.global||{};return {words:e.words!==false,format:e.format!==false,chat:e.chat!==false};};const saveExecution=(key,value)=>{const id=roomId();const k=id||'global';state.execution[k]={...execution(),[key]:value};persist();renderExecution();};const activeChat=()=>scoped('chat')||state.chat||{};function migrateChat(c={}){
 const modes=['keep','delete','character','narration','previous','next','selected'];
 const p=c.narrationPlacement;
 const narratorMode=modes.includes(c.narratorMode)?c.narratorMode:c.deleteNarrator===true?'delete':c.keepBubbles===true&&['previous','next','narration'].includes(p)?p:c.enabled===true&&c.narrator==='character'&&c.narratorMerge===true&&!c.keepBubbles?'selected':c.enabled===true&&c.narrator!=='keep'?(c.narrator==='narration'?'narration':'character'):'keep';
 const bubbleMode=['keep','merge','count'].includes(c.bubbleMode)?c.bubbleMode:c.splitEnabled===true?'count':c.merge===true&&!c.keepBubbles?'merge':'keep';
 return {...c,narratorMode,bubbleMode,pairMerge:c.pairMerge===true,splitCount:Math.min(10,Math.max(2,Math.floor(Number(c.splitCount)||3))),splitBalance:c.splitBalance===true};
}
function migrateFormat(f={}){
 const spacing=f.spacingEnabled===false?'off':f.spacing||'off';
 const selected=f.layoutV2===true?spacing:spacing==='off'&&f.attachDialogue===true?'attach':spacing;
 return {...f,layoutV2:true,spacing:['off','attach','inline','single','double'].includes(selected)?selected:'off',spacingEnabled:true,attachDialogue:selected==='attach',paragraphs:f.paragraphsEnabled===false?'keep':(['2','3','all'].includes(f.paragraphs)?f.paragraphs:'keep'),paragraphsEnabled:true,paragraphNarration:f.paragraphNarrationEnabled===false?'separate':(['merge','mergeAll'].includes(f.paragraphNarration)?f.paragraphNarration:'separate'),paragraphNarrationEnabled:true,firstDelete:f.firstDeleteEnabled===false?'off':f.firstDelete||(f.removeFirst?'narration':f.removeFirstSentence?'sentence':'off'),lastDelete:f.lastDeleteEnabled===false?'off':f.lastDelete||'off',firstDeleteEnabled:true,lastDeleteEnabled:true,removeFirst:false,removeFirstSentence:false};
}
if(!state.execution||typeof state.execution!=='object')state.execution={};
state.chat=migrateChat(state.chat);state.format=migrateFormat(state.format);
for(const r of Object.values(state.roomPreferences)){if(!r||typeof r!=='object')continue;if(r.chat)r.chat=migrateChat(r.chat);if(r.format)r.format=migrateFormat(r.format);}
let undoRule=null,editDraft=null,undoEdit=null,previewText='',currentTA=null,collapsed=true;const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(state));}catch(e){status('설정 저장 실패: '+e.message);}};const root=document.createElement('div');root.id=ID;const shadow=root.attachShadow({mode:'open'});root.style.cssText='display:none;position:fixed;z-index:2147483647;top:16%;right:10px;width:max-content;max-width:calc(100vw - 20px);max-height:calc(100dvh - 12px);background:#fff;color:#374151;border:1px solid #e2e5e9;border-radius:13px;box-shadow:0 5px 20px #0002;font:13px system-ui,sans-serif;overflow:hidden';shadow.innerHTML=`<style>:host{color-scheme:light!important;isolation:isolate!important}:host,#zrbody,#zrhead,#zrbody *,#zrhead *{-webkit-text-size-adjust:none!important;text-size-adjust:none!important}.zrhelp{font-size:10px!important;line-height:1.45!important}#zrstatus{font-size:11px!important;line-height:1.45!important}*,*::before,*::after{box-sizing:border-box}#zrhead{background:#111!important;color:#fff!important}#zrbody{background:#fff!important;color:#111!important}button,input,select,textarea{font-family:system-ui,sans-serif!important;font-size:13px!important;line-height:1.35!important;letter-spacing:normal!important;text-transform:none!important;box-shadow:none!important;filter:none!important;opacity:1!important}button{background:#fff!important;color:#111!important;border:1px solid #bdbdbd!important;border-radius:6px!important;appearance:none!important}button.zrprimary{background:#111!important;color:#fff!important;border-color:#111!important}input:not([type=checkbox]),select,textarea{background:#fff!important;color:#111!important;border:1px solid #bdbdbd!important;border-radius:6px!important;appearance:auto!important}input[type=checkbox]{accent-color:#111!important}#zrresult{background:#f5f5f5!important;color:#111!important}#zrstatus{color:#555!important}[hidden]{display:none!important}#zrhead{background:#fff!important;color:#374151!important;padding:7px 9px!important;gap:6px!important;min-height:42px!important}#zrhead>b{color:#374151!important;font-size:12px!important;font-weight:700!important;white-space:nowrap!important;margin-right:8px!important}#zrhead button{background:#fff!important;color:#374151!important;border:1px solid #e0e4e8!important;border-radius:11px!important;padding:6px 10px!important;font-size:12px!important;font-weight:650!important;min-height:30px!important;white-space:nowrap!important}#zrhead #zrclose{padding:5px 10px!important;font-size:16px!important}#zrbody{border-top:1px solid #eef0f2!important}#zrbody button{background:#fff!important;color:#374151!important;border:1px solid #e0e4e8!important;border-radius:11px!important;padding:7px 11px!important;font-size:12px!important;font-weight:650!important}#zrbody button.zrprimary{background:#374151!important;color:#fff!important;border-color:#374151!important}#zrbody input:not([type=checkbox]),#zrbody select,#zrbody textarea{border-color:#e0e4e8!important;border-radius:11px!important}#zrhead{padding:4px 5px!important;gap:4px!important;min-height:0!important;border-radius:13px!important}#zrhead button{padding:4px 8px!important;min-height:25px!important;border-radius:9px!important;font-size:11px!important;font-weight:600!important}#zrhead #zrclose{padding:3px 7px!important;font-size:14px!important}#zrgrip{flex:0 0 14px!important}#zrbody{padding:10px!important}#zrbubble{display:flex!important;align-items:center!important;justify-content:center!important;width:28px!important;height:28px!important;min-width:28px!important;min-height:28px!important;padding:0!important;margin:0!important;border:0!important;border-radius:50%!important;background:#fff!important;color:#374151!important;font-size:16px!important;line-height:1!important;box-shadow:none!important;touch-action:none!important;user-select:none!important}#zrbubble[hidden]{display:none!important}#zrhead #zrmin{padding:3px 6px!important;min-width:24px!important;font-size:12px!important}#zrresize{position:absolute!important;right:1px!important;bottom:1px!important;width:34px!important;height:34px!important;z-index:20!important;cursor:nwse-resize!important;touch-action:none!important;user-select:none!important;pointer-events:auto!important;background:transparent!important;opacity:1!important}#zrresize::after{content:'';position:absolute;right:3px;bottom:3px;width:13px;height:13px;background:repeating-linear-gradient(135deg,transparent 0px,transparent 3px,#999 3px,#999 4px,transparent 4px,transparent 6px);clip-path:polygon(100% 0,100% 100%,0 100%);pointer-events:none}#zrresize[hidden]{display:none!important}#zrbody{min-height:0!important;flex:1 1 auto!important}#zrbody:not([hidden]){max-height:none!important}</style><div id="zrhead" style="background:#111;color:white;padding:9px 10px;display:flex;align-items:center;gap:6px;touch-action:none"><span id="zrgrip" title="드래그하여 이동" style="display:inline-flex;align-items:center;justify-content:center;width:14px;height:26px;color:#9ca3af;font-size:14px;letter-spacing:-3px;cursor:move;user-select:none">⋮⋮</span><button id="zrquick" title="선택된 기능 적용">수정</button><span id="zrexecbadge" title="활성 기능 수" style="font-size:10px;color:#6b7280;white-space:nowrap">3/3</span><button id="zrexpand" title="설정 열기">설정</button><button id="zrmin" title="최소화" aria-label="최소화">□</button><button id="zrclose" title="닫기">×</button></div><button id="zrbubble" title="패널 복원" aria-label="패널 복원" hidden>🫧</button><div id="zrbody" hidden style="padding:12px;max-height:min(70vh,620px);overflow:auto"><div style="border:1px solid #e5e7eb;border-radius:10px;padding:9px;margin-bottom:10px"><div style="font-size:12px;font-weight:700;margin-bottom:7px">수정 기능 선택 <span id="zrexecstatus" style="font-size:10px;font-weight:400;color:#777"></span></div><div style="display:flex;gap:8px;flex-wrap:wrap"><label style="display:flex;align-items:center;gap:3px;font-size:11px"><input id="zrexecwords" type="checkbox">단어 치환</label><label style="display:flex;align-items:center;gap:3px;font-size:11px"><input id="zrexecformat" type="checkbox">문장 정리</label><label style="display:flex;align-items:center;gap:3px;font-size:11px"><input id="zrexecchat" type="checkbox">말풍선 편집</label></div></div><div style="display:flex;gap:5px;margin-bottom:10px"><button id="zrtabwords" class="zrprimary" style="flex:1">단어 치환</button><button id="zrtabformat" style="flex:1">문장 정리</button><button id="zrtabchat" style="flex:1">말풍선 편집</button></div><div style="display:flex;gap:6px;align-items:center;margin-bottom:10px"><label style="flex:1">반영 방식 <select id="zrmode" style="width:100%;padding:7px;margin-top:4px;border:1px solid #bbb;border-radius:6px"><option value="manual">수동반영 (직접 저장)</option><option value="auto">자동반영 (저장까지)</option></select></label></div><div id="zrwordpane"><details style="margin:0 0 10px;border:1px solid #e5e7eb;border-radius:8px;padding:8px"><summary style="font-weight:700;font-size:12px;cursor:pointer">단어 삭제 후처리 설정</summary><div style="padding:8px 2px 0;display:grid;gap:8px"><label><input type="checkbox" id="zrcleanupenabled"> 삭제 후처리 사용 (기본 ON)</label><label><input type="checkbox" id="zrcleanuppunctuation"> 삭제 위치 문장부호 정리</label><label><input type="checkbox" id="zrcleanupbrackets"> 빈 괄호 제거</label><label><input type="checkbox" id="zrcleanupspaces"> 삭제 위치 공백·빈 줄 정리</label><label>정리 강도<select id="zrcleanupmode" style="width:100%;padding:7px"><option value="safe">보수적 (권장)</option><option value="strong">적극적</option></select></label></div></details><details id="zrcategorysection" style="margin:0 0 10px;border:1px solid #e5e7eb;border-radius:8px;padding:8px"><summary style="font-weight:700;font-size:12px;cursor:pointer">상황별 카테고리 <span id="zrcategorycount"></span></summary><div style="padding-top:10px"><div style="display:flex;gap:6px;margin-bottom:8px"><input id="zrcategorynew" placeholder="새 카테고리 이름" style="min-width:0;flex:1;padding:7px"><button id="zrcategoryadd" class="zrprimary">추가</button></div><div id="zrcategorylist"></div><div class="zrhelp">카테고리와 규칙은 공통 저장, 체크 상태는 채팅방별 저장입니다. 신규 카테고리는 기본 OFF입니다.</div></div></details><div style="font-size:12px;font-weight:700;margin-bottom:5px">규칙 추가</div><label style="display:block;margin-bottom:8px">규칙 적용 범위<select id="zrruleroom" style="width:100%;padding:8px;margin-top:4px"><option value="global">공통 수정 (모든 채팅방)</option><option value="room">이 채팅방 전용</option></select></label><input id="zrfind" placeholder="찾을 단어/문구" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #bbb;border-radius:6px;margin-bottom:6px"><input id="zrrepl" placeholder="대체어 (비우면 삭제)" style="width:100%;box-sizing:border-box;padding:8px;border:1px solid #bbb;border-radius:6px;margin-bottom:6px"><div style="display:flex;gap:7px;align-items:center"><select id="zrscope" style="flex:1;min-width:0;padding:7px;border:1px solid #bbb;border-radius:6px"><option value="all">지문+대사 전체</option><option value="narration">지문만</option><option value="dialogue">대사만</option><option value="narrationStart">지문 맨 앞</option><option value="narrationEnd">지문 맨 뒤</option><option value="dialogueStart">대사 맨 앞</option><option value="dialogueEnd">대사 맨 뒤</option><option value="narrationDelete">포함 지문 삭제</option><option value="dialogueDelete">포함 대사 삭제</option><option value="pairDelete">포함 대사+지문 삭제</option><option value="speakerDelete">특정 인물 말풍선 삭제</option></select></div><div style="font-size:11px;margin-top:6px">일치 방식</div><div style="display:flex;gap:6px;align-items:center;margin-top:4px"><select id="zrmatch" style="flex:1;min-width:0;padding:7px"><option value="partial">부분 일치 (○○에게 → 에게)</option><option value="exact">완전 일치 (○○만 해당)</option><option value="whole">단어 전체 (○○에게 → 통째로 삭제)</option></select><button id="zradd" class="zrprimary">추가</button><button id="zrcanceledit" hidden>수정 취소</button></div><div style="display:flex;align-items:center;justify-content:space-between;margin:13px 0 6px"><b>저장된 규칙 <span id="zrcount">0</span></b><span><button id="zrrestore" title="직전 삭제 복원">삭제 취소</button><button id="zrclear" title="모든 규칙 삭제">전체 삭제</button></span></div><div style="font-weight:700;margin-top:9px">공통 수정 <span id="zrglobalcount"></span></div><div id="zrglobalrules" style="max-height:190px;overflow:auto;border-top:1px solid #eee"></div><div style="font-weight:700;margin-top:13px">이 채팅방 전용 <span id="zrroomcount"></span></div><div id="zrroomrules" style="max-height:190px;overflow:auto;border-top:1px solid #eee"></div></div><div id="zrformatpane" hidden><div style="display:flex;gap:6px;align-items:center;margin-bottom:12px"><select id="zrformatscope" style="flex:1;min-width:0;padding:7px"><option value="global">공통 설정 사용</option><option value="room">이 채팅방 전용 설정</option></select><button id="zrformatcopy" title="공통 문장 정리 설정을 현재 방으로 복사">공통 복사</button></div><style>.zrsection{border-top:1px solid #e5e7eb;padding:10px 0}.zrsection>summary{font-size:12px;font-weight:700;cursor:pointer;list-style:none;display:flex;justify-content:space-between;align-items:center}.zrsection>summary::after{content:'⌄';color:#777;font-size:15px}.zrsection[open]>summary::after{content:'⌃'}.zrsectionbody{padding:9px 0 0}.zrsubitem{margin:0 0 12px}.zrsubhead,.zrleaf,.zrmaster{display:flex;align-items:center;gap:7px;font-size:12px;cursor:pointer}.zrsubhead span{font-weight:650}.zrsubbody{margin:5px 0 0 22px}.zrhelp{font-size:10px;color:#777;margin-top:5px}.zrleaf{margin:10px 0}.zrmaster{padding:10px;border-radius:9px;background:#f5f6f8;margin-bottom:7px}.zrmaster span{margin-left:auto;color:#777;font-size:10px}.zrsubitem input:disabled+span{opacity:.5}#zrformatpane select:disabled{opacity:.55!important}</style><details class="zrsection" open><summary>기본 정리</summary><div class="zrsectionbody"><label style="display:block;margin:0 0 10px">지문·대사 간격<select id="zrspacing" style="width:100%;padding:8px;margin-top:4px"><option value="off">원본 유지</option><option value="attach">단독 대사만 앞 지문에 붙이기</option><option value="inline">항상 한 줄로 붙이기</option><option value="single">줄바꿈 1회</option><option value="double">빈 줄 1개</option></select></label><label style="display:block;margin:0 0 10px">연속 지문 합치기<select id="zrparagraphnarration" style="width:100%;padding:8px;margin-top:4px"><option value="separate">원본 유지</option><option value="merge">같은 줄의 지문만 합치기</option><option value="mergeAll">줄바꿈된 연속 지문도 합치기</option></select></label><label style="display:block;margin:0 0 10px">문단 묶기<select id="zrparagraphs" style="width:100%;padding:8px;margin-top:4px"><option value="keep">원본 유지</option><option value="2">2개씩 묶기</option><option value="3">3개씩 묶기</option><option value="all">전체 묶기</option></select></label></div></details><details class="zrsection"><summary>처음·마지막 삭제</summary><div class="zrsectionbody"><label style="display:block;margin:0 0 10px">처음 삭제<select id="zrfirstdeleteunit" style="width:100%;padding:8px;margin-top:4px"><option value="off">삭제 안 함</option><option value="sentence">첫 지문의 첫 문장</option><option value="narration">첫 지문</option><option value="dialogue">첫 대사</option><option value="pair">첫 지문 + 대사</option><option value="paragraph">첫 문단</option><option value="bubble">첫 말풍선</option></select></label><label style="display:block;margin:0 0 10px">마지막 삭제<select id="zrlastdeleteunit" style="width:100%;padding:8px;margin-top:4px"><option value="off">삭제 안 함</option><option value="narration">마지막 지문</option><option value="dialogue">마지막 대사</option><option value="pair">마지막 지문 + 대사</option><option value="paragraph">마지막 문단</option><option value="bubble">마지막 말풍선</option></select></label></div></details><details class="zrsection" open><summary>기타 정리</summary><div class="zrsectionbody"><label class="zrleaf"><input id="zrdialogueperiod" type="checkbox">대사 끝에 마침표 자동 추가</label><label class="zrleaf"><input id="zrprotectspecial" type="checkbox">특수 문단 보호 (기호·정보창 등)</label><div class="zrhelp">특수 문단을 합치거나 나누지 않습니다. 문자·인용 형식은 기본 보호합니다.</div></div></details></div><div id="zrchatpane" hidden><div style="display:flex;gap:6px;align-items:center;margin-bottom:12px"><select id="zrchatscope" style="flex:1;min-width:0;padding:7px"><option value="global">공통 설정 사용</option><option value="room">이 채팅방 전용 설정</option></select><button id="zrchatcopy" title="공통 말풍선 편집 설정을 현재 방으로 복사">공통 복사</button></div><details class="zrsection"><summary>캐릭터명 설정</summary><div class="zrsectionbody"><div id="zrroomlabel" style="font-size:11px;color:#777;margin-bottom:8px"></div><label>캐릭터명 적용 방식<select id="zrcharmode" style="width:100%;padding:7px;margin-top:4px"><option value="auto">자동 감지</option><option value="fixed">이 채팅방에서 고정</option></select></label><label style="display:block;margin-top:9px">감지된 후보<select id="zrcharselect" style="width:100%;padding:7px;margin-top:4px"></select></label><label style="display:block;margin-top:9px">직접 입력<input id="zrcharinput" placeholder="캐릭터명" style="width:100%;padding:7px;margin-top:4px"></label><div style="display:flex;gap:6px;margin-top:8px"><button id="zrcharsave" class="zrprimary" style="flex:1">이 방에 이름 고정</button><button id="zrcharreset">고정 해제</button></div><div id="zrcharinfo" style="font-size:11px;color:#777;margin-top:8px"></div></div></details><div class="zrsection"><b>나레이터(@:) 처리</b><select id="zrnarratormode" style="width:100%;padding:8px;margin-top:4px"><option value="keep">원본 유지</option><option value="delete">말풍선 통째로 삭제</option><option value="character">캐릭터명으로 변경</option><option value="narration">@지문:으로 변경</option><option value="previous">앞 인물 말풍선에 붙이기</option><option value="next">뒤 인물 말풍선에 붙이기</option><option value="selected">선택 캐릭터 말풍선에만 붙이기</option></select><div class="zrhelp">앞·뒤에 붙일 인물 말풍선이 없으면 원본 유지. 선택 캐릭터 방식은 인접한 캐릭터가 없으면 별도 말풍선으로 이름만 변경합니다.</div></div><div class="zrsection"><b>인물 말풍선 구성</b><select id="zrbubblemode" style="width:100%;padding:8px;margin-top:4px"><option value="keep">기존 말풍선 유지</option><option value="merge">같은 화자의 연속 말풍선 모두 합치기</option><option value="count">원하는 개수로 조정</option></select><div id="zrcountsettings" style="margin-top:9px"><label style="display:block;margin:0 0 10px">목표 개수<select id="zrsplitcount" style="width:100%;padding:8px;margin-top:4px"><option value="2">2개</option><option value="3">3개</option><option value="4">4개</option><option value="5">5개</option><option value="6">6개</option><option value="7">7개</option><option value="8">8개</option><option value="9">9개</option><option value="10">10개</option></select></label><label class="zrleaf"><input id="zrsplitbalance" type="checkbox">분량 균등 분배</label><div class="zrhelp">다른 화자는 섞지 않습니다. 안전한 분할이 어려우면 목표 개수와 다를 수 있습니다.</div></div></div><div class="zrsection"><b>선택적 병합</b><label class="zrleaf"><input id="zrpairmerge" type="checkbox">지문만 있는 말풍선 + 뒤 대사 말풍선 합치기</label><div class="zrhelp">같은 화자의 지문 → 대사만 붙이고, 개수 조정에서도 이 말풍선은 다시 나누지 않습니다.</div></div></div><div style="display:flex;gap:6px;margin-top:12px"><button id="zrpreview" style="flex:1">미리보기</button><button id="zrapply" class="zrprimary" style="flex:1">수정</button><button id="zrundo">되돌리기</button></div><div id="zrstatus" style="margin-top:9px;color:#555;font-size:11px;line-height:1.5">수정을 누르면 최신 말풍선의 편집창을 자동으로 엽니다.</div><pre id="zrresult" hidden style="margin:7px 0 0;padding:8px;background:#f4f4f4;border-radius:6px;white-space:pre-wrap;overflow-wrap:anywhere;max-height:150px;overflow:auto"></pre><div style="font-size:10px;color:#777;margin-top:8px">자동반영은 제타의 저장 버튼을 클릭합니다. 규칙은 이 브라우저에 저장됩니다.</div><div id="zrversion" style="font-size:9px!important;line-height:1.2!important;color:#999;text-align:right;margin-top:5px;user-select:text">v2.0.2</div></div><div id="zrresize" title="드래그하여 크기 조절" aria-label="패널 크기 조절" hidden></div>`;document.body.appendChild(root);const $=id=>shadow.querySelector('#'+id);shadow.querySelectorAll('button').forEach(b=>{b.style.cssText+=';border:1px solid #aaa;background:#fff;color:#111;border-radius:6px;padding:6px 8px;font:inherit;cursor:pointer;white-space:nowrap';});shadow.querySelectorAll('.zrprimary').forEach(b=>{b.style.background='#111';b.style.color='#fff';b.style.borderColor='#111';});$('zrhead').querySelectorAll('button').forEach(b=>{b.style.padding='5px 7px';});function status(t){$('zrstatus').textContent=t;}function parts(s){let arr=[],start=0,opening=-1;for(let i=0;i<s.length;i++){if(s[i]==='\\'){i++;continue;}if(s[i]!=='*')continue;if(opening<0){if(start<i)arr.push({type:'dialogue',text:s.slice(start,i)});opening=i;}else{arr.push({type:'narration',text:s.slice(opening+1,i)});opening=-1;start=i+1;}}if(opening>=0)arr.push({type:'dialogue',text:s.slice(opening)});else if(start<s.length)arr.push({type:'dialogue',text:s.slice(start)});return arr;}const isWord=c=>!!c&&/[\p{L}\p{N}_]/u.test(c);function wholeDeleteEnd(s,end){
 // Only punctuation attached to the removed word. Do not consume Markdown markers, brackets or quotes.
 const m=/^[.!?。！？…~～〜‼⁇⁈⁉‽﹗﹖,，、;；:：·ㆍ]+/u.exec(s.slice(end));
 return end+(m?m[0].length:0);
}
function wholeDeleteJoin(left,right){
 // Preserve line breaks and existing punctuation belonging to the preceding sentence.
 if(/[ \t]$/u.test(left))right=right.replace(/^[ \t]+/u,'');
 else if(!left.trim()||/(?:^|\r?\n)[ \t]*$/u.test(left))right=right.replace(/^[ \t]+/u,'');
 if(!right||/^\r?\n/u.test(right))left=left.replace(/[ \t]+$/u,'');
 return [left,right];
}
function replaceChunk(s,r){const match=r.match||(r.whole?'whole':r.word?'exact':'partial');let out='',pos=0,count=0;while(true){const at=s.indexOf(r.find,pos);if(at<0)break;let start=at,end=at+r.find.length;if(match==='exact'&&(isWord(s[start-1])||isWord(s[end]))){out+=s.slice(pos,end);pos=end;continue;}if(match==='whole'){while(start>pos&&isWord(s[start-1]))start--;while(end<s.length&&isWord(s[end]))end++;}if(r.repl===''&&match==='whole'){end=wholeDeleteEnd(s,end);let left=out+s.slice(pos,start),right=s.slice(end);[left,right]=wholeDeleteJoin(left,right);out=left;pos=s.length-right.length;}else{out+=s.slice(pos,start)+r.repl;pos=end;}count++;}return {text:out+s.slice(pos),count};}function cleanDeletedContext(left,right,options){const o=options||{};if(o.enabled===false)return [left,right];const hasTextLeft=!!left.trim(),hasTextRight=!!right.trim();const sentenceStart=!hasTextLeft||/(?:^|[\r\n])\s*(?:@[^:\r\n@]{0,80}:\s*)?$/u.test(left)||/[.!?。！？]\s*$/u.test(left);if(o.punctuation!==false){if(sentenceStart){right=right.replace(/^[ \t]*[,，、;；:：]+[ \t]*/u,'');right=right.replace(/^[ \t]*[!?！？…]+(?=[ \t]+\S)/u,'');if(o.mode==='strong')right=right.replace(/^[ \t]*[.!?。！？…]+[ \t]*/u,'');}else if(hasTextLeft&&hasTextRight&&/[,，、;；:：][ \t]*$/u.test(left)&&/^[ \t]*[,，、;；:：]/u.test(right)){right=right.replace(/^[ \t]*[,，、;；:：]+/u,'');}}if(o.punctuation!==false&&!sentenceStart){const trailing=right.match(/^[ \t]*([.!?。！？…·~～]+)(?=[ \t]*(?:\r?\n|$))/u);if(trailing&&/[,，、;；:：][ \t]*$/u.test(left)){left=left.replace(/[,，、;；:：][ \t]*$/u,'');}else if(!right.trim()&&/[,，、;；:：][ \t]*$/u.test(left)){left=left.replace(/[,，、;；:：][ \t]*$/u,'');}}if(o.brackets!==false){const pairs=[['(',')'],['[',']'],['{','}'],['（','）'],['「','」'],['『','』'],['【','】']];for(const [a,b] of pairs)if(left.endsWith(a)&&right.startsWith(b)){left=left.slice(0,-a.length);right=right.slice(b.length);break;}}if(o.spaces!==false){if(/[ \t]$/u.test(left)&&/^[ \t]/u.test(right))right=right.replace(/^[ \t]+/u,'');if(sentenceStart)right=right.replace(/^[ \t]+/u,'');if(!hasTextRight)left=left.replace(/[ \t]+$/u,'');}return [left,right];}function replaceChunkWithCleanup(s,r){if(r.repl!==''||state.deletionCleanup.enabled===false)return replaceChunk(s,r);const match=r.match||(r.whole?'whole':r.word?'exact':'partial');let out='',pos=0,count=0;while(true){const at=s.indexOf(r.find,pos);if(at<0)break;let start=at,end=at+r.find.length;if(match==='exact'&&(isWord(s[start-1])||isWord(s[end]))){out+=s.slice(pos,end);pos=end;continue;}if(match==='whole'){while(start>pos&&isWord(s[start-1]))start--;while(end<s.length&&isWord(s[end]))end++;}if(match==='whole')end=wholeDeleteEnd(s,end);let left=out+s.slice(pos,start),right=s.slice(end);if(match==='whole')[left,right]=wholeDeleteJoin(left,right);[left,right]=cleanDeletedContext(left,right,state.deletionCleanup);out=left;const consumed=s.slice(end).length-right.length;pos=end+consumed;count++;}return {text:out+s.slice(pos),count};}function cleanDeletion(s){return s.replace(/[ \t]{2,}/g,' ').replace(/(^|\n)[ \t]+/g,'$1').replace(/[ \t]+(?=\n)/g,'').replace(/\n{3,}/g,'\n\n');}function emptyAfterDeletion(s){return !s.trim()||/^[\s.!?…。！？,，、;；:：~～·\-]+$/u.test(s);}function tidyDeletedParagraphs(s){return s.replace(/(?:\r?\n[ \t]*){3,}/gu,'\n\n').replace(/^(?:[ \t]*\r?\n)+/u,'').replace(/(?:\r?\n[ \t]*)+$/u,'');}function joinDeletedParts(items){let out='',previousNarration=false;for(const p of items){if(p.type==='narration'){if(!p.text.trim())continue;const token='*'+p.text+'*';if(previousNarration&&out&&!/[ \t\r\n]$/u.test(out))out+=' ';out+=token;previousNarration=true;}else{if(p.text){out+=p.text;if(p.text.trim())previousNarration=false;}}}return out;}function cleanNarration(s){return parts(s).map(p=>p.type==='narration'?(p.text.trim()?'*'+p.text.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g,'')+'*':''):p.text).join('');}function formatText(s){const cfg=activeFormat()||defaults.format;const spacing=cfg.spacingEnabled===false?'off':cfg.spacing;if(spacing==='off')return s;let tokens=parts(s);if(spacing==='off')return tokens.map(p=>p.type==='narration'?'*'+p.text+'*':p.text).join('');const sep={inline:' ',single:'\n',double:'\n\n'}[spacing];for(let i=0;i<tokens.length;i++){const p=tokens[i];if(p.type!=='dialogue'||!p.text.trim())continue;const prev=tokens[i-1],next=tokens[i+1];if(prev?.type==='narration'&&!/^\s*\r?\n/u.test(p.text))p.text=sep+p.text.replace(/^[ \t]+/u,'');if(next?.type==='narration'&&!/\r?\n[ \t]*$/u.test(p.text))p.text=p.text.replace(/[ \t]+$/u,'')+sep;}return tokens.map(p=>p.type==='narration'?'*'+p.text+'*':p.text).join('');}function applySpacingAcrossParagraphs(s){const cfg=activeFormat();if(cfg.spacingEnabled===false||cfg.spacing==='off')return s;const sep={inline:' ',single:'\n',double:'\n\n'}[cfg.spacing];if(sep===undefined)return s;const blocks=splitBubbles(s);return joinBubbles(blocks.map(b=>{const tokens=parts(b.body);for(let i=0;i<tokens.length;i++){const p=tokens[i];if(p.type!=='dialogue'||!p.text.trim())continue;const prev=tokens[i-1],next=tokens[i+1];if(prev?.type==='narration'&&/^[ \t]+/u.test(p.text))p.text=sep+p.text.replace(/^[ \t]+/u,'');if(next?.type==='narration'&&/[ \t]+$/u.test(p.text))p.text=p.text.replace(/[ \t]+$/u,'')+sep;}b.body=tokens.map(p=>p.type==='narration'?'*'+p.text+'*':p.text).join('');return b;}));}function attachStandaloneDialogue(s){const cfg=activeFormat()||defaults.format;if(!cfg.attachDialogue)return s;const strip=p=>p.trimStart().replace(/^@[^:\r\n@]{0,80}:[ \t]*/u,'').trimStart();const pureNarration=p=>{const t=strip(p).trim();if(!t)return false;const tokens=parts(t);return tokens.some(x=>x.type==='narration')&&tokens.every(x=>x.type==='narration'||!x.text.trim());};const pureDialogue=p=>{const t=p.trim();return !!t&&!/^[ \t]*@[^:\r\n@]{0,80}:/u.test(t)&&!parts(t).some(x=>x.type==='narration');};const special=p=>/^[\[\]>(){}#]/u.test(strip(p));const join=(text,sep)=>{const blocks=text.split(sep),out=[];for(let i=0;i<blocks.length;i+=2){const cur=blocks[i],next=blocks[i+2],can=next!==undefined&&pureNarration(cur)&&pureDialogue(next)&&!(cfg.protectSpecial&&(special(cur)||special(next)));if(can){out.push(cur.replace(/[ \t]+$/u,'')+' '+next.trimStart());i+=2;}else out.push(cur);if(i+1<blocks.length)out.push(blocks[i+1]);}return out.join('');};return join(join(s,/((?:\r?\n[ \t]*){2,})/u),/(\r?\n)/u);}function mergeAdjacentNarration(s){return s.replace(/\*([ \t]*)\*(?=[^*\r\n]+\*)/gu,(_,gap)=>gap||' ');}function groupParagraphs(s){const cfg=activeFormat()||defaults.format;if(cfg.paragraphsEnabled===false)return s;if(cfg.paragraphs==='keep')return s;const chunks=s.split(/(?:\r?\n[ \t]*){2,}/u);if(chunks.length<2)return s;const limit=cfg.paragraphs==='all'?Infinity:Number(cfg.paragraphs);const out=[];let group=[],speaker=null;const flush=()=>{if(group.length){let combined=group[0];for(let j=1;j<group.length;j++){const next=group[j];const pure=p=>{const t=p.trim().replace(/^@[^:\r\n@]{0,80}:[ \t]*/u,'');const tokens=parts(t);return tokens.some(x=>x.type==='narration')&&tokens.every(x=>x.type==='narration'||!x.text.trim());};const joinNarration=cfg.paragraphNarrationEnabled!==false&&cfg.paragraphNarration==='merge';const left=combined.match(/\*([^*\r\n]+)\*[ \t]*$/u),right=next.match(/^[ \t]*\*([^*\r\n]+)\*/u);if(joinNarration&&left&&right){combined=combined.slice(0,left.index)+'*'+left[1].trimEnd()+' '+right[1].trimStart()+'*'+next.slice(right[0].length);}else combined+=' '+next;}out.push(combined);group=[];}};const getSpeaker=p=>{const m=/^[ \t]*@([^:\r\n@]{0,80}):/u.exec(p);return m?m[1].trim():null;};const special=p=>{let t=p.trimStart();t=t.replace(/^@[^:\r\n@]{0,80}:[ \t]*/u,'').trimStart();return /^[\[\]>(){}#]/u.test(t);};for(const p of chunks){const nextSpeaker=getSpeaker(p);const standalone=cfg.protectSpecial&&special(p);if(group.length&&(standalone||(speaker!==null&&nextSpeaker!==null&&speaker!==nextSpeaker)||(speaker===null&&nextSpeaker!==null))){flush();speaker=null;}if(standalone){out.push(p);continue;}if(!group.length)speaker=nextSpeaker;group.push(p);if(group.length>=limit){flush();speaker=null;}}flush();const grouped=out.join('\n\n');return grouped;}function removeLeadingNarration(s){const m=/^([ \t\r\n]*(?:@[^:\r\n@]{0,80}:[ \t]*(?:\r?\n[ \t]*)?)?)\*([^*\r\n]*[^*\s\r\n][^*\r\n]*)\*([ \t]*)/u.exec(s);if(!m)return {text:s,count:0};return {text:m[1]+s.slice(m[0].length),count:1};}function removeLeadingNarrationSentence(s){const m=/^([ \t\r\n]*(?:@[^:\r\n@]{0,80}:[ \t]*(?:\r?\n[ \t]*)?)?)\*([^*\r\n]*[^*\s\r\n][^*\r\n]*)\*([ \t]*)/u.exec(s);if(!m)return {text:s,count:0};const body=m[2];let cut=-1;for(let i=0;i<body.length;i++){const c=body[i];if(c!=='.'&&c!=='!'&&c!=='?')continue;if(c==='.'&&/\d/u.test(body[i-1]||'')&&/\d/u.test(body[i+1]||''))continue;let j=i+1;while(j<body.length&&/[.!?…]/u.test(body[j]))j++;while(j<body.length&&/["'”’」』)\]]/u.test(body[j]))j++;if(j<body.length&&!/\s/u.test(body[j])){i=j-1;continue;}cut=j;break;}const remain=cut<0?'':body.slice(cut).trimStart();return {text:m[1]+(remain?'*'+remain+'*'+m[3]: '')+s.slice(m[0].length),count:1};}function punctuateDialogue(s){if(!activeFormat()?.dialoguePeriod)return s;return joinBubbles(splitBubbles(s).map(b=>({...b,body:protectStandaloneMessages(b.body,punctuateDialogueCore)})));}function punctuateDialogueCore(s){if(!activeFormat()?.dialoguePeriod)return s;const endPunct=/[.!?。！？…~～〜‼⁇⁈⁉‽﹗﹖]$/u;const endQuote=/["'”’」』)\]]+$/u;const addPeriod=segment=>{const m=/^([\s\S]*?)([ \t]*)(\r?\n[ \t]*)?$/u.exec(segment);if(!m)return segment;let body=m[1],tail=m[2]+(m[3]||'');if(!body.trim())return segment;const q=body.match(endQuote);const quotes=q?q[0]:'';const stem=quotes?body.slice(0,-quotes.length):body;if(!stem.trim()||endPunct.test(stem.trimEnd())||/[/:]$/u.test(stem.trimEnd())||/[\u1100-\u11ff\u3131-\u318e\ua960-\ua97f\ud7b0-\ud7ff]$/u.test(stem.trimEnd()))return segment;return stem+'.'+quotes+tail;};const transform=p=>{if(!p.trim())return p;return p.split(/(\r?\n|\/)/u).map((x,i,a)=>{if(i%2)return x;if(i===0&&a[1]==='/'&&/https?:$/iu.test(x.trimEnd()))return x;return addPeriod(x);}).join('');};return parts(s).map(p=>p.type==='narration'?'*'+p.text+'*':transform(p.text)).join('');}function currentRoomRules(){const id=roomId();return id&&Array.isArray(state.roomRules[id])?state.roomRules[id]:[];}function rulesForRoom(){const selected=state.categorySelections[roomId()]||[];return [...state.rules,...currentRoomRules(),...state.categories.filter(c=>selected.includes(c.id)).flatMap(c=>c.rules)];}// Treat tags inside balanced narration or quoted/bracketed message text as content.
function bubbleMarkers(s){
 const re=/(^|(?:[ \t]*\r?\n)+[ \t]*|[ \t]+)@([^:\r\n@]{0,80}):[ \t]*/gm;
 const candidates=[...s.matchAll(re)].filter(m=>!/[.!?。！？]/u.test(m[2]));
 if(!candidates.length)return [];
 const ranges=[];let open=-1;
 for(let i=0;i<s.length;i++){if(s[i]==='\\'){i++;continue;}if(s[i]!=='*')continue;
  if(open===-1)open=i;else{ranges.push([open,i+1]);open=-1;}
 }
 // An unmatched opening star is ambiguous; protect only its remaining line.
 if(open!==-1){const end=s.indexOf('\n',open);ranges.push([open,end<0?s.length:end]);}
 const quoted=/"(?:\\.|[^"\\\r\n])*"|'(?:\\.|[^'\\\r\n])*'|“[^”\r\n]*”|‘[^’\r\n]*’|「[^」\r\n]*」|『[^』\r\n]*』|\[[^\]\r\n]*\]/gu;
 for(const m of s.matchAll(quoted))ranges.push([m.index,m.index+m[0].length]);
 ranges.sort((a,b)=>a[0]-b[0]);const merged=[];
 for(const range of ranges){const last=merged[merged.length-1];if(last&&range[0]<last[1])last[1]=Math.max(last[1],range[1]);else merged.push(range.slice());}
 let i=0;
 return candidates.filter(m=>{const at=m.index+m[1].length;while(i<merged.length&&merged[i][1]<=at)i++;return !(i<merged.length&&merged[i][0]<at&&at<merged[i][1]);});
}
function splitBubbles(s){const hits=bubbleMarkers(s);if(!hits.length)return [{prefix:'',speaker:null,body:s,raw:true}];const blocks=[];if(hits[0].index>0)blocks.push({prefix:'',speaker:null,body:s.slice(0,hits[0].index),raw:true});for(let i=0;i<hits.length;i++){const m=hits[i],start=m.index+m[1].length,end=i+1<hits.length?hits[i+1].index:s.length;blocks.push({prefix:m[1],speaker:m[2].trim(),body:s.slice(start+m[2].length+2,end),raw:false});}return blocks;}function joinBubbles(a){return a.map(b=>b.raw?b.body:b.prefix+'@'+b.speaker+':'+b.body).join('');}function deleteBoundary(s,edge,unit){if(!unit||unit==='off')return {text:s,count:0};const blocks=splitBubbles(s),index=edge==='first'?0:blocks.length-1;let target=blocks[index];if(unit==='bubble'){if(target.raw){return {text:s,count:0};}blocks.splice(index,1);if(blocks.length&&edge==='first')blocks[0].prefix='';return {text:joinBubbles(blocks),count:1};}if(!target)return {text:s,count:0};let body=target.body;const replace=(a,b)=>{let left=body.slice(0,a),right=body.slice(b);[left,right]=wholeDeleteJoin(left,right);target.body=left+right;return {text:joinBubbles(blocks),count:1};};if(unit==='paragraph'){const matches=[...body.matchAll(/(?:^|(?:\r?\n[ \t]*){2,})[ \t]*[\s\S]*?(?=(?:\r?\n[ \t]*){2,}|$)/g)].filter(m=>m[0].trim());if(!matches.length)return {text:s,count:0};const m=edge==='first'?matches[0]:matches[matches.length-1];return replace(m.index,m.index+m[0].length);}const tokens=ruleTokens(body).filter(t=>t.text.trim()).map(t=>({type:t.type,start:t.start-(t.type==='narration'?1:0),end:t.end+(t.type==='narration'?1:0)}));let matches=tokens.filter(t=>t.type===unit);if(unit==='pair'){const pairs=[];for(let i=0;i<tokens.length-1;i++)if(tokens[i].type==='narration'&&tokens[i+1].type==='dialogue')pairs.push([tokens[i],tokens[i+1]]);if(!pairs.length)return {text:s,count:0};const p=edge==='first'?pairs[0]:pairs[pairs.length-1];return replace(p[0].start,p[1].end);}if(unit==='sentence'){if(edge!=='first')return {text:s,count:0};const r=removeLeadingNarrationSentence(body);if(!r.count)return {text:s,count:0};target.body=r.text;return {text:joinBubbles(blocks),count:r.count};}if(!matches.length)return {text:s,count:0};const t=edge==='first'?matches[0]:matches[matches.length-1];return replace(t.start,t.end);}function isStandaloneMessage(line){
 let t=line.trim().replace(/^@[^:\r\n@]{0,80}:[ \t]*/u,'').trim();
 if(t.startsWith('*')&&t.endsWith('*')&&t.length>2)t=t.slice(1,-1).trim();
 return /^>\s*\S/u.test(t)||/^\[[\s\S]+\]$/u.test(t)||/^'[\s\S]+'$/u.test(t)||/^"[\s\S]+"$/u.test(t)||/^‘[\s\S]+’$/u.test(t)||/^“[\s\S]+”$/u.test(t);
}
function protectedLine(line){return isStandaloneMessage(line)||(activeFormat().protectSpecial===true&&/^\s*\*?\s*[\[\]>(){}#]/u.test(line));}
function protectedBody(body){return body.split(/\r?\n/u).some(protectedLine);}
function protectStandaloneMessages(body,format){
 const lines=body.split(/(\r?\n)/u),out=[];let normal=[];
 const flush=()=>{if(normal.length){out.push(format(normal.join('')));normal=[];}};
 for(let i=0;i<lines.length;i+=2){const line=lines[i],sep=lines[i+1]||'';
  if(protectedLine(line)){flush();out.push(line+sep);}
  else if(i+2<lines.length&&protectedLine(lines[i+2])){normal.push(line);flush();out.push(sep);}
  else normal.push(line+sep);
 }
 flush();return out.join('');
}
function mergeNarrationTokens(body,mode){
 if(mode==='separate')return body;const tokens=parts(body),out=[];
 for(let i=0;i<tokens.length;i++){const a=tokens[i],gap=tokens[i+1],b=tokens[i+2];
  if(a.type==='narration'){
   let text=a.text;
   while(true){if(tokens[i+1]?.type==='narration'){text=text.trimEnd()+' '+tokens[++i].text.trimStart();continue;}if(tokens[i+1]?.type==='dialogue'&&/^\s*$/u.test(tokens[i+1].text)&&tokens[i+2]?.type==='narration'&&(mode==='mergeAll'||!/\r?\n/u.test(tokens[i+1].text))){text=text.trimEnd()+' '+tokens[i+2].text.trimStart();i+=2;continue;}break;}
   out.push('*'+text+'*');
  }else out.push(a.text);
 }return out.join('');
}
function formatBubbleBody(body){return protectStandaloneMessages(body,formatBubbleBodyCore);}
function formatBubbleBodyCore(body){
 const cfg=activeFormat();let t=body;
 if(cfg.spacing==='attach')t=attachStandaloneDialogue(t);
 t=groupParagraphs(t);
 t=mergeNarrationTokens(t,cfg.paragraphNarration);
 const sep={inline:' ',single:'\n',double:'\n\n'}[cfg.spacing];
 if(sep!==undefined){const tokens=parts(t);for(let i=0;i<tokens.length;i++){
  const p=tokens[i];if(p.type!=='dialogue'||!p.text.trim())continue;
  if(tokens[i-1]?.type==='narration')p.text=sep+p.text.trimStart();
  if(tokens[i+1]?.type==='narration')p.text=p.text.trimEnd()+sep;
 }t=tokens.map(p=>p.type==='narration'?'*'+p.text+'*':p.text).join('');}
 return t;
}
function joinNarratorBoundary(left,right,mergeEnabled){
 if(!mergeEnabled)return null;const l=left.trimEnd(),r=right.trimStart();if(!l||!r)return null;
 const lp=parts(l),rp=parts(r),end=lp[lp.length-1],start=rp[0];
 if(end?.type!=='narration'||start?.type!=='narration'||!end.text.trim()||!start.text.trim())return null;
 if(protectedLine(l.slice(l.lastIndexOf('\n')+1))||protectedLine(r.split(/\r?\n/u)[0]))return null;
 return l.slice(0,-1).trimEnd()+' '+r.slice(1).trimStart();
}
function narratorMergeEnabled(formatEnabled){return formatEnabled&&activeFormat().paragraphNarration!=='separate';}
function bubbleKind(body){const t=parts(body.trim()).filter(p=>p.text.trim());if(!t.length)return 'empty';return t.every(p=>p.type==='narration')?'narration':t.every(p=>p.type==='dialogue')?'dialogue':'mixed';}
function namedBubble(b){return b&&!b.raw&&b.speaker&&b.speaker!=='지문';}
function sameNamed(a,b){return namedBubble(a)&&namedBubble(b)&&a.speaker===b.speaker;}
function bubbleSize(b){return Array.from(b.body.replace(/(?<!\\)\*/gu,'').trim().replace(/\s+/gu,' ')).length;}
function editBubbles(s,c,formatEnabled){
 let blocks=splitBubbles(s),count=0;const mode=c.narratorMode,mergeNarration=narratorMergeEnabled(formatEnabled);
 const name=['character','selected'].includes(mode)?speakerDecision(s).name:null;
 if(mode==='delete'){const d=deleteNarratorBubbles(s);s=d.text;count+=d.count;blocks=splitBubbles(s);}
 else if(mode!=='keep'){
  const original=blocks.slice(),snapshot=original.map(b=>({...b})),before=new Map(),after=new Map(),removed=new Set();
  const neighbor=(i,dir)=>{for(let j=i+dir;j>=0&&j<original.length;j+=dir){const b=snapshot[j];if(!b.raw&&b.speaker===''&&!protectedBody(b.body))continue;return namedBubble(b)&&!protectedBody(b.body)&&(mode!=='selected'||b.speaker===name)?j:-1;}return -1;};
  for(let i=0;i<original.length;i++){const b=original[i];if(b.raw||b.speaker!=='')continue;
   if(mode==='character'||mode==='narration'){b.speaker=mode==='character'&&name?name:'지문';count++;continue;}
   if(protectedBody(b.body))continue;
   let target=mode==='previous'?neighbor(i,-1):mode==='next'?neighbor(i,1):neighbor(i,-1);
   if(mode==='selected'&&target<0)target=neighbor(i,1);
   if(target<0){if(mode==='selected'&&name){b.speaker=name;count++;}continue;}
   const map=target<i?after:before;if(!map.has(target))map.set(target,[]);map.get(target).push(b.body);removed.add(i);count++;
  }
  blocks=original.flatMap((b,i)=>{if(removed.has(i))return [];const segments=[...(before.get(i)||[]),b.body,...(after.get(i)||[])];if(segments.length>1)b.body=' '+segments.reduce((l,r)=>joinNarratorBoundary(l,r,mergeNarration)??(l.trimEnd()+'\n\n'+r.trimStart())).trimStart();return [b];});
  if(blocks.length&&removed.has(0)&&!blocks[0].raw)blocks[0].prefix=original[0].prefix;
 }
 // Protect the specifically joined pair from being divided again.
 if(c.pairMerge){const out=[];for(const b of blocks){const prev=out[out.length-1];if(sameNamed(prev,b)&&!protectedBody(prev.body)&&!protectedBody(b.body)&&bubbleKind(prev.body)==='narration'&&bubbleKind(b.body)==='dialogue'){prev.body=prev.body.trimEnd()+' '+b.body.trimStart();prev.locked=true;count++;}else out.push(b);}blocks=out;}
 if(c.bubbleMode==='merge'){const out=[];for(const b of blocks){const prev=out[out.length-1];if(sameNamed(prev,b)&&!protectedBody(prev.body)&&!protectedBody(b.body)){prev.body=prev.body.trimEnd()+'\n\n'+b.body.trimStart();prev.locked=prev.locked||b.locked;count++;}else out.push(b);}blocks=out;}
 let text=joinBubbles(blocks);
 if(c.bubbleMode==='count'&&text.trim()){
  const locks=new Set(blocks.map((b,i)=>b.locked||!namedBubble(b)||protectedBody(b.body)?i:-1).filter(i=>i!==-1));
  // A raw unlabelled response may still be split when the character is known.
  if(blocks.length===1&&blocks[0].raw&&!protectedBody(blocks[0].body))locks.delete(0);
  const r=splitBalancedBubbles(text,c.splitCount,false,c.splitBalance,locks);text=r.text;count+=r.count;
 }
 return {text,count};
}
// Every condition and replacement operates on a single bubble's body, never its tag.
function ruleTokens(body){let at=0;return parts(body).map(p=>{const start=at+(p.type==='narration'?1:0);at+=p.text.length+(p.type==='narration'?2:0);return {...p,start,end:start+p.text.length};});}
function matchRuleSpans(text,r,position=''){
 const found=[],mode=r.match||(r.whole?'whole':r.word?'exact':'partial');if(!r.find)return found;
 let pos=0;
 while(pos<=text.length){const at=text.indexOf(r.find,pos);if(at<0)break;let a=at,z=at+r.find.length;pos=z;
  if(mode==='exact'&&(isWord(text[a-1])||isWord(text[z])))continue;
  if(mode==='whole'){while(a>(found[found.length-1]?.z||0)&&isWord(text[a-1]))a--;while(z<text.length&&isWord(text[z]))z++;pos=z;}
  if(position==='start'&&text.slice(0,a).trim())continue;
  if(position==='end'&&(mode==='whole'?text.slice(wholeDeleteEnd(text,z)).trim():text.slice(z).trim()))continue;
  found.push({a,z,at,end:at+r.find.length});
 }return found;
}
function paragraphBounds(body,at){
 let a=0,z=body.length;for(const m of body.matchAll(/(?:\r?\n[ \t]*){2,}/gu)){if(m.index+m[0].length<=at)a=m.index+m[0].length;else if(m.index>=at){z=m.index;break;}}return [a,z];
}
function conditionPass(cfg,body,tokens,i,m){
 if(!cfg?.conditions?.length)return true;
 const u=tokens[i],before=u.text.slice(0,m.a),after=u.text.slice(m.z),absolute=u.start+m.a,absoluteEnd=u.start+m.z,[pa,pz]=paragraphBounds(body,absolute);
 const allowed=t=>cfg.gap==='newline'?/^\s*$/u.test(t):cfg.gap==='none'?t==='':/^[ \t]*$/u.test(t);
 const adjacent=(dir,type)=>{let j=i+dir,gap=dir===1?after:before;
  while(j>=0&&j<tokens.length&&tokens[j].type==='dialogue'&&!tokens[j].text.trim()){gap=dir===1?gap+tokens[j].text:tokens[j].text+gap;j+=dir;}
  return tokens[j]?.type===type&&!!tokens[j].text.trim()&&allowed(gap);
 };
 const check=c=>{const v=String(c.value??'');switch(c.type){
  case 'nextNarration':return adjacent(1,'narration');case 'prevNarration':return adjacent(-1,'narration');
  case 'nextDialogue':return adjacent(1,'dialogue');case 'prevDialogue':return adjacent(-1,'dialogue');
  case 'contains':case 'notContains':{const t=c.area==='bubble'?body:c.area==='paragraph'?body.slice(pa,pz):u.text;return !!v&&(c.type==='contains'?t.includes(v):!t.includes(v));}
  case 'nextText':{const g=after.match(/^\s*/u)[0];return !!v&&allowed(g)&&after.slice(g.length).startsWith(v);}case 'prevText':{const g=before.match(/\s*$/u)[0];return !!v&&allowed(g)&&before.slice(0,before.length-g.length).endsWith(v);}
  case 'start':return !before.trim();case 'end':return !after.trim();
  case 'paragraphEnd':{if(absoluteEnd>pz)return false;let tail=body.slice(absoluteEnd,pz);if(u.type==='narration'){const close=u.end-absoluteEnd;if(close>=0&&close<tail.length&&tail[close]==='*')tail=tail.slice(0,close)+tail.slice(close+1);}return /^[\s.!?。！？…~～〜‼⁇⁈⁉"'”’」』)\]]*$/u.test(tail);}
  default:return false;
 }};return cfg.logic==='any'?cfg.conditions.some(check):cfg.conditions.every(check);
}
function applyTokenEdits(text,edits,r){
 let pos=0,out='',count=0;
 for(const e of edits.sort((a,b)=>a.a-b.a||b.z-a.z)){
  if(e.a<pos)continue;let end=e.z,left=out+text.slice(pos,e.a),right=text.slice(end);
  if(e.repl===''&&!e.unit){
   if((r.match||(r.whole?'whole':r.word?'exact':'partial'))==='whole'){end=wholeDeleteEnd(text,end);right=text.slice(end);[left,right]=wholeDeleteJoin(left,right);}
   if(state.deletionCleanup.enabled!==false)[left,right]=cleanDeletedContext(left,right,state.deletionCleanup);
   out=left;pos=text.length-right.length;
  }else{out=left+e.repl;pos=end;}
  count++;
 }let value=out+text.slice(pos);
 if(count&&edits.some(e=>e.repl==='')&&emptyAfterDeletion(value)&&/[\p{L}\p{N}]/u.test(text))value='';
 return {text:value,count};
}
function deleteUnitSpans(text,unit){
 if(unit!=='sentence'&&unit!=='paragraph')return [[0,text.length]];
 const re=unit==='sentence'?/[^\r\n.!?。！？…~～〜‼⁇⁈⁉]+(?:[.!?。！？…~～〜‼⁇⁈⁉]+["'”’」』)\]]*|(?=\r?\n|$))/gu:/[^\r\n]*(?:\r?\n(?![ \t]*\r?\n)[^\r\n]*)*/gu;
 const spans=[...text.matchAll(re)].filter(m=>m[0]).map(m=>[m.index,m.index+m[0].length]);return spans.length?spans:[[0,text.length]];
}
function applyConditionalBody(r,body){
 const tokens=ruleTokens(body),cfg=r.ifRule,contains=['narrationDelete','dialogueDelete'].includes(r.scope),pair=r.scope==='pairDelete',position=r.scope.endsWith('Start')?'start':r.scope.endsWith('End')?'end':'';
 const target=r.scope.startsWith('narration')?'narration':r.scope.startsWith('dialogue')?'dialogue':'all';
 const edits=tokens.map(()=>[]),lines=new Map();
 const elseEdit=m=>cfg.elseMode==='delete'?{...m,repl:''}:cfg.elseMode==='replace'?{...m,repl:String(cfg.elseText??'')}:null;
 for(let i=0;i<tokens.length;i++){
  const u=tokens[i];if(target!=='all'&&u.type!==target)continue;
  const matches=matchRuleSpans(u.text,r,position);
  for(const m of matches){
   const pass=conditionPass(cfg,body,tokens,i,m);
   if(!pass){const e=elseEdit(m);if(e)edits[i].push(e);continue;}
   if(pair){const at=u.start+m.a,z=u.start+m.z;const start=body.lastIndexOf('\n',at-1)+1;let end=body.indexOf('\n',Math.max(at,z-1));if(end<0)end=body.length;else end++;lines.set(start,end);}
   else if(contains){const span=deleteUnitSpans(u.text,r.deleteUnit).find(([a,z])=>m.a>=a&&m.z<=z);if(span)edits[i].push({a:span[0],z:span[1],repl:'',unit:true});}
   else edits[i].push({...m,repl:String(r.repl??'')});
  }
 }
 if(pair&&lines.size)for(let i=0;i<tokens.length;i++){const u=tokens[i];for(const [a,z] of lines){const from=Math.max(0,a-u.start),to=Math.min(u.text.length,z-u.start);if(from<to)edits[i].push({a:from,z:to,repl:'',unit:true});}}
 let count=0;const mapped=tokens.map((u,i)=>{
  // Whole-unit removals take precedence over ELSE token edits and duplicate matches.
  const units=edits[i].filter(e=>e.unit).sort((a,b)=>a.a-b.a||b.z-a.z),merged=[];
  for(const e of units){const last=merged[merged.length-1];if(last&&e.a<=last.z)last.z=Math.max(last.z,e.z);else merged.push({...e});}
  const effective=[...merged,...edits[i].filter(e=>!e.unit&&!merged.some(d=>e.a<d.z&&e.z>d.a))];
  const r2=applyTokenEdits(u.text,effective,r);count+=r2.count;
  if(u.type==='narration')return r2.text.trim()?'*'+r2.text+'*':'';
  return r2.text;
 });
 let joined='',removed=false;
 for(let i=0;i<mapped.length;i++){let chunk=mapped[i];if(!chunk&&tokens[i].text.trim()){removed=true;continue;}
  if(removed&&chunk){if(/[ \t]$/u.test(joined)&&/^[ \t]/u.test(chunk))chunk=chunk.replace(/^[ \t]+/u,'');else if((isWord(joined.slice(-1))&&isWord(chunk[0]))||(joined.endsWith('*')&&chunk.startsWith('*')))joined+=' ';removed=false;}
  joined+=chunk;
 }
 return {text:count?joined:body,count};
}
function conditionalSpeakerPass(r,b){
 const cfg=r.ifRule;if(!cfg?.conditions?.length)return true;
 // A speaker tag has no dialogue/narration position. Only conditions about its body are meaningful.
 if(cfg.conditions.some(c=>!['contains','notContains'].includes(c.type)||c.area!=='bubble')||!['keep',undefined].includes(cfg.elseMode))return false;
 const test=c=>{const v=String(c.value??'');return !!v&&(c.type==='contains'?b.body.includes(v):!b.body.includes(v));};
 return cfg.logic==='any'?cfg.conditions.some(test):cfg.conditions.every(test);
}
function conditionalRule(r,s){return applyConditionalBody(r,s);}
function validateRuleInput(repl){if(!repl.disabled&&repl.value===''){status('단어 치환의 대체어를 입력하거나 동작을 단어 삭제로 선택하세요.');return false;}return true;}
function validateRuleIF(scope,cfg){if(scope==='speakerDelete'&&cfg?.conditions?.length&&(cfg.conditions.some(c=>!['contains','notContains'].includes(c.type)||c.area!=='bubble')||cfg.elseMode!=='keep')){status('화자 말풍선 삭제의 IF는 같은 말풍선의 포함/없음 조건과 ELSE 원문 유지로 설정하세요.');return false;}return true;}
function deleteMatchedUnit(text,r){const unit=r.deleteUnit||'segment';if(unit==='segment')return replaceChunk(text,{...r,repl:''}).count?{text:'',count:1,removed:true}:{text,count:0,removed:false};const spans=[];if(unit==='sentence'){const re=/[^\r\n.!?。！？…~～〜‼⁇⁈⁉]+(?:[.!?。！？…~～〜‼⁇⁈⁉]+["'”’」』)\]]*|(?=\r?\n|$))/gu;for(const m of text.matchAll(re))spans.push([m.index,m.index+m[0].length]);}else{const re=/[^\r\n]*(?:\r?\n(?![ \t]*\r?\n)[^\r\n]*)*/gu;for(const m of text.matchAll(re))if(m[0])spans.push([m.index,m.index+m[0].length]);}if(!spans.length)spans.push([0,text.length]);let out='',last=0,count=0;for(const [start,end] of spans){out+=text.slice(last,start);const fragment=text.slice(start,end);if(replaceChunk(fragment,{...r,repl:''}).count){count++;}else out+=fragment;last=end;}out+=text.slice(last);if(count){if(emptyAfterDeletion(out))out='';out=out.replace(/[ \t]{2,}/gu,' ').replace(/^[ \t]+|[ \t]+$/gu,'');if(unit==='paragraph')out=tidyDeletedParagraphs(out);}return {text:out,count,removed:count>0};}function deletionUnitEditor(host,initialScope,initialUnit){const box=document.createElement('div');box.style.cssText='display:grid;gap:4px;width:100%;min-width:0';const label=document.createElement('label');label.textContent='포함 삭제 단위';label.style.cssText='font-weight:600;font-size:12px';const select=document.createElement('select');select.style.cssText='width:100%;min-width:0;box-sizing:border-box;padding:7px';for(const [value,name] of [['segment','해당 지문/대사 전체 삭제'],['sentence','해당 문장만 삭제'],['paragraph','해당 문단 전체 삭제']]){const option=document.createElement('option');option.value=value;option.textContent=name;select.append(option);}select.value=['segment','sentence','paragraph'].includes(initialUnit)?initialUnit:'segment';box.append(label,select);host.append(box);const sync=(scope)=>{box.hidden=!['narrationDelete','dialogueDelete'].includes(scope);};sync(initialScope);return {sync,get:()=>select.value,set:v=>{select.value=['segment','sentence','paragraph'].includes(v)?v:'segment';}};}
function deleteNarratorBubbles(s){
 const blocks=splitBubbles(s),out=blocks.filter(b=>b.raw||b.speaker!=='');
 const count=blocks.length-out.length;
 if(!count)return {text:s,count:0};
 if(out.length&&!blocks[0].raw&&blocks[0].speaker===''&&!out[0].raw)out[0].prefix=blocks[0].prefix;
 return {text:joinBubbles(out),count};
}
function deleteSpeakerBubbles(s,find){const name=String(find).trim().replace(/^@/u,'').replace(/:\s*$/u,'').trim();if(!name)return {text:s,count:0};const hits=bubbleMarkers(s);let out='',last=0,count=0;for(let i=0;i<hits.length;i++){const m=hits[i];if(m[2].trim()!==name)continue;out+=s.slice(last,m.index);last=i+1<hits.length?hits[i+1].index:s.length;count++;}if(!count)return {text:s,count:0};out+=s.slice(last);return {text:tidyDeletedParagraphs(out),count};}function splitBalancedBubbles(s,target,doFormat=false,rebalance=false,locks=new Set()){
 let original=splitBubbles(s).map((b,i)=>({...b,locked:locks.has(i)}));const originalCount=original.filter(b=>!b.raw||b.body.trim()).length;
 // A single unlabelled response can be split only if its speaker is known.
 if(original.length===1&&original[0].raw&&!original[0].locked&&s.trim()){const name=speakerDecision(s).name;if(name)original=[{prefix:'',speaker:name,body:' '+s.trim(),raw:false}];}
 // Keep the existing behavior unless the optional rebalance mode is enabled.
 const length=t=>Array.from(t.replace(/(?<!\\)\*/gu,'').trim().replace(/\s+/gu,' ')).length;
 const sizes=a=>a.filter(b=>!b.raw||b.body.trim()).map(b=>length(b.body));
 const initialSizes=sizes(original),sameCount=originalCount===target;
 const average=a=>a.reduce((n,x)=>n+x,0)/Math.max(1,a.length);
 const deviation=a=>{const m=Math.max(1,average(a));return a.reduce((n,x)=>n+Math.pow((x-m)/m,2),0);};
 if(sameCount&&(!rebalance||initialSizes.every(x=>Math.abs(x-average(initialSizes))<=average(initialSizes)*0.2)))return {text:s,count:0};
 const blocks=[];
 for(const b of original){
  const prev=blocks[blocks.length-1];
  if(prev&&!prev.locked&&!b.locked&&!prev.raw&&!b.raw&&prev.speaker&&prev.speaker===b.speaker){
   prev.body=prev.body.trimEnd()+'\n\n'+b.body.trimStart();
  }else blocks.push({...b});
 }
 const existing=blocks.filter(b=>!b.raw||b.body.trim()).length;
 target=Math.max(existing,target);
 const infos=blocks.map(b=>{
  const t=b.body,candidates=new Map();
  const add=(a,z,p,inside=false)=>{if(a<=0||z>=t.length||!t.slice(0,a).replace(/\*/g,'').trim()||!t.slice(z).replace(/\*/g,'').trim())return;const old=candidates.get(z);if(!old||p<old.p)candidates.set(z,{a,z,p,inside});};
  if(!b.locked&&!b.raw&&b.speaker!==null){
   let inside=false;const marks=[];
   for(let i=0;i<t.length;i++){if(t[i]==='\\'){i++;continue;}if(t[i]==='*'){marks.push({i,open:!inside});inside=!inside;}}
   if(!inside){
    const protectedAt=i=>{const start=t.lastIndexOf('\n',i-1),end=t.indexOf('\n',i);const line=t.slice(start<0?0:start+1,end<0?t.length:end);return isStandaloneMessage(line)||(activeFormat().protectSpecial&&/^\s*[\[\]>(){}#]/u.test(line));};
    for(let i=0;i<t.length;i++){
     if(t[i]==='\\'){i++;continue;}
     if(t[i]==='*'){inside=!inside;continue;}
     if(/\s/u.test(t[i])){
      let j=i+1;while(j<t.length&&/\s/u.test(t[j]))j++;
      const n=(t.slice(i,j).match(/\n/g)||[]).length;
      if(!protectedAt(i)){
       const sentence=/[.!?。！？…~～]["'”’」』)\]]*$/u.test(t.slice(Math.max(0,i-12),i));
       if(n)add(i,j,(n>=2?0:0.12)+(inside?0.35:0),inside);
       else if(sentence)add(i,j,inside?0.55:0.28,inside);
       
      }
      i=j-1;
     }
    }
    for(const m of marks){
     let a=m.open?m.i:m.i+1,z=a;
     while(a>0&&/\s/u.test(t[a-1]))a--;
     while(z<t.length&&/\s/u.test(t[z]))z++;
     if(!protectedAt(m.i))add(a,z,m.open?0.18:0.45);
    }
   }
  }
  const points=[{a:0,z:0,p:0},...[...candidates.values()].sort((a,b)=>a.z-b.z),{a:t.length,z:t.length,p:0}];
  return {b,t,points,max:Math.min(target,points.length-1),len:length(t)};
 });
 const want=Math.min(target,infos.reduce((n,x)=>n+(x.b.raw&&!x.t.trim()?0:x.max),0));
 if(want<existing)return {text:s,count:0};
 const mean=Math.max(1,infos.reduce((n,x)=>n+x.len,0)/want);
 const options=infos.map(({b,t,points,max})=>{
  if(b.raw&&!t.trim())return [{cost:0,parts:[t],n:0}];
  const end=points.length-1,dp=Array.from({length:max+1},()=>Array(end+1).fill(null));
  dp[0][0]={cost:0,prev:-1};
  const before=points.map(p=>length(t.slice(0,p.a))),after=points.map(p=>length(t.slice(0,p.z)));
  for(let k=1;k<=max;k++)for(let j=k;j<=end;j++)for(let i=k-1;i<j;i++){
   const prev=dp[k-1][i];if(!prev||points[i].z>=points[j].a||!t.slice(points[i].z,points[j].a).replace(/\*/g,'').trim())continue;
   const size=Math.max(1,before[j]-after[i]),cost=prev.cost+Math.pow((size-mean)/mean,2)+(j===end?0:points[j].p*(rebalance?0.15:1));
   if(!dp[k][j]||cost<dp[k][j].cost-1e-9)dp[k][j]={cost,prev:i};
  }
  const result=[];
  for(let k=1;k<=max;k++){if(!dp[k][end])continue;let j=end,parts=[];for(let q=k;q>0;q--){const i=dp[q][j].prev;parts.unshift((points[i].inside?'*':'')+t.slice(points[i].z,points[j].a)+(points[j].inside?'*':''));j=i;}result.push({cost:dp[k][end].cost,parts,n:k});}
  return result;
 });
 let plan=new Map([[0,{cost:0,choices:[]}]]);
 for(const opts of options){const next=new Map();for(const [n,prev] of plan)for(const opt of opts){const k=n+opt.n;if(k>want)continue;const cost=prev.cost+opt.cost;if(!next.has(k)||cost<next.get(k).cost-1e-9)next.set(k,{cost,choices:[...prev.choices,opt]});}plan=next;}
 let actual=want;while(actual>existing&&!plan.has(actual))actual--;
 if(actual<existing||!plan.has(actual))return {text:s,count:0};
 const out=[];infos.forEach(({b},i)=>{const ps=plan.get(actual).choices[i].parts;if(ps.length===1){out.push(b);return;}ps.forEach((p,j)=>out.push({...b,prefix:j?'\n\n':b.prefix,body:' '+p.trim()}));});
 // At the same count, never replace the original with a worse or equally uneven layout.
 if(rebalance&&sameCount&&(actual!==originalCount||deviation(sizes(out))>=deviation(initialSizes)-1e-7))return {text:s,count:0};
 if(doFormat)for(const b of out)if(!b.raw)b.body=formatBubbleBody(b.body);
 const result=joinBubbles(out);
 if(originalCount===1&&actual===1&&splitBubbles(s)[0].raw)return {text:s,count:0};
 return {text:result,count:result===s?0:Math.max(1,Math.abs(originalCount-actual))};
}
function basicDeleteByBubble(s,r){
 let count=0;
 const blocks=splitBubbles(s);
 for(const b of blocks){
  const body=b.body;
  b.body=parts(body).map((p,i)=>{
   if(r.scope!=='all'&&r.scope!==p.type)return p.type==='narration'?'*'+p.text+'*':p.text;
   const x=replaceChunkWithCleanup(p.text,r);count+=x.count;
   let t=x.text;
   if(x.count){
    if(/[\p{L}\p{N}]/u.test(p.text)&&emptyAfterDeletion(t))t='';
    if(state.deletionCleanup.enabled===false)t=cleanDeletion(t);
    if(p.type==='dialogue'&&i>0&&t.trim()&&/^[ \t]/u.test(p.text)&&!/^\s/u.test(t))t=' '+t;
   }
   return p.type==='narration'?(t.trim()?'*'+t+'*':''):t;
  }).join('');
  if(!b.raw&&/^[ \t]+/u.test(body)&&b.body&&!/^\s/u.test(b.body))b.body=body.match(/^[ \t]+/u)[0]+b.body;
 }
 return {text:joinBubbles(blocks),count};
}
function meaningfulBody(body){return parts(body).some(p=>p.text.trim());}
function pruneEmptyBlocks(blocks){
 const out=blocks.filter(b=>meaningfulBody(b.body));
 if(out.length&&out[0]!==blocks[0]&&!out[0].raw)out[0].prefix=blocks[0]?.raw?'':blocks[0]?.prefix||'';
 return out;
}
function pruneEmptyBubbles(s){return joinBubbles(pruneEmptyBlocks(splitBubbles(s)));}
function applyBodyRule(body,r){
 const hasIF=r.ifRule?.conditions?.length>0;
 if(hasIF||!['all','narration','dialogue'].includes(r.scope)){
  const result=applyConditionalBody(r,body);
  if(result.count&&['narrationDelete','dialogueDelete','pairDelete'].includes(r.scope))result.text=tidyDeletedParagraphs(result.text);
  if(result.count&&/^[ \t]+/u.test(body)&&result.text&&!/^\s/u.test(result.text))result.text=body.match(/^[ \t]+/u)[0]+result.text;
  return result;
 }
 let count=0;const mapped=parts(body).map((p,i)=>{
  if(r.scope!=='all'&&r.scope!==p.type)return p.type==='narration'?'*'+p.text+'*':p.text;
  const x=replaceChunkWithCleanup(p.text,r);count+=x.count;let t=x.text;
  if(x.count&&r.repl===''){
   if(/[\p{L}\p{N}]/u.test(p.text)&&emptyAfterDeletion(t))t='';
   if(state.deletionCleanup.enabled===false)t=cleanDeletion(t);
   if(p.type==='dialogue'&&i>0&&t.trim()&&/^[ \t]/u.test(p.text)&&!/^\s/u.test(t))t=' '+t;
  }
  return p.type==='narration'?(t.trim()?'*'+t+'*':''):t;
 }).join('');
 let text=count?mapped:body;
 if(count&&/^[ \t]+/u.test(body)&&text&&!/^\s/u.test(text))text=body.match(/^[ \t]+/u)[0]+text;
 return {text,count};
}
function transform(input){
 let s=input,total=0;const enabled=execution();if(!enabled.words&&!enabled.format&&!enabled.chat)return {text:input,count:0};
 if(enabled.words){
  let blocks=splitBubbles(s);
  for(const r of rulesForRoom()){if(!r.on||typeof r.find!=='string'||!r.find)continue;
   if(r.scope==='speakerDelete'){
    const name=r.find.trim().replace(/^@/u,'').replace(/:\s*$/u,'').trim();if(!name)continue;
    const out=blocks.filter(b=>b.raw||b.speaker!==name||!conditionalSpeakerPass(r,b));total+=blocks.length-out.length;if(out.length&&out[0]!==blocks[0]&&!out[0].raw)out[0].prefix=blocks[0]?.raw?'':blocks[0]?.prefix||'';blocks=out;continue;
   }
   for(const b of blocks){const result=applyBodyRule(b.body,r);b.body=result.text;total+=result.count;}
  }
  s=joinBubbles(pruneEmptyBlocks(blocks));
 }
 if(enabled.format){
  const first=deleteBoundary(s,'first',activeFormat().firstDelete||'off');s=pruneEmptyBubbles(first.text);total+=first.count;
  const last=deleteBoundary(s,'last',activeFormat().lastDelete||'off');s=pruneEmptyBubbles(last.text);total+=last.count;
 }
 if(enabled.chat&&s.trim()){const c=editBubbles(s,activeChat(),enabled.format);s=c.text;total+=c.count;}
 if(enabled.format&&s.trim()){s=joinBubbles(splitBubbles(s).map(b=>({...b,body:formatBubbleBody(b.body)})));s=punctuateDialogue(s);}
 s=pruneEmptyBubbles(s);return {text:s,count:total};
}
function roomId(){return location.pathname.match(/\/rooms\/([a-f0-9-]{20,})/i)?.[1]||null;}function roomData(){try{return JSON.parse(localStorage.getItem(ROOMKEY)||'{}')||{};}catch{return {};}}function config(){return roomData()[roomId()]||{mode:'auto'};}let detectedNames=[];function candidates(){return detectedNames;}async function refreshNames(){const room=roomId(),frame=chatFrame();if(!room||!frame)return;try{const r=await frameCall('names',{},frame);if(room===roomId()&&frame===chatFrame()){detectedNames=Array.isArray(r.names)?r.names:[];renderRoom();}}catch{}}
function activeName(){const c=config();if(c.mode==='fixed'&&c.name)return c.name;const names=candidates();return names.length===1?names[0]:null;}function speakerDecision(s){const c=config();if(c.mode==='fixed'&&c.name)return {name:c.name,reason:'고정 이름'};const names=candidates();const named=[...new Set(bubbleMarkers(s).map(m=>m[2].trim()).filter(n=>n&&n!=='지문'))];if(named.length>1)return {name:null,reason:'다인물'};if(names.length===1)return {name:names[0],reason:'단일 후보'};if(named.length===1&&names.includes(named[0]))return {name:named[0],reason:'화자 일치'};return {name:null,reason:'불확실'};}function saveName(name){const id=roomId();if(!id)throw Error('채팅방 ID를 확인할 수 없습니다.');if(name&&(!name.trim()||name.length>80||/[@:\r\n]/.test(name)))throw Error('올바른 이름을 입력하세요.');const data=roomData();if(name)data[id]={mode:'fixed',name:name.trim()};else delete data[id];localStorage.setItem(ROOMKEY,JSON.stringify(data));renderRoom();}function renderRoom(){const c=config(),names=candidates(),active=activeName();$('zrroomlabel').textContent=roomId()?'현재 방: '+roomId():'채팅방 ID를 찾지 못했습니다.';$('zrcharmode').value=c.mode==='fixed'?'fixed':'auto';const select=$('zrcharselect');select.replaceChildren();for(const n of ['',...new Set([...names,...(c.name?[c.name]:[])])]){const opt=document.createElement('option');opt.value=n;opt.textContent=n||'선택하세요';select.append(opt);}select.value=c.name||active||'';$('zrcharinput').value=c.mode==='fixed'?c.name:'';$('zrcharinfo').textContent=c.mode==='fixed'?'이 방에 고정: '+c.name:active?'자동 감지: '+active:names.length>1?'후보가 여러 명입니다. 필요하면 이름을 고정하세요.':'이름이 감지되지 않았습니다. 필요하면 이름을 고정하세요.';}let categoryEditing=null;function conditionEditor(host,rule,onSave){const cfg=JSON.parse(JSON.stringify(rule.ifRule||{logic:'all',gap:'spaces',elseMode:'keep',elseText:'',conditions:[]}));const wrap=document.createElement('div');wrap.style.cssText='display:grid;gap:6px;padding:8px;border:1px solid #d5d5d5;border-radius:8px;width:100%;min-width:0;box-sizing:border-box';const title=document.createElement('strong');title.textContent='IF 조건부 치환 (선택)';const toggle=document.createElement('input');toggle.type='checkbox';toggle.checked=!!cfg.conditions.length;const titleRow=document.createElement('label');titleRow.style.cssText='display:flex;gap:6px;align-items:center';titleRow.append(toggle,title);const details=document.createElement('div');details.style.cssText='display:grid;gap:6px';const select=(options,value)=>{const el=document.createElement('select');el.style.cssText='display:block;width:100%;min-width:0;box-sizing:border-box;padding:6px';for(const [v,l] of options){const op=document.createElement('option');op.value=v;op.textContent=l;el.append(op);}el.value=value;return el;};const logic=select([['all','모든 조건 AND'],['any','하나 이상 OR']],cfg.logic);const gap=select([['spaces','공백 허용 (줄바꿈 제외)'],['none','공백 없이'],['newline','줄바꿈도 허용']],cfg.gap);const conditions=document.createElement('div');conditions.style.cssText='display:grid;gap:5px';const kinds=[['nextNarration','바로 뒤에 지문'],['nextDialogue','바로 뒤에 대사'],['prevNarration','바로 앞에 지문'],['prevDialogue','바로 앞에 대사'],['contains','특정 단어 포함'],['notContains','특정 단어 없음'],['nextText','뒤에 특정 문구'],['prevText','앞에 특정 문구'],['start','구간 맨 앞'],['end','구간 맨 끝'],['paragraphEnd','문단 마지막']];function draw(){conditions.replaceChildren();for(const c of cfg.conditions){const row=document.createElement('div');row.style.cssText='display:grid;gap:4px;padding:6px;background:#f4f4f4;border-radius:6px;min-width:0';const kind=select(kinds,c.type);kind.onchange=()=>{c.type=kind.value;draw();};const value=document.createElement('input');value.placeholder='조건에 사용할 단어/문구';value.style.cssText='width:100%;min-width:0;box-sizing:border-box';value.value=c.value||'';value.oninput=()=>c.value=value.value;value.hidden=!['contains','notContains','nextText','prevText'].includes(c.type);const area=select([['segment','같은 지문/대사'],['paragraph','같은 문단'],['bubble','같은 말풍선']],c.area||'segment');area.hidden=!['contains','notContains'].includes(c.type);area.onchange=()=>c.area=area.value;const del=document.createElement('button');del.textContent='조건 제거';del.onclick=()=>{cfg.conditions.splice(cfg.conditions.indexOf(c),1);draw();};row.append(kind,value,area,del);conditions.append(row);}}const add=document.createElement('button');add.textContent='+ IF 조건 추가';add.onclick=()=>{cfg.conditions.push({type:'nextNarration',value:'',area:'segment'});draw();};const elseMode=select([['keep','ELSE 원문 유지'],['replace','ELSE 다른 문구로 치환'],['delete','ELSE 찾은 문구 삭제']],cfg.elseMode);const elseText=document.createElement('input');elseText.placeholder='ELSE 대체어';elseText.style.cssText='width:100%;min-width:0;box-sizing:border-box';elseText.value=cfg.elseText||'';elseText.hidden=cfg.elseMode!=='replace';elseMode.onchange=()=>{elseText.hidden=elseMode.value!=='replace';};details.append(logic,gap,conditions,add,elseMode,elseText);toggle.onchange=()=>{details.hidden=!toggle.checked;if(toggle.checked&&!cfg.conditions.length){cfg.conditions.push({type:'nextNarration',value:'',area:'segment'});draw();}};details.hidden=!toggle.checked;draw();wrap.append(titleRow,details);host.append(wrap);const load=(incoming)=>{const fresh=JSON.parse(JSON.stringify(incoming||{logic:'all',gap:'spaces',elseMode:'keep',elseText:'',conditions:[]}));cfg.logic=fresh.logic||'all';cfg.gap=fresh.gap||'spaces';cfg.elseMode=fresh.elseMode||'keep';cfg.elseText=fresh.elseText||'';cfg.conditions=Array.isArray(fresh.conditions)?fresh.conditions:[];toggle.checked=!!cfg.conditions.length;logic.value=cfg.logic;gap.value=cfg.gap;elseMode.value=cfg.elseMode;elseText.value=cfg.elseText;elseText.hidden=cfg.elseMode!=='replace';details.hidden=!toggle.checked;draw();};return Object.assign(()=>{if(!toggle.checked){onSave(null);return true;}if(!cfg.conditions.length){status('IF 조건을 하나 이상 추가하세요.');return false;}if(cfg.conditions.some(c=>['contains','notContains','nextText','prevText'].includes(c.type)&&!c.value.trim())){status('IF 조건의 단어/문구를 입력하세요.');return false;}onSave({logic:logic.value,gap:gap.value,elseMode:elseMode.value,elseText:elseText.value,conditions:structuredClone(cfg.conditions)});return true;},{load});}
function setupScopePicker(select,repl,match){
 const basic=['all','narration','dialogue','narrationStart','narrationEnd','dialogueStart','dialogueEnd'];
 const groups={replace:basic,delete:basic,contains:['narrationDelete','dialogueDelete','pairDelete'],speaker:['speakerDelete']};
 const targets={all:'지문+대사 전체',narration:'지문만',dialogue:'대사만',narrationStart:'지문 맨 앞',narrationEnd:'지문 맨 뒤',dialogueStart:'대사 맨 앞',dialogueEnd:'대사 맨 뒤',narrationDelete:'포함된 지문',dialogueDelete:'포함된 대사',pairDelete:'포함된 지문+대사',speakerDelete:'해당 화자'};
 const wrap=document.createElement('div');wrap.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:5px;min-width:0;width:100%';
 const group=document.createElement('select'),detail=document.createElement('select');
 for(const el of [group,detail])el.style.cssText='width:100%;min-width:0;box-sizing:border-box;padding:7px;margin-top:4px';
 for(const [value,label] of [['replace','단어 치환'],['delete','단어 삭제'],['contains','포함 구간 삭제'],['speaker','화자 말풍선 삭제']]){const op=document.createElement('option');op.value=value;op.textContent=label;group.append(op);}
 const field=(label,el)=>{const l=document.createElement('label');l.textContent=label;l.style.cssText='min-width:0;font-size:11px';l.append(el);return l;};
 const fill=()=>{const prev=select.value;detail.replaceChildren();for(const v of groups[group.value]){const op=document.createElement('option');op.value=v;op.textContent=targets[v];detail.append(op);}detail.value=groups[group.value].includes(prev)?prev:groups[group.value][0];select.value=detail.value;
  if(repl){repl.hidden=group.value!=='replace';repl.disabled=group.value!=='replace';if(repl.disabled)repl.value='';}
  if(match)match.disabled=group.value==='speaker';
 };
 function refresh(){group.value=basic.includes(select.value)?repl?.value?'replace':'delete':select.value==='speakerDelete'?'speaker':'contains';fill();}
 group.onchange=()=>{fill();select.dispatchEvent(new Event('change',{bubbles:true}));};
 detail.onchange=()=>{select.value=detail.value;select.dispatchEvent(new Event('change',{bubbles:true}));};
 select.style.display='none';select.after(wrap);wrap.append(field('동작',group),field('적용 대상',detail));refresh();return {refresh};
}
function renderCategories(){const list=$('zrcategorylist'),rid=roomId(),selected=rid&&Array.isArray(state.categorySelections[rid])?state.categorySelections[rid]:[];list.replaceChildren();$('zrcategorycount').textContent='('+selected.length+'/'+state.categories.length+')';for(const c of state.categories){const wrap=document.createElement('div');wrap.style.cssText='padding:7px 0;border-top:1px solid #eee';const head=document.createElement('div');head.style.cssText='display:flex;gap:6px;align-items:center';const cb=document.createElement('input');cb.type='checkbox';cb.checked=selected.includes(c.id);cb.disabled=!rid;cb.title=rid?'이 채팅방에서 사용':'채팅방 ID가 확인되지 않았습니다';cb.onchange=()=>{if(!rid)return;const current=new Set(Array.isArray(state.categorySelections[rid])?state.categorySelections[rid]:[]);cb.checked?current.add(c.id):current.delete(c.id);state.categorySelections[rid]=[...current];persist();renderCategories();};const name=document.createElement('span');name.textContent=c.name+' ('+c.rules.length+')';name.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere;font-weight:600';const edit=document.createElement('button');edit.textContent=categoryEditing===c.id?'접기':'관리';edit.onclick=()=>{categoryEditing=categoryEditing===c.id?null:c.id;renderCategories();};head.append(cb,name,edit);wrap.append(head);if(categoryEditing===c.id){const body=document.createElement('div');body.style.cssText='margin:8px 0 0 20px;display:grid;gap:6px';const rename=document.createElement('input');rename.value=c.name;rename.placeholder='카테고리 이름';rename.style.padding='6px';const save=document.createElement('button');save.textContent='이름 저장';save.onclick=()=>{const v=rename.value.trim();if(!v){status('카테고리 이름을 입력하세요.');return;}c.name=v;persist();renderCategories();};const renameRow=document.createElement('div');renameRow.style.cssText='display:flex;gap:5px';renameRow.append(rename,save);body.append(renameRow);for(const r of c.rules){const row=document.createElement('div');row.style.cssText='display:flex;align-items:center;gap:5px';const on=document.createElement('input');on.type='checkbox';on.checked=r.on!==false;on.onchange=()=>{r.on=on.checked;persist();};const desc=document.createElement('span');desc.style.cssText='flex:1;overflow-wrap:anywhere';desc.textContent=r.find+' → '+(r.repl||'(삭제)');const change=document.createElement('button');change.textContent='수정';change.onclick=()=>{const existing=row.nextElementSibling?.matches('[data-rule-edit]')?row.nextElementSibling:null;if(existing){existing.remove();change.textContent='수정';return;}change.textContent='닫기';const form=document.createElement('div');form.dataset.ruleEdit='1';form.style.cssText='display:grid;gap:5px;padding:7px;border:1px solid #ddd;border-radius:6px;width:100%';const fi=document.createElement('input');fi.value=r.find;fi.placeholder='찾을 단어';const ri=document.createElement('input');ri.value=r.repl;ri.placeholder='대체어 (빈칸이면 삭제)';const sc=document.createElement('select');for(const [v,l] of [['all','지문+대사 전체'],['narration','지문만'],['dialogue','대사만'],['narrationStart','지문 맨 앞'],['narrationEnd','지문 맨 뒤'],['dialogueStart','대사 맨 앞'],['dialogueEnd','대사 맨 뒤'],['narrationDelete','포함 지문 삭제'],['dialogueDelete','포함 대사 삭제'],['pairDelete','포함 대사+지문 삭제'],['speakerDelete','특정 인물 말풍선 삭제']]){const opt=document.createElement('option');opt.value=v;opt.textContent=l;sc.append(opt);}sc.value=r.scope||'all';const ma=document.createElement('select');for(const [v,l] of [['partial','부분 일치'],['exact','완전 일치'],['whole','단어 전체']]){const opt=document.createElement('option');opt.value=v;opt.textContent=l;ma.append(opt);}ma.value=r.match||'partial';const deletionEditor=deletionUnitEditor(form,sc.value,r.deleteUnit);sc.onchange=()=>deletionEditor.sync(sc.value);const save=document.createElement('button');save.textContent='수정 저장';form.append(fi,ri,sc,ma);setupScopePicker(sc,ri,ma);let draftIfRule=r.ifRule;const saveCondition=conditionEditor(form,r,v=>draftIfRule=v);form.append(save);save.onclick=()=>{if(!fi.value.trim()){fi.focus();status('찾을 단어를 입력하세요.');return;}if(!validateRuleInput(ri)||!saveCondition()||!validateRuleIF(sc.value,draftIfRule))return;Object.assign(r,{find:fi.value.trim(),repl:ri.value,scope:sc.value,match:ma.value,deleteUnit:deletionEditor.get(),ifRule:draftIfRule});persist();renderCategories();status('카테고리 규칙을 수정했습니다.');};row.after(form);};const del=document.createElement('button');del.textContent='×';del.onclick=()=>{if(!confirm('이 규칙을 삭제하시겠습니까?'))return;c.rules.splice(c.rules.indexOf(r),1);persist();renderCategories();};row.append(on,desc,change,del);body.append(row);}const ruleForm=document.createElement('div');ruleForm.style.cssText='display:grid;gap:5px;padding:7px;border:1px solid #e5e7eb;border-radius:7px';const findInput=document.createElement('input');findInput.placeholder='찾을 단어/문구';findInput.style.cssText='padding:7px;min-width:0';const replInput=document.createElement('input');replInput.placeholder='대체어 (비우면 삭제)';replInput.style.cssText='padding:7px;min-width:0';const scopeInput=document.createElement('select');for(const [value,label] of [['all','지문+대사 전체'],['narration','지문만'],['dialogue','대사만'],['narrationStart','지문 맨 앞'],['narrationEnd','지문 맨 뒤'],['dialogueStart','대사 맨 앞'],['dialogueEnd','대사 맨 뒤'],['narrationDelete','포함 지문 삭제'],['dialogueDelete','포함 대사 삭제'],['pairDelete','포함 대사+지문 삭제'],['speakerDelete','특정 인물 말풍선 삭제']]){const o=document.createElement('option');o.value=value;o.textContent=label;scopeInput.append(o);}const matchInput=document.createElement('select');for(const [value,label] of [['partial','부분 일치'],['exact','완전 일치'],['whole','단어 전체']]){const o=document.createElement('option');o.value=value;o.textContent=label;matchInput.append(o);}const selects=document.createElement('div');selects.style.cssText='display:flex;gap:5px';scopeInput.style.cssText='flex:1;min-width:0';matchInput.style.cssText='flex:1;min-width:0';selects.append(scopeInput,matchInput);const categoryPicker=setupScopePicker(scopeInput,replInput,matchInput);const categoryDeletionEditor=deletionUnitEditor(ruleForm,scopeInput.value,'segment');scopeInput.onchange=()=>categoryDeletionEditor.sync(scopeInput.value);const add=document.createElement('button');add.textContent='+ 이 카테고리에 규칙 추가';add.onclick=()=>{const find=findInput.value.trim();if(!find){findInput.focus();status('카테고리의 찾을 단어/문구를 입력하세요.');return;}if(!validateRuleInput(replInput)||!saveNewCondition()||!validateRuleIF(scopeInput.value,newIfRule))return;c.rules.push({id:String(Date.now()+Math.random()),find,repl:replInput.value,scope:scopeInput.value,match:matchInput.value,deleteUnit:categoryDeletionEditor.get(),ifRule:newIfRule,on:true});persist();render();status('카테고리에 규칙을 추가했습니다.');};ruleForm.append(findInput,replInput,selects);let newIfRule=null;const saveNewCondition=conditionEditor(ruleForm,{},v=>newIfRule=v);ruleForm.append(add);const remove=document.createElement('button');remove.textContent='카테고리 삭제';remove.onclick=()=>{if(!confirm('카테고리와 포함된 규칙을 모두 삭제하시겠습니까?'))return;state.categories=state.categories.filter(x=>x.id!==c.id);for(const id of Object.keys(state.categorySelections))if(Array.isArray(state.categorySelections[id]))state.categorySelections[id]=state.categorySelections[id].filter(x=>x!==c.id);categoryEditing=null;persist();render();};body.append(ruleForm,remove);wrap.append(body);}list.append(wrap);}}function renderExecution(){const e=execution();for(const key of ['words','format','chat'])$('zrexec'+key).checked=e[key];const n=Object.values(e).filter(Boolean).length;$('zrexecbadge').textContent=n+'/3';$('zrexecstatus').textContent=n+'개 활성화';}function render(){renderExecution();renderCategories();for(const [id,key] of [['zrcleanupenabled','enabled'],['zrcleanuppunctuation','punctuation'],['zrcleanupbrackets','brackets'],['zrcleanupspaces','spaces']])$(id).checked=state.deletionCleanup[key]!==false;$('zrcleanupmode').value=state.deletionCleanup.mode||'safe';const roomAvailable=!!roomId();$('zrformatscope').value=scoped('format')?'room':'global';$('zrchatscope').value=scoped('chat')?'room':'global';$('zrformatscope').querySelector('[value="room"]').disabled=!roomAvailable;$('zrchatscope').querySelector('[value="room"]').disabled=!roomAvailable;$('zrformatcopy').disabled=!roomAvailable;$('zrchatcopy').disabled=!roomAvailable;const c=activeChat(),f=activeFormat();$('zrnarratormode').value=c.narratorMode;$('zrbubblemode').value=c.bubbleMode;$('zrcountsettings').hidden=c.bubbleMode!=='count';$('zrsplitcount').value=String(c.splitCount);$('zrsplitbalance').checked=c.splitBalance===true;$('zrpairmerge').checked=c.pairMerge===true;$('zrmode').value=state.mode;$('zrfirstdeleteunit').value=f.firstDelete;$('zrlastdeleteunit').value=f.lastDelete;$('zrdialogueperiod').checked=f.dialoguePeriod===true;$('zrspacing').value=f.spacing;$('zrparagraphs').value=f.paragraphs;$('zrparagraphnarration').value=f.paragraphNarration;$('zrprotectspecial').checked=f.protectSpecial===true;$('zrcount').textContent=String(state.rules.length+currentRoomRules().length);$('zrglobalcount').textContent='('+state.rules.length+')';$('zrroomcount').textContent='('+currentRoomRules().length+')';$('zrruleroom').querySelector('option[value="room"]').disabled=!roomId();if(!roomId()&&$('zrruleroom').value==='room')$('zrruleroom').value='global';const draw=(list,kind,wrapId)=>{const wrap=$(wrapId);wrap.replaceChildren();if(!list.length){const empty=document.createElement('div');empty.textContent=kind==='room'?'이 채팅방에 저장된 규칙이 없습니다.':'공통 규칙이 없습니다.';empty.style.cssText='padding:12px 3px;color:#777;font-size:11px';wrap.append(empty);}for(const r of list){const line=document.createElement('div');line.style.cssText='display:flex;gap:5px;align-items:center;padding:8px 0;border-bottom:1px solid #eee';const check=document.createElement('input');check.type='checkbox';check.checked=r.on;check.setAttribute('aria-label','규칙 활성화');check.onchange=()=>{r.on=check.checked;persist();};const desc=document.createElement('div');desc.style.cssText='flex:1;min-width:0;overflow-wrap:anywhere';const main=document.createElement('div');main.style.fontWeight='600';main.textContent=r.find+' → '+(r.repl||'(삭제)');const sub=document.createElement('div');sub.style.cssText='font-size:10px;color:#777';sub.textContent=({all:'전체',narration:'지문만',dialogue:'대사만',narrationStart:'지문 맨 앞',narrationDelete:'포함 지문 삭제',dialogueDelete:'포함 대사 삭제',pairDelete:'포함 대사+지문 삭제',speakerDelete:'특정 인물 말풍선 삭제',narrationEnd:'지문 맨 뒤',dialogueStart:'대사 맨 앞',dialogueEnd:'대사 맨 뒤'}[r.scope])+(r.deleteUnit&&r.deleteUnit!=='segment'&&['narrationDelete','dialogueDelete'].includes(r.scope)?' · '+(r.deleteUnit==='sentence'?'문장만':'문단 전체'):'')+(r.match==='whole'?' · 단어 전체':r.match==='exact'?' · 완전 일치':' · 부분 일치');desc.append(main,sub);const edit=document.createElement('button');edit.textContent='수정';edit.onclick=()=>{$('zrfind').value=r.find;$('zrrepl').value=r.repl;$('zrscope').value=r.scope;$('zrmatch').value=r.match;$('zrruleroom').value=kind;editDraft={id:r.id,kind,room:roomId()};$('zradd').textContent='저장';$('zrcanceledit').hidden=false;saveGlobalCondition.load(r.ifRule);globalDeletionEditor.set(r.deleteUnit);globalDeletionEditor.sync(r.scope);globalScopePicker.refresh();status('원래 규칙은 유지 중입니다. 수정 후 저장을 누르세요.');};const del=document.createElement('button');del.textContent='×';del.title='이 규칙 삭제';del.style.cssText='font-size:18px;min-width:30px';del.onclick=()=>{const index=list.indexOf(r);undoRule={rule:r,index,kind,room:roomId()};list.splice(index,1);persist();render();status('규칙을 삭제했습니다.');};line.append(check,desc,edit,del);wrap.append(line);}};draw(state.rules,'global','zrglobalrules');draw(currentRoomRules(),'room','zrroomrules');}$('zrtabwords').onclick=()=>{ $('zrwordpane').hidden=false;$('zrformatpane').hidden=true;$('zrchatpane').hidden=true;$('zrtabchat').classList.remove('zrprimary');$('zrtabwords').classList.add('zrprimary');$('zrtabformat').classList.remove('zrprimary');};$('zrtabformat').onclick=()=>{ $('zrwordpane').hidden=true;$('zrformatpane').hidden=false;$('zrchatpane').hidden=true;$('zrtabchat').classList.remove('zrprimary');$('zrtabformat').classList.add('zrprimary');$('zrtabwords').classList.remove('zrprimary');};$('zrtabchat').onclick=()=>{$('zrwordpane').hidden=true;$('zrformatpane').hidden=true;$('zrchatpane').hidden=false;$('zrtabwords').classList.remove('zrprimary');$('zrtabformat').classList.remove('zrprimary');$('zrtabchat').classList.add('zrprimary');renderRoom();refreshNames();};$('zrcharselect').onchange=()=>{$('zrcharinput').value=$('zrcharselect').value;};$('zrcharmode').onchange=()=>{if($('zrcharmode').value==='auto'){try{saveName('');status('자동 감지로 변경했습니다.');}catch(e){status(e.message);}}else{status('후보를 선택하거나 이름을 입력한 뒤 고정 버튼을 눌러주세요.');}};$('zrcharsave').onclick=()=>{try{saveName($('zrcharinput').value.trim()||$('zrcharselect').value);status('현재 채팅방에 이름을 고정했습니다.');}catch(e){status(e.message);}};$('zrcharreset').onclick=()=>{try{saveName('');status('현재 채팅방 고정을 해제했습니다.');}catch(e){status(e.message);}};function changeScope(type,enabled,copy){const r=roomPreferences();if(!r){status('채팅방 ID를 확인할 수 없습니다.');render();return;}if(enabled){if(!r[type]||copy)r[type]=structuredClone(type==='format'?state.format:state.chat||{});}else delete r[type];persist();render();status((type==='format'?'문장 정리':'말풍선 편집')+(enabled?' 방 전용 설정을 사용합니다.':' 공통 설정을 사용합니다.'));}$('zrformatscope').onchange=()=>changeScope('format',$('zrformatscope').value==='room',false);$('zrchatscope').onchange=()=>changeScope('chat',$('zrchatscope').value==='room',false);$('zrformatcopy').onclick=()=>changeScope('format',true,true);$('zrchatcopy').onclick=()=>changeScope('chat',true,true);for(const key of ['words','format','chat'])$('zrexec'+key).onchange=()=>saveExecution(key,$('zrexec'+key).checked);for(const [id,key] of [['zrcleanupenabled','enabled'],['zrcleanuppunctuation','punctuation'],['zrcleanupbrackets','brackets'],['zrcleanupspaces','spaces']])$(id).onchange=()=>{state.deletionCleanup[key]=$(id).checked;persist();};$('zrcleanupmode').onchange=()=>{state.deletionCleanup.mode=$('zrcleanupmode').value;persist();};for(const [id,key] of [['zrnarratormode','narratorMode'],['zrbubblemode','bubbleMode'],['zrsplitcount','splitCount'],['zrsplitbalance','splitBalance'],['zrpairmerge','pairMerge']])$(id).onchange=()=>{const el=$(id);activeChat()[key]=el.type==='checkbox'?el.checked:key==='splitCount'?Number(el.value):el.value;$('zrcountsettings').hidden=activeChat().bubbleMode!=='count';persist();};
for(const [id,key] of [['zrspacing','spacing'],['zrparagraphnarration','paragraphNarration'],['zrparagraphs','paragraphs'],['zrfirstdeleteunit','firstDelete'],['zrlastdeleteunit','lastDelete'],['zrdialogueperiod','dialoguePeriod'],['zrprotectspecial','protectSpecial']])$(id).onchange=()=>{const el=$(id),f=activeFormat();f[key]=el.type==='checkbox'?el.checked:el.value;if(key==='spacing')f.attachDialogue=f.spacing==='attach';persist();};$('zrmode').onchange=()=>{state.mode=$('zrmode').value;persist();status(state.mode==='auto'?'자동반영: 제타 저장 버튼까지 누릅니다.':'수동반영: 제타 저장 버튼을 직접 누릅니다.');};$('zrcategoryadd').onclick=()=>{const name=$('zrcategorynew').value.trim();if(!name){status('카테고리 이름을 입력하세요.');return;}const id=String(Date.now())+Math.random();state.categories.push({id,name,rules:[]});$('zrcategorynew').value='';categoryEditing=id;persist();render();status('카테고리를 생성했습니다. 기본 OFF 상태입니다.');};let globalIfRule=null;const addButton=$('zradd');const addParent=addButton.parentElement;const ifMount=document.createElement('div');ifMount.style.cssText='width:100%;min-width:0;box-sizing:border-box;margin:8px 0';addParent.parentElement.insertBefore(ifMount,addParent.nextSibling);const globalScopePicker=setupScopePicker($('zrscope'),$('zrrepl'),$('zrmatch'));const globalDeletionEditor=deletionUnitEditor(ifMount,$('zrscope').value,'segment');$('zrscope').onchange=()=>globalDeletionEditor.sync($('zrscope').value);const saveGlobalCondition=conditionEditor(ifMount,{},v=>globalIfRule=v);function resetRuleDraft(){editDraft=null;$('zradd').textContent='추가';$('zrcanceledit').hidden=true;$('zrfind').value='';$('zrrepl').value='';$('zrmatch').value='partial';saveGlobalCondition.load(null);globalDeletionEditor.set('segment');globalScopePicker.refresh();globalDeletionEditor.sync($('zrscope').value);}
$('zrcanceledit').onclick=()=>{resetRuleDraft();status('수정을 취소했습니다. 원본 규칙은 유지됩니다.');};
function saveRuleTransaction(draft,kind,id,values){
 if(kind==='room'&&!id)return {ok:false,error:'현재 채팅방을 확인할 수 없습니다.'};
 let source=null,index=-1,old=null;
 if(draft){
  if(draft.room!==id&&(draft.kind==='room'||kind==='room'))return {ok:false,error:'채팅방이 바뀌었습니다. 수정 취소 후 다시 선택하세요.'};
  source=draft.kind==='room'?state.roomRules[draft.room]:state.rules;
  index=Array.isArray(source)?source.findIndex(r=>r.id===draft.id):-1;
  if(index<0)return {ok:false,error:'원래 규칙을 찾지 못했습니다. 수정 취소 후 다시 선택하세요.'};
  old=source[index];
 }
 const dest=kind==='room'?(state.roomRules[id]||(state.roomRules[id]=[])):state.rules;
 const updated={...(old||{id:String(Date.now()+Math.random()),on:true}),...values};
 if(source===dest)source[index]=updated;
 else{dest.push(updated);if(source)source.splice(index,1);}
 return {ok:true,edited:!!old};
}
$('zradd').onclick=()=>{const find=$('zrfind').value;if(!find){status('찾을 단어/문구를 입력하세요.');return;}const kind=$('zrruleroom').value,id=roomId(),scope=$('zrscope').value;if(!validateRuleInput($('zrrepl'))||!saveGlobalCondition()||!validateRuleIF(scope,globalIfRule))return;const result=saveRuleTransaction(editDraft,kind,id,{find,repl:$('zrrepl').value,scope,match:$('zrmatch').value,deleteUnit:globalDeletionEditor.get(),ifRule:globalIfRule});if(!result.ok){status(result.error);return;}persist();resetRuleDraft();render();status(result.edited?'기존 규칙을 수정했습니다.':kind==='room'?'이 채팅방 전용 규칙이 저장됐습니다.':'공통 규칙이 저장됐습니다.');};$('zrrestore').onclick=()=>{if(!undoRule){status('복원할 규칙이 없습니다.');return;}const u=undoRule;const list=u.kind==='room'?(state.roomRules[u.room]||(state.roomRules[u.room]=[])):state.rules;list.splice(Math.min(u.index,list.length),0,u.rule);undoRule=null;persist();render();status('규칙을 복원했습니다.');};$('zrclear').onclick=()=>{const kind=$('zrruleroom').value,id=roomId(),list=kind==='room'?currentRoomRules():state.rules;if(!list.length)return;if(!confirm(kind==='room'?'이 채팅방 전용 규칙을 모두 삭제하시겠습니까?':'모든 채팅방에 적용되는 공통 규칙을 전부 삭제하시겠습니까?'))return;undoRule=null;if(kind==='room'){if(id)state.roomRules[id]=[];}else state.rules=[];persist();render();status('선택한 범위의 규칙을 모두 삭제했습니다.');};let busy=false,undoFrame=null,undoRoom=null;
async function perform(apply){
 if(busy)return;busy=true;
 const room=roomId(),frame=chatFrame();
 try{
  if(!room)throw Error('채팅방을 확인할 수 없습니다.');
  if(!Object.values(execution()).some(Boolean)){status('실행할 기능을 하나 이상 선택하세요.');return;}
  status('편집창 확인 중…');
  const snap=await frameCall('open',{},frame);
  const sameRoom=()=>room===roomId()&&frame===chatFrame();
  if(!sameRoom())throw Error('채팅방이 변경됐습니다.');
  detectedNames=Array.isArray(snap.names)?snap.names:[];
  const r=transform(snap.value);
  previewText=r.text;$('zrresult').hidden=false;
  const stats=v=>splitBubbles(v).filter(b=>!b.raw||b.body.trim()).map(bubbleSize);
  const beforeSizes=stats(snap.value),afterSizes=stats(r.text),c=activeChat();
  const targetNote=execution().chat&&c.bubbleMode==='count'&&afterSizes.length!==c.splitCount?'\n목표 '+c.splitCount+'개: 화자/병합 보호/안전한 분할 경계로 인해 실제 '+afterSizes.length+'개':'';
  const summary='말풍선 '+beforeSizes.length+'개 → '+afterSizes.length+'개\n분량: '+beforeSizes.join(' / ')+' → '+afterSizes.join(' / ')+'자'+targetNote;
  if(r.text===snap.value){
   $('zrresult').textContent=summary+'\n\n현재 설정에 해당하는 수정 사항이 없습니다.';
   if(snap.owned)await frameCall('cancel',{id:snap.id,before:snap.value},frame);
   status('변경할 내용이 없습니다. 저장하지 않았습니다.');return;
  }
  if(!r.text.trim()){
   $('zrresult').textContent='삭제 후 남는 내용이 없습니다.';
   if(snap.owned)await frameCall('cancel',{id:snap.id,before:snap.value},frame);
   status('빈 메시지는 반영하지 않았습니다.');return;
  }
  
  $('zrresult').textContent=summary+'\n\n'+r.text.slice(0,2000)+(r.text.length>2000?'\n… 미리보기 일부만 표시':'');
  status('말풍선 '+beforeSizes.length+' → '+afterSizes.length+'개 · 전체 '+snap.value.length+' → '+r.text.length+'자');
  if(!apply)return;
  if(!sameRoom())throw Error('채팅방이 변경됐습니다.');
  const result=await frameCall('apply',{id:snap.id,before:snap.value,after:r.text,auto:state.mode==='auto'},frame);
  undoFrame=frame;undoRoom=room;
  status(result.saved?r.count+'곳 수정 · 제타 저장 버튼 클릭 (서버 반영은 화면에서 확인)':r.count+'곳 편집창에 반영 · 제타 저장 버튼은 직접 눌러주세요.');
 }catch(e){status('반영/저장 중단: '+e.message);}finally{busy=false;}
}
$('zrpreview').onclick=()=>perform(false);$('zrapply').onclick=$('zrquick').onclick=()=>perform(true);
$('zrundo').onclick=async()=>{if(busy)return;busy=true;try{if(!undoFrame||undoFrame!==chatFrame()||undoRoom!==roomId())throw Error('되돌릴 변경 사항이 없습니다.');await frameCall('undo',{},undoFrame);undoFrame=null;status('편집창의 직전 변경을 복원했습니다. 저장 전 상태입니다.');}catch(e){status('되돌리기 불가: '+e.message);}finally{busy=false;}};
let panelSize=null,panelAnchor=null,closedByUser=false,lastGoodPosition=null;try{const p=JSON.parse(localStorage.getItem('zeta-text-flip-size-top-v2')||'null');if(p&&Number.isFinite(p.w)&&Number.isFinite(p.h)&&p.w>0&&p.h>0)panelSize=p;}catch{}
function panelViewport(){return {x:0,y:0,w:Math.min(innerWidth,document.documentElement.clientWidth||innerWidth),h:Math.min(innerHeight,document.documentElement.clientHeight||innerHeight)};}
function usableViewport(v){return Number.isFinite(v.w)&&Number.isFinite(v.h)&&v.w>=48&&v.h>=48;}
function safePanelPosition(v,w,h,x,y){const pad=4,loX=v.x+pad,loY=v.y+pad,hiX=Math.max(loX,v.x+v.w-w-pad),hiY=Math.max(loY,v.y+v.h-h-pad);return {x:Math.max(loX,Math.min(hiX,Number.isFinite(x)?x:hiX)),y:Math.max(loY,Math.min(hiY,Number.isFinite(y)?y:Math.min(v.y+90,hiY)))};}function fitPanel(anchor){if(closedByUser||!root.isConnected||!roomId())return;const v=panelViewport();if(!usableViewport(v))return;const expanded=!collapsed&&!minimized,r=root.getBoundingClientRect(),a=anchor||((r.width>=1&&r.height>=1)?{x:r.left,y:r.top}:lastGoodPosition)||{x:v.w-48,y:90};root.style.setProperty('box-sizing','border-box','important');root.style.setProperty('max-width',Math.max(1,v.w-8)+'px','important');root.style.setProperty('max-height',Math.max(1,v.h-8)+'px','important');if(expanded){const w=Math.min(panelSize?.w||350,Math.max(1,v.w-8)),headH=Math.max(40,$('zrhead').offsetHeight+8),minH=Math.min(150,Math.max(1,v.h-8));const y=Math.max(v.y+4,Math.min(a.y,v.y+v.h-minH-4));const h=Math.max(1,v.y+v.h-y-4);root.style.width=w+'px';root.style.setProperty('max-height',h+'px','important');root.style.height=panelSize?Math.min(panelSize.h,h)+'px':'';root.style.minHeight='0';root.style.minWidth='0';$('zrhead').style.setProperty('flex-shrink','0','important');$('zrbody').style.setProperty('min-height','0','important');$('zrbody').style.setProperty('overflow-y','auto','important');clampPosition(a.x,y);return;}clampPosition(a.x,a.y);}function syncPanelSize(anchor){const expanded=!collapsed&&!minimized;root.style.display=expanded?'flex':'block';root.style.flexDirection=expanded?'column':'';root.style.width=expanded?(panelSize?panelSize.w+'px':'min(350px,calc(100vw - 20px))'):minimized?'28px':'max-content';root.style.height=expanded&&panelSize?Math.min(panelSize.h,Math.max(120,innerHeight-12))+'px':'';root.style.maxHeight='calc(100dvh - 12px)';$('zrresize').hidden=!expanded;fitPanel(anchor);}$('zrexpand').onclick=()=>{const r=root.getBoundingClientRect();const here={x:r.left,y:r.top};if(collapsed){panelAnchor=here;refreshNames();}collapsed=!collapsed;$('zrbody').hidden=collapsed;$('zrexpand').textContent=collapsed?'설정':'접기';syncPanelSize(collapsed?(panelAnchor||here):here);if(collapsed)panelAnchor=null;};$('zrclose').onclick=()=>{closedByUser=true;root.remove();};let minimized=false;function setMinimized(on){const r=root.getBoundingClientRect();const anchor={x:r.left,y:r.top};minimized=on;$('zrhead').hidden=on;$('zrbody').hidden=on||collapsed;$('zrbubble').hidden=!on;root.style.width=on?'28px':collapsed?'max-content':panelSize?panelSize.w+'px':'min(350px,calc(100vw - 20px))';root.style.height=on?'28px':!collapsed&&panelSize?Math.min(panelSize.h,Math.max(120,innerHeight-12))+'px':'';root.style.maxHeight='calc(100dvh - 12px)';root.style.borderRadius=on?'50%':'13px';root.style.overflow='hidden';root.style.display=on||collapsed?'block':'flex';root.style.flexDirection=on||collapsed?'':'column';$('zrresize').hidden=on||collapsed;fitPanel(anchor);}$('zrmin').onclick=()=>setMinimized(true);const POSKEY='zeta-text-flip-position-top-v2';function clampPosition(x,y){const v=panelViewport();if(!usableViewport(v))return;const r=root.getBoundingClientRect(),p=safePanelPosition(v,r.width||28,r.height||28,x,y);root.style.left=p.x+'px';root.style.top=p.y+'px';root.style.right='auto';root.style.bottom='auto';lastGoodPosition=p;}function savePosition(){const v=panelViewport(),r=root.getBoundingClientRect();if(!usableViewport(v)||r.width<1||r.height<1||r.left<v.x||r.top<v.y||r.right>v.x+v.w+1||r.bottom>v.y+v.h+1)return;try{localStorage.setItem(POSKEY,JSON.stringify({x:r.left,y:r.top}));}catch{}}function restorePosition(){try{const p=JSON.parse(localStorage.getItem(POSKEY)||'null');if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y))clampPosition(p.x,p.y);}catch{}}const resizeHandle=$('zrresize');let resizing=null,resizeFrame=0,pendingSize=null;
function resizeGeometry(v,start,x,y){
 const maxW=Math.max(1,v.w-8),maxH=Math.max(1,v.h-8);
 const w=Math.round(Math.min(maxW,Math.max(Math.min(200,maxW),start.w+x-start.x)));
 const h=Math.round(Math.min(maxH,Math.max(Math.min(140,maxH),start.h+y-start.y)));
 return {w,h,x:Math.max(v.x+4,Math.min(start.left,v.x+v.w-w-4)),y:Math.max(v.y+4,Math.min(start.top,v.y+v.h-h-4))};
}
function applyResize(){resizeFrame=0;if(!pendingSize||!resizing)return;const p=pendingSize;pendingSize=null;panelSize={w:p.w,h:p.h};fitPanel({x:p.x,y:p.y});}
function beginResize(id,x,y){if(collapsed||minimized||resizing)return false;const r=root.getBoundingClientRect();resizing={id,x,y,w:r.width,h:r.height,left:r.left,top:r.top};return true;}
function moveResize(id,x,y){if(!resizing||id!==resizing.id)return;const v=panelViewport();if(!usableViewport(v))return;pendingSize=resizeGeometry(v,resizing,x,y);if(!resizeFrame)resizeFrame=requestAnimationFrame(applyResize);}
function finishResize(id){if(!resizing||id!==resizing.id)return;if(resizeFrame)cancelAnimationFrame(resizeFrame);applyResize();resizing=null;try{if(panelSize)localStorage.setItem('zeta-text-flip-size-top-v2',JSON.stringify(panelSize));}catch{}savePosition();}
resizeHandle.addEventListener('pointerdown',e=>{if(!beginResize(e.pointerId,e.clientX,e.clientY))return;e.preventDefault();e.stopPropagation();try{resizeHandle.setPointerCapture(e.pointerId);}catch{}});
window.addEventListener('pointermove',e=>{if(resizing&&resizing.id===e.pointerId){e.preventDefault();moveResize(e.pointerId,e.clientX,e.clientY);}},{capture:true,passive:false});
window.addEventListener('pointerup',e=>finishResize(e.pointerId),true);
window.addEventListener('pointercancel',e=>finishResize(e.pointerId),true);
resizeHandle.addEventListener('lostpointercapture',e=>finishResize(e.pointerId));
// Touch fallback for browsers that cancel pointer capture on nested scrolling.
resizeHandle.addEventListener('touchstart',e=>{if(resizing||e.touches.length!==1)return;const t=e.changedTouches[0];if(beginResize('touch:'+t.identifier,t.clientX,t.clientY)){e.preventDefault();e.stopPropagation();}},{passive:false});
window.addEventListener('touchmove',e=>{if(!resizing||typeof resizing.id!=='string')return;for(const t of e.changedTouches)if(resizing.id==='touch:'+t.identifier){e.preventDefault();moveResize(resizing.id,t.clientX,t.clientY);break;}},{capture:true,passive:false});
for(const type of ['touchend','touchcancel'])window.addEventListener(type,e=>{for(const t of e.changedTouches)finishResize('touch:'+t.identifier);},true);
let bubbleDrag=null,bubbleMoved=false;const bubble=$('zrbubble');bubble.addEventListener('pointerdown',e=>{const r=root.getBoundingClientRect();bubbleDrag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top};bubbleMoved=false;bubble.setPointerCapture(e.pointerId);});bubble.addEventListener('pointermove',e=>{if(!bubbleDrag)return;const dx=e.clientX-bubbleDrag.x,dy=e.clientY-bubbleDrag.y;if(Math.abs(dx)+Math.abs(dy)>6)bubbleMoved=true;if(!bubbleMoved)return;clampPosition(bubbleDrag.left+dx,bubbleDrag.top+dy);});bubble.addEventListener('pointerup',()=>{if(bubbleMoved)savePosition();bubbleDrag=null;});bubble.addEventListener('pointercancel',()=>{bubbleDrag=null;});bubble.onclick=()=>{if(bubbleMoved){bubbleMoved=false;return;}setMinimized(false);};let drag=null;const head=$('zrhead');head.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;const rect=root.getBoundingClientRect();drag={x:e.clientX,y:e.clientY,left:rect.left,top:rect.top};head.setPointerCapture(e.pointerId);});head.addEventListener('pointermove',e=>{if(!drag)return;const a={x:drag.left+e.clientX-drag.x,y:drag.top+e.clientY-drag.y};if(!collapsed&&!minimized){fitPanel(a);const r=root.getBoundingClientRect();panelAnchor={x:r.left,y:r.top};}else clampPosition(a.x,a.y);});head.addEventListener('pointerup',()=>{if(drag)savePosition();drag=null;});head.addEventListener('pointercancel',()=>drag=null);render();renderRoom();setMinimized(true);restorePosition();fitPanel();let previousRoom=roomId();if(!previousRoom)root.style.display='none';refreshNames();let fitFrame=0;const queueFit=()=>{if(resizing||fitFrame)return;fitFrame=requestAnimationFrame(()=>{fitFrame=0;fitPanel();});};window.addEventListener('resize',queueFit,{passive:true});
function recoverPanel(){
 if(closedByUser||document.hidden||!roomId())return;
 const v=panelViewport();if(!usableViewport(v)||!document.body)return;
 if(!root.isConnected){const other=document.getElementById(ID);if(other&&other!==root)return;document.body.appendChild(root);}
 const r=root.getBoundingClientRect(),style=getComputedStyle(root),control=$(minimized?'zrbubble':'zrhead'),c=control.getBoundingClientRect();
 const bad=style.display==='none'||style.visibility==='hidden'||Number(style.opacity)===0||r.width<8||r.height<8||c.width<8||c.height<8||c.left<v.x||c.top<v.y||c.right>v.x+v.w+1||c.bottom>v.y+v.h+1;
 if(!bad)return;
 const anchor=lastGoodPosition||{x:v.w-48,y:90};
 root.style.setProperty('position','fixed','important');root.style.setProperty('visibility','visible','important');root.style.setProperty('opacity','1','important');root.style.setProperty('transform','none','important');root.style.setProperty('z-index','2147483647','important');
 root.style.removeProperty('display');root.style.display=minimized||collapsed?'block':'flex';
 $('zrhead').hidden=minimized;$('zrbubble').hidden=!minimized;$('zrbody').hidden=minimized||collapsed;
 if(minimized){root.style.width='28px';root.style.height='28px';}
 fitPanel(anchor);
}
let healthTimer=setInterval(()=>{const room=roomId();if(room!==previousRoom){previousRoom=room;detectedNames=[];if(!room)root.style.display='none';else if(!closedByUser){syncPanelSize();refreshNames();}render();renderRoom();}if(room)recoverPanel();},1500);
document.addEventListener('visibilitychange',recoverPanel);
window.addEventListener('pageshow',recoverPanel);
window.addEventListener('pagehide',e=>{if(!e.persisted)clearInterval(healthTimer);});
})();

}
})();