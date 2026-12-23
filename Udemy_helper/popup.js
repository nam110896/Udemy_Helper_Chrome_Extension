"use strict";
const $=id=>document.getElementById(id);
const switches=["autoNext","autoSkipSurvey","autoSkipNonVideo","hideNonVideo","hideSubscription","mutePlayback"];
let tabId=null,onCourse=false,onLecture=false,activeState=null,activeSettings={...UH.defaults},busy=false,statusBusy=false,storageBusy=false;
let localError="",subtitleInfo=null,qualityInfo=null,nonVideoInfo=null,skipInfo=null,storageInfo=null,confirmation=null,storageResult="";
async function request(type,extra={}){
  const r=await chrome.runtime.sendMessage({target:"background",type,...extra});
  if(!r?.ok)throw new Error(r?.error||"Không nhận được phản hồi.");
  return r;
}
async function getTab(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  tabId=tab?.id??null;const r=UH.route(tab?.url);onCourse=!!r?.itemKey;onLecture=!!r?.key;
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
  $("record").disabled=busy||(!s.enabled&&(!onLecture||!!nonVideoInfo));
  $("official").disabled=busy||!onLecture||!!s.enabled;
  $("transcript").disabled=busy||!onLecture;
  $("stop").disabled=busy||!s.enabled;
  for(const key of switches){$(key).checked=!!activeSettings[key];$(key).disabled=busy||!activeState;}
  $("subtitle").value=activeSettings.subtitle==="vi"?"vi":"en";
  $("subtitle").disabled=busy||!activeState;
  $("labExitMode").value=activeSettings.labExitMode||"close";
  $("labExitMode").disabled=busy||!activeState||!!confirmation;
  $("qualityStatus").textContent=onCourse&&!nonVideoInfo?(qualityInfo?.message||"Đang chọn độ phân giải cao nhất…"):"Tự chọn độ phân giải khi mở video.";
  $("qualityStatus").className="subtitle-status "+(qualityInfo?.state||"");
  $("subtitleStatus").textContent=onCourse&&!nonVideoInfo?(subtitleInfo?.message||"Đang kiểm tra phụ đề…"):"Tự chọn phụ đề khi mở bài video.";
  $("skipStatus").hidden=!onCourse||(!nonVideoInfo&&!skipInfo);
  $("skipStatus").textContent=skipInfo?.kind==="lab"?skipInfo.message:activeSettings.autoSkipNonVideo?(skipInfo?.message||"Đang kiểm tra bài không có video…"):"Auto Skip Non-Video đang tắt.";
  $("subtitleStatus").className="subtitle-status "+(subtitleInfo?.state||"");
  $("dot").className="dot "+(s.phase==="paused"?"wait":s.recording?"live":s.enabled?"wait":onCourse?"ready":"");
  $("state").textContent=busy?"Đang xử lý...":s.phase==="paused"?"Ghi đã tạm dừng":s.phase==="recovering"?"Đang khôi phục ghi":s.recording?"Đang ghi":s.enabled?"Chờ video phát":onCourse?"Sẵn sàng":"Không phải bài học Udemy";
  $("lesson").textContent=s.recording?(s.title||"Bài "+(s.lessonKey?.split("/").pop()||"")):
    s.enabled?"Đã bật Record • chờ video mới":onCourse?"Bật Record để ghi bài đang mở.":"Mở trang /course/.../learn/lecture/... rồi mở popup.";
  if(nonVideoInfo&&!s.recording)$("lesson").textContent=s.enabled?"Chờ bài video tiếp theo để ghi.":"Bài không có video • không ghi hình.";
  if(s.enabled&&s.tabId!==tabId)$("lesson").textContent="Đang ghi tab Udemy khác. Stop & Save để đổi tab.";
  $("clock").textContent=s.startedAt?duration(Number.isFinite(s.recordedMs)?s.recordedMs:Date.now()-s.startedAt):"—";
  $("details").hidden=!s.mime;
  $("details").textContent=s.mime?(s.mime.startsWith("video/mp4")?"MP4":"WebM")+" • Audio ghi • Loa "+(s.mutePlayback?"tắt":"bật"):"";
  const failed=(s.pending||[]).filter(p=>p.state==="failed");
  const downloading=(s.pending||[]).filter(p=>p.state!=="failed");
  $("retry").hidden=!failed.length;$("retry").disabled=busy;
  const notices=[localError,s.error,failed.length?failed.length+" file tải lỗi: "+failed.map(p=>p.problem).join("; "):""].filter(Boolean);
  $("notice").hidden=!notices.length;$("notice").textContent=[...new Set(notices)].join(" • ");
  const lines=[];
  if(downloading.length)lines.push("Đang chờ tải/lưu: "+downloading.length+" file");
  if(s.textResult)lines.push(s.textResult);
  if(s.lastSaved)lines.push("Đã lưu: "+s.lastSaved);
  if(s.recoveryMessage)lines.push(s.recoveryMessage);
  $("downloads").hidden=!lines.length;$("downloads").textContent=lines.join(" | ");
  $("savedCount").textContent=storageInfo?String(storageInfo.count):"—";
  $("savedBytes").textContent=storageInfo?formatBytes(storageInfo.bytes):"—";
  const locked=busy||!activeState||!!s.enabled||!!downloading.length;
  $("clean").disabled=locked||!!confirmation;
  $("delete").disabled=locked||!storageInfo?.count||!!confirmation;
  $("openFolder").disabled=busy;
  $("storageStatus").textContent=s.enabled?"Đang ghi":downloading.length?"Đang lưu":"";
  $("confirmPanel").hidden=!confirmation;
  $("acceptConfirm").disabled=confirmation?.type==="SET_SETTINGS"?busy||!activeState:locked;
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
    let sub=null,quality=null,nonVideo=null,skip=null;
    if(onCourse){
      try{
        const lesson=await chrome.tabs.sendMessage(tabId,{target:"content",type:"GET_LESSON"});
        sub=lesson?.subtitle||null;quality=lesson?.quality||null;nonVideo=lesson?.nonVideo||null;skip=lesson?.skip||null;
      }catch{/* Content script may require a refresh. */}
    }
    if(busy)return;
    activeState=r.state;activeSettings=r.settings;subtitleInfo=sub;qualityInfo=quality;nonVideoInfo=nonVideo;skipInfo=skip;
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
$("labExitMode").addEventListener("change",()=>{
  const value=$("labExitMode").value;
  if(value!=="end"){void perform("SET_SETTINGS",{key:"labExitMode",value});return;}
  confirmation={type:"SET_SETTINGS",key:"labExitMode",value};
  $("confirmTitle").textContent="Cho phép tự kết thúc workspace?";
  $("confirmText").textContent="Sau khi chốt video, Udemy có thể hủy mọi công việc chưa lưu trong Lab. Chỉ bật nếu bạn chấp nhận mất dữ liệu thực hành.";
  render();$("cancelConfirm").focus();
});
$("subtitle").addEventListener("change",()=>void perform("SET_SETTINGS",{key:"subtitle",value:$("subtitle").value}));
$("record").addEventListener("change",()=>void perform($("record").checked?"START":"STOP",{tabId}));
$("transcript").addEventListener("click",()=>void perform("EXPORT_TRANSCRIPT",{tabId}));
$("official").addEventListener("click",async()=>{
  busy=true;render();
  try{
    const response=await chrome.tabs.sendMessage(tabId,{target:"content",type:"OFFICIAL_DOWNLOAD"});
    $("exportStatus").textContent=response?.clicked?"Đã nhấn tải trên Udemy. Kiểm tra Downloads.":"Không thấy nút tải được phép. Kiểm tra Cài đặt của video.";
  }catch{$("exportStatus").textContent="Tải lại trang bài học rồi thử lại.";}
  finally{busy=false;render();}
});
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
  void perform(c.type,c.type==="SET_SETTINGS"?{confirmed:true,key:c.key,value:c.value}:{confirmed:true,ids:c.ids,discardFailed:c.discardFailed===true});
});
render();void poll();void pollStorage();
setInterval(poll,1100);setInterval(pollStorage,5000);
