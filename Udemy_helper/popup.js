"use strict";
const $=id=>document.getElementById(id);
const switches=["autoNext","autoSkipSurvey","hideSubscription","mutePlayback"];
let tabId=null,onCourse=false,activeState=null,activeSettings={...UH.defaults},busy=false,statusBusy=false,storageBusy=false;
let localError="",subtitleInfo=null,storageInfo=null,confirmation=null,storageResult="";
async function request(type,extra={}){
  const r=await chrome.runtime.sendMessage({target:"background",type,...extra});
  if(!r?.ok)throw new Error(r?.error||"Không nhận được phản hồi.");
  return r;
}
async function getTab(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  tabId=tab?.id??null;onCourse=!!UH.route(tab?.url)?.key;
}
function duration(ms){
  const secs=Math.max(0,Math.floor(ms/1000));
  return [Math.floor(secs/3600),Math.floor(secs/60)%60,secs%60].map(x=>String(x).padStart(2,"0")).join(":");
}
function formatBytes(bytes){
  if(!Number.isFinite(bytes)||bytes<=0)return "0 B";
  const units=["B","KB","MB","GB","TB"];
  const i=Math.min(units.length-1,Math.floor(Math.log(bytes)/Math.log(1024)));
  return (bytes/1024**i).toFixed(i?1:0)+" "+units[i];
}
function render(){
  const s=activeState||{};
  $("record").checked=!!s.enabled;
  $("record").disabled=busy||(!onCourse&&!s.enabled);
  $("stop").disabled=busy||!s.enabled;
  for(const key of switches){$(key).checked=!!activeSettings[key];$(key).disabled=busy||!activeState;}
  $("subtitle").value=activeSettings.subtitle==="vi"?"vi":"en";
  $("subtitle").disabled=busy||!activeState;
  $("subtitleStatus").textContent=onCourse?(subtitleInfo?.message||"Đang kiểm tra phụ đề..."):"Tự chọn khi mở bài học Udemy.";
  $("subtitleStatus").className="subtitle-status "+(subtitleInfo?.state||"");
  $("dot").className="dot "+(s.recording?"live":s.enabled?"wait":onCourse?"ready":"");
  $("state").textContent=busy?"Đang xử lý...":s.recording?"Đang ghi":s.enabled?"Chờ bài tiếp theo":onCourse?"Sẵn sàng":"Không phải bài học Udemy";
  $("lesson").textContent=s.recording?(s.title||"Bài "+(s.lessonKey?.split("/").pop()||"")):
    s.enabled?"Đã bật Record • chờ video mới":onCourse?"Bật Record để ghi bài đang mở.":"Mở trang /course/.../learn/lecture/... rồi mở popup.";
  if(s.enabled&&s.tabId!==tabId)$("lesson").textContent="Đang ghi tab Udemy khác. Stop & Save để đổi tab.";
  $("clock").textContent=s.startedAt?duration(Date.now()-s.startedAt):"—";
  $("details").hidden=!s.mime;
  $("details").textContent=s.mime?(s.mime.startsWith("video/mp4")?"MP4":"WebM")+" • Audio ghi • Loa "+(s.mutePlayback?"tắt":"bật"):"";
  const failed=(s.pending||[]).filter(p=>p.state==="failed");
  const downloading=(s.pending||[]).filter(p=>p.state!=="failed");
  $("retry").hidden=!failed.length;$("retry").disabled=busy;
  const notices=[localError,s.error,failed.length?failed.length+" file tải lỗi: "+failed.map(p=>p.problem).join("; "):""].filter(Boolean);
  $("notice").hidden=!notices.length;$("notice").textContent=[...new Set(notices)].join(" • ");
  const lines=[];
  if(downloading.length)lines.push("Đang chờ tải/lưu: "+downloading.length+" file");
  if(s.lastSaved)lines.push("Đã lưu: "+s.lastSaved);
  $("downloads").hidden=!lines.length;$("downloads").textContent=lines.join(" | ");
  $("savedCount").textContent=storageInfo?String(storageInfo.count):"—";
  $("savedBytes").textContent=storageInfo?formatBytes(storageInfo.bytes):"—";
  const locked=busy||!activeState||!!s.enabled||!!downloading.length;
  $("clean").disabled=locked||!!confirmation;
  $("delete").disabled=locked||!storageInfo?.count||!!confirmation;
  $("openFolder").disabled=busy;
  $("storageStatus").textContent=s.enabled?"Đang ghi":downloading.length?"Đang lưu":"";
  $("confirmPanel").hidden=!confirmation;
  $("acceptConfirm").disabled=locked;
  $("cancelConfirm").disabled=busy;
  $("storageResult").hidden=!storageResult;
  $("storageResult").textContent=storageResult;
}
async function poll(){
  if(busy||statusBusy)return;
  statusBusy=true;
  try{
    await getTab();
    const r=await request("GET_STATUS");
    let sub=null;
    if(onCourse){
      try{
        const lesson=await chrome.tabs.sendMessage(tabId,{target:"content",type:"GET_LESSON"});
        sub=lesson?.subtitle||null;
      }catch{/* Content script may require a refresh. */}
    }
    if(busy)return;
    activeState=r.state;activeSettings=r.settings;subtitleInfo=sub;
    render();
  }catch(e){localError=e.message;render();}
  finally{statusBusy=false;}
}
async function pollStorage(){
  if(busy||storageBusy)return;
  storageBusy=true;
  try{
    const r=await request("GET_STORAGE");
    if(!busy){storageInfo=r.storage;render();}
  }catch(e){localError=e.message;render();}
  finally{storageBusy=false;}
}
async function perform(type,extra={}){
  if(busy)return;
  busy=true;localError="";storageResult="";render();
  try{
    const r=await request(type,extra);
    if(r.state)activeState=r.state;
    if(r.settings)activeSettings=r.settings;
    if(r.storage)storageInfo=r.storage;
    if(type==="CLEAN_CACHE"&&r.result)storageResult="Đã dọn "+r.result.count+" file tạm ("+formatBytes(r.result.bytes)+")"+(r.result.failed?"; "+r.result.failed+" file lỗi.":".");
    if(type==="DELETE_VIDEOS"&&r.result)storageResult="Đã xóa "+r.result.count+" video"+(r.result.skipped?"; bỏ qua "+r.result.skipped:"")+(r.result.failed?"; "+r.result.failed+" lỗi.":".");
  }catch(e){localError=e.message;}
  finally{busy=false;render();void poll();void pollStorage();}
}
for(const key of switches)$(key).addEventListener("change",()=>void perform("SET_SETTINGS",{key,value:$(key).checked}));
$("subtitle").addEventListener("change",()=>void perform("SET_SETTINGS",{key:"subtitle",value:$("subtitle").value}));
$("record").addEventListener("change",()=>void perform($("record").checked?"START":"STOP",{tabId}));
$("stop").addEventListener("click",()=>void perform("STOP"));
$("retry").addEventListener("click",()=>void perform("RETRY"));
$("refresh").addEventListener("click",()=>{localError="";void poll();void pollStorage();});
$("openFolder").addEventListener("click",()=>{
  try{
    // Open the latest managed video's actual folder, else Chrome's Downloads.
    const latest=storageInfo?.files?.[0];
    if(latest)chrome.downloads.show(latest.id);
    else chrome.downloads.showDefaultFolder();
  }catch(e){localError=e.message;render();}
});
$("clean").addEventListener("click",()=>{
  const failed=(activeState?.pending||[]).filter(p=>p.state==="failed");
  confirmation={type:"CLEAN_CACHE",discardFailed:failed.length>0};
  $("confirmTitle").textContent="Dọn dữ liệu tạm?";
  $("confirmText").textContent="Xóa các file ghi tạm không còn sử dụng. Không xóa video đã tải."+
    (failed.length?" "+failed.length+" bản ghi tải lỗi sẽ bị bỏ và không thể thử tải lại.":" File tạm khôi phục thủ công cũng sẽ mất.");
  render();$("cancelConfirm").focus();
});
$("delete").addEventListener("click",()=>{
  const ids=(storageInfo?.files||[]).map(x=>x.id);
  if(!ids.length)return;
  confirmation={type:"DELETE_VIDEOS",ids};
  $("confirmTitle").textContent="Xóa video đã lưu?";
  $("confirmText").textContent="Xóa vĩnh viễn "+ids.length+" video ("+formatBytes(storageInfo.bytes)+") do Udemy_helper quản lý. Không thể hoàn tác.";
  render();$("cancelConfirm").focus();
});
$("cancelConfirm").addEventListener("click",()=>{confirmation=null;render();});
$("acceptConfirm").addEventListener("click",()=>{
  const c=confirmation;
  if(!c)return;
  confirmation=null;
  void perform(c.type,{confirmed:true,ids:c.ids,discardFailed:c.discardFailed===true});
});
render();void poll();void pollStorage();
setInterval(poll,1100);setInterval(pollStorage,5000);
