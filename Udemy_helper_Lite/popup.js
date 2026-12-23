"use strict";
const $=id=>document.getElementById(id);
let busy=false,active=false,tabId,error="";
async function run(type="GET_STATUS",extra={}){
  if(busy)return;
  busy=true;
  for(const el of document.querySelectorAll("button,input,select"))el.disabled=true;
  try{
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
    tabId=tab?.id;
    const request=async(type,params={})=>{
      const r=await chrome.runtime.sendMessage({target:"background",type,...params});
      if(!r?.ok)throw Error(r?.error||"Không kết nối được bộ ghi.");
      return r;
    };
    if(type!=="GET_STATUS"){
      error="";
      try{await request(type,extra);}catch(e){error=e.message;}
    }
    const {state:s,settings}=await request("GET_STATUS");
    active=s.enabled;
    const lesson=await chrome.tabs.sendMessage(tabId,{target:"content",type:"GET_LESSON"}).catch(()=>null);
    for(const k of ["autoNext","mutePlayback"]){$(k).checked=settings[k];$(k).disabled=false;}
    $("hd").value=settings.hd?"1":"0";$("hd").disabled=active;
    $("record").disabled=!active&&!lesson?.key;
    $("record").textContent=active?"Stop & Save":"Ghi video + âm thanh";
    $("record").className=active?"stop":"";
    $("state").textContent=active?(s.tabId!==tabId?"Đang ghi tab khác":s.phase==="paused"?"Tạm dừng ghi":s.phase==="recovering"?"Đang nối lại":s.recording?"Đang ghi":"Chờ phát video"):lesson?.key?"Sẵn sàng":"Mở bài học Udemy";
    const t=s.track;
    $("details").textContent=active?[s.title,t?.width&&t.width+" × "+t.height,t?.frameRate&&Math.round(t.frameRate)+" fps",s.mime?.split(";")[0]].filter(Boolean).join(" · "):s.lastSaved||"";
    $("sub").textContent=lesson?.subtitle||"Phụ đề English nếu có";
    const failed=s.pending.find(p=>p.state==="failed");
    $("retry").hidden=!failed;$("retry").disabled=false;
    $("notice").textContent=error||failed?.problem||s.error||lesson?.autoError||"";
  }catch(e){$("notice").textContent=e.message;}
  finally{busy=false;}
}
for(const key of ["autoNext","mutePlayback","hd"])$(key).onchange=()=>run("SET_SETTINGS",{key,value:key==="hd"?$("hd").value==="1":$(key).checked});
$("record").onclick=()=>run(active?"STOP":"START",{tabId});
$("retry").onclick=()=>run("RETRY");
run();
setInterval(()=>{if(active||!$("retry").hidden)run();},3500); // only while the popup is open
