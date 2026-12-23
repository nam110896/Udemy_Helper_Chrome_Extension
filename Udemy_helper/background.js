/* MV3 coordinator: durable settings/counter; media lifecycle belongs to offscreen.js. */
"use strict";
importScripts("shared.js");
const OFFSCREEN="offscreen.html";
let chain=Promise.resolve();
let creating=null;
let downloadRunning=false,downloadRequested=false;
let lastError="";
const errText=e=>e?.message||String(e);
function queue(task){
  const next=chain.then(task,task);
  chain=next.catch(()=>{});
  return next;
}
async function hasOffscreen(){
  const contexts=await chrome.runtime.getContexts({contextTypes:["OFFSCREEN_DOCUMENT"],documentUrls:[chrome.runtime.getURL(OFFSCREEN)]});
  return contexts.length>0;
}
async function ensureOffscreen(){
  if(await hasOffscreen())return;
  creating ||= chrome.offscreen.createDocument({url:OFFSCREEN,reasons:["USER_MEDIA","BLOBS"],
    justification:"Ghi tab do người dùng bật, tạo tệp video và duy trì luồng khi popup đóng."})
    .finally(()=>{creating=null;});
  await creating;
}
const empty=()=>({enabled:false,tabId:null,phase:"idle",recording:false,lessonKey:null,error:"",pending:[],lastSaved:""});
async function command(type,extra={}){
  const r=await chrome.runtime.sendMessage({target:"offscreen",type,...extra});
  if(!r?.ok)throw new Error(r?.error||"Không nhận được phản hồi từ recorder.");
  return r.state;
}
async function state(){
  return await hasOffscreen()?command("STATUS"):empty();
}
async function prefs(){
  const {settings}=await chrome.storage.local.get("settings");
  const result={...UH.defaults};
  for(const key of Object.keys(result))if(UH.validSetting(key,settings?.[key]))result[key]=settings[key];
  return result;
}
// Keep a stable folder and incrementing counter per hostname/course slug.
// A changing course title never moves previously saved videos.
async function reserveNumber(actual,title){
  const {courseIndex={}}=await chrome.storage.local.get("courseIndex");
  const index={...courseIndex};
  const key=actual.courseKey;
  const existing=index[key];
  let folder=existing?.folder;
  if(!folder){
    const base=UH.safeComponent(title||UH.slugTitle(actual.course),68)||"Khóa học";
    const used=new Set(Object.entries(index).filter(([id])=>id!==key).map(([,v])=>UH.normalize(v?.folder)));
    folder=base;
    let n=2;
    while(used.has(UH.normalize(folder)))folder=base+" ("+(n++)+")";
  }
  const count=Number.isSafeInteger(existing?.count)&&existing.count>=0?existing.count+1:1;
  index[key]={folder,count};
  await chrome.storage.local.set({courseIndex:index});
  return {number:count,folder};
}
async function savedVideos(){
  // The Chrome download history is the source of truth. Match the directory,
  // file type, completed/existing state AND this extension's stable ID.
  const all=await chrome.downloads.search({filenameRegex:String.raw`[/\\]Udemy_helper[/\\].+\.(?:mp4|webm)$`,
    state:"complete",limit:0,orderBy:["-startTime"]});
  return all.filter(d=>UH.managedDownload(d,chrome.runtime.id));
}
function storageView(items){
  return {count:items.length,bytes:items.reduce((sum,d)=>sum+Math.max(0,d.fileSize??d.totalBytes??0),0),
    files:items.map(d=>({id:d.id,name:d.filename.split(/[/\\]/).pop()}))};
}
async function deleteVideos(ids){
  if(!Array.isArray(ids)||ids.some(id=>!Number.isInteger(id)))throw new Error("Danh sách file không hợp lệ.");
  const s=await state();
  if(s.enabled||s.pending.some(p=>p.state!=="failed"))throw new Error("Stop & Save, đợi tải xong trước khi xóa video.");
  const allowed=new Set((await savedVideos()).map(d=>d.id));
  let count=0,failed=0,skipped=0;
  for(const id of new Set(ids)){
    if(!allowed.has(id)){skipped++;continue;}
    try{
      // Revalidate immediately before the destructive call.
      const [d]=await chrome.downloads.search({id});
      if(!UH.managedDownload(d,chrome.runtime.id)){skipped++;continue;}
      await chrome.downloads.removeFile(id);
      count++;
    }catch(e){failed++;console.warn("[Udemy_helper] Delete:",id,errText(e));}
  }
  return {count,failed,skipped};
}
async function validTab(tabId){
  if(!Number.isInteger(tabId))throw new Error("Không tìm thấy tab đang hoạt động.");
  const tab=await chrome.tabs.get(tabId);
  if(!UH.route(tab.url))throw new Error("Hãy mở một bài học trên Udemy (/course/.../learn/...).");
  return tab;
}
function publicState(s){
  return {...s,pending:s.pending.map(({url,...p})=>p),error:s.error||lastError};
}
async function badge(s){
  await chrome.action.setBadgeText({text:s.phase==="paused"?"PAU":s.phase==="recovering"?"TRY":s.recording?"REC":s.enabled?"ON":""}).catch(()=>{});
  await chrome.action.setBadgeBackgroundColor({color:s.recording&&s.phase!=="paused"?"#b42318":"#475467"}).catch(()=>{});
}
// Defense in depth: only our offscreen recorder's local object URLs and
// generated video paths may reach the browser download API. Webpage text is
// never an executable command, URL, or arbitrary filesystem path.
function validPendingFile(p){
  if(!p||typeof p.token!=="string"||typeof p.url!=="string"||typeof p.filename!=="string")return false;
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.token))return false;
  const prefix="blob:"+chrome.runtime.getURL("");
  if(!p.url.startsWith(prefix)||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.url.slice(prefix.length)))return false;
  const parts=p.filename.split("/");
  if(parts.length!==3||parts[0]!=="Udemy_helper")return false;
  const [,folder,file]=parts;
  if(!folder||UH.safeComponent(folder,76)!==folder)return false;
  // Filename always starts with a positive sequence and ends in a real video
  // suffix; reject traversal, control characters, absolute paths and NTFS ADS.
  if(!/^[1-9]\d*(?:[. (])/.test(file)||!(p.kind==="transcript"?/\.(en|vi|panel)\.(txt|srt)$/:/\.(mp4|webm)$/i).test(file))return false;
  return file.length<=260&&!/[<>:"\\|?*\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(file);
}
function ownsPendingDownload(d,p){
  return !!d&&Number.isInteger(d.id)&&d.url===p.url&&d.byExtensionId===chrome.runtime.id;
}
async function savePending(s){
  // Keep blob URLs alive until a verified browser download reaches a terminal
  // state; never treat an unrelated download ID as successful (would lose data).
  for(const p of s.pending){
    if(p.state!=="queued"&&p.state!=="downloading")continue;
    if(!validPendingFile(p)){
      await command("DOWNLOAD_FAILED",{token:p.token,problem:"Từ chối tải: nguồn hoặc tên video không hợp lệ."});
      continue;
    }
    if(p.state==="downloading"){
      if(!Number.isInteger(p.downloadId)){await command("DOWNLOAD_FAILED",{token:p.token,problem:"ID tải xuống không hợp lệ."});continue;}
      const [d]=await chrome.downloads.search({id:p.downloadId});
      if(!ownsPendingDownload(d,p))await command("DOWNLOAD_FAILED",{token:p.token,problem:"Không tìm thấy download thuộc bản ghi này."});
      else if(d.state==="complete") await command("DOWNLOAD_DONE",{token:p.token});
      else if(d.state==="interrupted") await command("DOWNLOAD_FAILED",{token:p.token,problem:d.error||"Download bị ngắt."});
    } else if(p.state==="queued"){
      try{
        const existing=(await chrome.downloads.search({url:p.url})).find(d=>ownsPendingDownload(d,p)&&d.state!=="interrupted");
        const id=existing?.id ?? await chrome.downloads.download({url:p.url,filename:p.filename,conflictAction:"uniquify",saveAs:false});
        await command("DOWNLOAD_MARK",{token:p.token,downloadId:id});
        const [d]=await chrome.downloads.search({id});
        if(ownsPendingDownload(d,p)){
          if(d.state==="complete")await command("DOWNLOAD_DONE",{token:p.token});
          else if(d.state==="interrupted")await command("DOWNLOAD_FAILED",{token:p.token,problem:d.error||"Download bị ngắt."});
        }
      }catch(e){
        await command("DOWNLOAD_FAILED",{token:p.token,problem:errText(e)});
      }
    }
  }
}
function kickDownloads(){
  downloadRequested=true;
  if(downloadRunning)return;
  downloadRunning=true;
  void (async()=>{
    while(downloadRequested){
      downloadRequested=false;
      if(await hasOffscreen())await savePending(await state());
    }
  })().catch(e=>console.error("[Udemy_helper] Download reconciliation:",e))
    .finally(()=>{downloadRunning=false;if(downloadRequested)kickDownloads();});
}
async function sync(s){
  if(s.pending.some(p=>p.state!=="failed"))kickDownloads();
  await badge(s);
  return s;
}
async function lessonEvent(s,lesson,tabId){
  if(!s.enabled || s.tabId!==tabId)return s;
  let tab;
  try{tab=await chrome.tabs.get(tabId);}catch{return command("STOP");}
  const actual=UH.route(tab.url);
  if(!actual)return command("STOP");
  // Prevent a delayed SPA mutation message from rotating to a stale route.
  if((actual.key||null)!==(lesson?.key||null))return s;
  if(lesson?.itemKey&&actual.itemKey!==lesson.itemKey)return s;
  if(s.reconnect)return s; // handled by recoverIfNeeded; no new unapproved session
  const newKey=lesson?.key||null;
  const isNew=newKey!==s.lessonKey;
  const newClip=actual.kind==="lab"&&lesson.clipId!=null&&s.clipId!=null&&lesson.clipId!==s.clipId;
  const needsNew=!!(newKey&&!lesson.nonVideo&&!lesson.ended&&!lesson.paused&&lesson.ready&&(isNew||newClip||(!s.recording&&s.endedKey!==newKey)));
  const previous=(!isNew&&!newClip&&s.recovery?.key===newKey)?s.recovery:null;
  let assignment=null;
  if(needsNew){
    if(previous){
      if(Date.now()<previous.retryAt)return s;
      assignment=Number.isInteger(previous.number)?{number:previous.number,folder:previous.folder,partIndex:previous.partIndex}:await reserveNumber(actual,lesson.courseTitle);
    }else assignment=await reserveNumber(actual,lesson.courseTitle);
  }
  return command("LESSON",{lesson:{...lesson,captionLang:assignment?(await prefs()).subtitle:undefined,...(assignment?{folder:assignment.folder,partIndex:assignment.partIndex||1}:{})},number:assignment?.number});
}
// Repair only a previously user-started session, on the same unfinished video.
// If Chrome needs another toolbar gesture, stop trying and surface that fact.
async function recoverIfNeeded(s){
  const plan=s.reconnect||s.recovery;
  if(!s.enabled||!plan||Date.now()<plan.retryAt)return s;
  let tab,lesson;
  try{
    tab=await chrome.tabs.get(s.tabId);
    const actual=UH.route(tab.url);
    if(!actual)return command("STOP");
    if(s.reconnect&&actual.key!==plan.key)return command("RECONNECT_FAILED",{problem:"Bài đã chuyển; bật Record lại cho bài mới."});
    lesson=await chrome.tabs.sendMessage(s.tabId,{target:"content",type:"GET_LESSON"});
    if(lesson?.key!==actual.key)return s;
    if(s.reconnect){
      if(lesson.ended||lesson.nonVideo||(plan.clipId!=null&&lesson.clipId!=null&&plan.clipId!==lesson.clipId))
        return command("RECONNECT_FAILED",{problem:"Video trước đã kết thúc hoặc thay đổi; không tự ghi lại."});
      if(!lesson.videoReady&&!lesson.ready){
        if(Date.now()>plan.deadline)return command("RECONNECT_FAILED",{problem:"Không nhận diện được video trong 30 giây; bật Record lại."});
        return s;
      }
      try{
        const streamId=await chrome.tabCapture.getMediaStreamId({targetTabId:s.tabId});
        const latest=await chrome.tabs.get(s.tabId);
        if(UH.route(latest.url)?.key!==plan.key)return command("RECONNECT_FAILED",{problem:"Bài đã chuyển khi kết nối; bật Record lại."});
        s=await command("OPEN",{tabId:s.tabId,streamId,mutePlayback:plan.mutePlayback,resume:plan});
      }catch(e){
        return command("RECONNECT_FAILED",{problem:"Chrome không thể tự kết nối lại. Mở popup và bật Record lại. "+errText(e)});
      }
    }
    return lessonEvent(s,lesson,s.tabId);
  }catch(e){
    if(s.reconnect&&Date.now()>plan.deadline)return command("RECONNECT_FAILED",{problem:"Không nhận được player để kết nối lại. Bật Record lại."});
    return s;
  }
}
async function start(tabId){
  lastError="";
  const tab=await validTab(tabId);
  const r=UH.route(tab.url);
  if(!r.key)throw new Error("Chưa mở video bài học cụ thể.");
  let s=await state();
  if(s.enabled){
    if(s.tabId===tabId)return s;
    throw new Error("Đang ghi tab Udemy khác. Hãy Stop & Save trước.");
  }
  let lesson;
  try{lesson=await chrome.tabs.sendMessage(tabId,{target:"content",type:"GET_LESSON"});}
  catch{throw new Error("Content script chưa sẵn sàng. Refresh tab Udemy rồi thử lại.");}
  if(lesson?.key!==r.key)throw new Error("Bài đang chuyển. Hãy đợi tải xong và thử lại.");
  if(lesson.nonVideo||lesson.ended||(!lesson.videoReady&&!lesson.ready))throw new Error("Video chưa sẵn sàng hoặc đây là bài không có video. Hãy mở/phát bài video rồi bật Record.");
  await ensureOffscreen();
  // Must originate from the user's explicit extension action on this tab.
  let streamId;
  try{streamId=await chrome.tabCapture.getMediaStreamId({targetTabId:tabId});}
  catch(e){throw new Error("Không thể kích hoạt tab capture. Đóng/mở popup trên tab Udemy và bật Record lại. "+errText(e));}
  await command("OPEN",{tabId,streamId,mutePlayback:(await prefs()).mutePlayback});
  try{
    const fresh=await chrome.tabs.sendMessage(tabId,{target:"content",type:"GET_LESSON"});
    const current=await validTab(tabId);
    if(fresh?.key!==UH.route(current.url)?.key)throw new Error("Bài đổi quá nhanh; bật Record lại khi video ổn định.");
    s=await lessonEvent(await state(),fresh,tabId);
    return s;
  }catch(e){await command("STOP").catch(()=>{});throw e;}
}
function fromPopup(sender){
  return sender.id===chrome.runtime.id && !sender.tab && sender.url===chrome.runtime.getURL("popup.html");
}
function fromCourse(sender){
  return sender.id===chrome.runtime.id && sender.frameId===0 && Number.isInteger(sender.tab?.id)&&!!UH.route(sender.url);
}
async function handle(m,sender){
  switch(m.type){
    case "GET_STATUS":{
      if(!fromPopup(sender))throw new Error("Unauthorized popup request.");
      const s=await sync(await recoverIfNeeded(await state()));
      return {settings:await prefs(),state:publicState(s)};
    }
    case "SET_SETTINGS":{
      if(!fromPopup(sender))throw new Error("Unauthorized popup request.");
      const settings=await prefs();
      if(!UH.validSetting(m.key,m.value))throw new Error("Invalid setting.");
      if(m.key==="labExitMode"&&m.value==="end"&&m.confirmed!==true)throw new Error("Phải xác nhận nguy cơ mất công việc trong Lab.");
      settings[m.key]=m.value;
      await chrome.storage.local.set({settings});
      let s=await state();
      if(m.key==="mutePlayback"&&s.enabled)s=await command("SET_MONITOR",{mutePlayback:m.value});
      return {settings,state:publicState(s)};
    }
    case "GET_STORAGE":{
      if(!fromPopup(sender))throw new Error("Unauthorized storage request.");
      return {storage:storageView(await savedVideos())};
    }
    case "DELETE_VIDEOS":{
      if(!fromPopup(sender)||m.confirmed!==true)throw new Error("Xác nhận xóa từ popup là bắt buộc.");
      const result=await deleteVideos(m.ids);
      return {result,storage:storageView(await savedVideos()),state:publicState(await state())};
    }
    case "CLEAN_CACHE":{
      if(!fromPopup(sender)||m.confirmed!==true)throw new Error("Xác nhận dọn cache từ popup là bắt buộc.");
      const s=await state();
      if(s.enabled||s.pending.some(p=>p.state!=="failed"))throw new Error("Stop & Save, chờ các file tải/lưu xong trước khi dọn cache.");
      if(s.pending.length&&m.discardFailed!==true)throw new Error("Xác nhận bỏ bản ghi tải lỗi trước khi dọn cache.");
      await ensureOffscreen();
      const next=await command("CLEAN_CACHE",{discardFailed:m.discardFailed===true});
      return {result:next.cacheResult,state:publicState(next)};
    }
    case "EXPORT_TRANSCRIPT":{
      if(!fromPopup(sender))throw new Error("Unauthorized transcript request.");
      const tab=await validTab(m.tabId),actual=UH.route(tab.url);
      if(!tab.active||!actual?.key)throw new Error("Mở video trên tab đang hoạt động.");
      const row=await chrome.tabs.sendMessage(tab.id,{target:"content",type:"READ_TRANSCRIPT",full:true,lang:(await prefs()).subtitle});
      if(!row?.data?.rows?.length||row.key!==actual.key||UH.route((await validTab(tab.id)).url)?.key!==actual.key)
        throw new Error("Không đọc được lời thoại. Mở Transcript/Bản chép lời, chờ tải rồi thử lại.");
      const folder=UH.safeComponent(row.courseTitle||UH.slugTitle(actual.course),68)||"Khóa học";
      await ensureOffscreen();
      const next=await command("EXPORT_TRANSCRIPT",{number:Number(actual.id),title:row.title,folder,data:row.data});
      await sync(next);return {result:next.textResult};
    }
    case "START":{
      if(!fromPopup(sender))throw new Error("Unauthorized recording request.");
      return {state:publicState(await sync(await start(m.tabId)))};
    }
    case "STOP":{
      if(!fromPopup(sender))throw new Error("Unauthorized recording request.");
      lastError="";
      const s=await state();
      return {state:publicState(await sync(s.enabled?await command("STOP"):s))};
    }
    case "RETRY":{
      if(!fromPopup(sender))throw new Error("Unauthorized retry request.");
      const s=await state();
      return {state:publicState(await sync(s.pending.length?await command("RETRY"):s))};
    }
    case "LESSON":{
      if(!fromCourse(sender))return {};
      const s=await lessonEvent(await state(),m.lesson,sender.tab.id);
      await sync(s);return {};
    }
    case "FINALIZE_WORKSPACE_VIDEO":{
      if(!fromCourse(sender))throw new Error("Unauthorized workspace request.");
      const actual=UH.route((await chrome.tabs.get(sender.tab.id)).url);
      const lesson=m.lesson;
      if(!actual?.key||lesson?.key!==actual.key||lesson.itemKey!==actual.itemKey)throw new Error("Bài đã chuyển trong lúc chốt video.");
      const settings=await prefs();
      if(!settings.autoNext||settings.labExitMode==="manual")return {finalized:false};
      const s=await state();
      if(!s.enabled||s.tabId!==sender.tab.id)return {finalized:true};
      if(s.lessonKey!==actual.key||(s.clipId!=null&&s.clipId!==lesson.clipId))return {finalized:false};
      // END keeps the user-enabled tab capture armed for the next lecture.
      // The recorder reports success only after the file is closed and queued.
      const next=await command("END",{key:actual.key,partial:m.partial===true});
      await sync(next);
      const finish=next.lastFinish;
      const relevant=finish?.key===actual.key&&(finish.clipId??null)===(lesson.clipId??null);
      const finalized=!next.recording&&(relevant?finish.ok===true:!s.recording);
      return {finalized};
    }
    case "ENDED":{
      if(!fromCourse(sender))return {};
      const s=await state();
      if(s.enabled&&s.tabId===sender.tab.id&&s.lessonKey===m.lesson?.key&&(m.lesson.clipId==null||s.clipId==null||m.lesson.clipId===s.clipId)){
        const next=await command("END",{key:m.lesson.key});
        await sync(next);
      }
      return {};
    }
    case "OFFSCREEN_CHANGED":{
      if(sender.id!==chrome.runtime.id||sender.tab||sender.url!==chrome.runtime.getURL(OFFSCREEN))return {};
      await sync(await recoverIfNeeded(await state()));return {};
    }
    default:throw new Error("Unknown background command.");
  }
}
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
  if(!m||typeof m!=="object"||m.target!=="background"||typeof m.type!=="string"||sender.id!==chrome.runtime.id)return;
  // Sampling must not wait on the worker queue while END is being processed.
  if(m.type==="SAMPLE_TRANSCRIPT"){
    if(sender.tab||sender.url!==chrome.runtime.getURL(OFFSCREEN))return;
    void (async()=>{
      const tab=await validTab(m.tabId);
      if(UH.route(tab.url)?.key!==m.key)return null;
      const sample=await chrome.tabs.sendMessage(tab.id,{target:"content",type:"READ_TRANSCRIPT",lang:m.lang});
      return sample?.key===m.key&&sample.clipId===m.clipId?sample.data:null;
    })().then(respond,()=>respond(null));return true;
  }
  queue(()=>handle(m,sender)).then(result=>respond({ok:true,...result}),e=>{
    lastError=errText(e);
    console.error("[Udemy_helper]",m.type,lastError);
    respond({ok:false,error:lastError});
  });
  return true;
});
chrome.downloads.onChanged.addListener(change=>{
  if(change.state?.current==="complete"||change.state?.current==="interrupted"){
    kickDownloads();
  }
});
chrome.tabs.onRemoved.addListener(tabId=>{
  void queue(async()=>{const s=await state();if(s.enabled&&s.tabId===tabId)await sync(await command("STOP"));}).catch(console.error);
});
chrome.tabs.onUpdated.addListener((tabId,change)=>{
  if(!change.url)return;
  void queue(async()=>{
    const s=await state();
    if(!s.enabled||s.tabId!==tabId)return;
    const tab=await chrome.tabs.get(tabId);
    const actual=UH.route(tab.url);
    if(!actual){await sync(await command("STOP"));return;}
    if(s.reconnect&&actual.key!==s.reconnect.key){await sync(await command("RECONNECT_FAILED",{problem:"Bài đã chuyển; bật Record lại khi cần."}));return;}
    if((actual.key||null)!==s.lessonKey){
      await sync(await lessonEvent(s,{key:actual.key,title:"",ready:false,url:tab.url},tabId));
    }
  }).catch(console.error);
});
// Reconcile browser downloads if a prior service worker suspended.
void queue(async()=>{if(await hasOffscreen())await sync(await state());}).catch(console.error);
