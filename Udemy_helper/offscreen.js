/* Offscreen owns all media resources. It communicates only through runtime messages. */
"use strict";
let capture = null, segment = null, error = "", lastSaved = "", cacheResult = null;
let pending = new Map();
let serial = Promise.resolve();
const enqueue = task => {
  const next = serial.then(task,task);
  serial=next.catch(()=>{});
  return next;
};
const message = err => err?.message || String(err);
function status() {
  return {enabled:!!capture, tabId:capture?.tabId ?? null, lessonKey:segment?.lesson.key ?? capture?.lessonKey ?? null,
    endedKey:capture?.endedKey ?? null, title:segment?.lesson.title || "", recording:!!segment, phase:segment ? "recording" : capture ? "waiting" : "idle",
    startedAt:segment?.startedAt || null, mime:segment?.recorder.mimeType || null, error,lastSaved,
    mutePlayback:!!capture?.mutePlayback, cacheResult,
    pending:[...pending.values()].map(({token,filename,url,downloadId,state,problem})=>({token,filename,url,downloadId,state,problem}))};
}
function notify() { chrome.runtime.sendMessage({target:"background",type:"OFFSCREEN_CHANGED"}).catch(()=>{}); }
async function root() { return (await navigator.storage.getDirectory()).getDirectoryHandle("udemy-helper-recordings",{create:true}); }
function* recorderCandidates(stream) {
  const failures=[];
  for (const mimeType of UH.mimeCandidates) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      yield new MediaRecorder(stream,{mimeType,videoBitsPerSecond:3_500_000,audioBitsPerSecond:128_000});
    } catch(e) {failures.push(message(e));}
  }
  if (failures.length) console.warn("[Udemy_helper] Codec constructors:",failures);
}
async function openCapture({tabId,streamId,mutePlayback=false}) {
  if (capture) throw new Error("Đang ghi một tab khác. Hãy Stop & Save trước.");
  error="";
  const stream = await navigator.mediaDevices.getUserMedia({
    audio:{mandatory:{chromeMediaSource:"tab",chromeMediaSourceId:streamId}},
    video:{mandatory:{chromeMediaSource:"tab",chromeMediaSourceId:streamId}}
  });
  let context;
  try {
    if (!stream.getVideoTracks().length || !stream.getAudioTracks().length)
      throw new Error("Không nhận được cả video và audio track của tab.");
    // The recorder uses the ORIGINAL stream. GainNode affects only speaker monitoring.
    // Never disable/mute the captured track or the Udemy media element.
    context=new AudioContext();
    const monitor=context.createGain();
    monitor.gain.value=mutePlayback?0:1;
    context.createMediaStreamSource(stream).connect(monitor);
    monitor.connect(context.destination);
    // Do not block indefinitely if the browser suspends AudioContext.
    if(context.state==="suspended"){
      let timer;
      try { await Promise.race([context.resume(),new Promise(resolve=>{timer=setTimeout(resolve,1500);})]); }
      finally { clearTimeout(timer); }
      if(context.state==="suspended"&&!mutePlayback) error="Audio vẫn được capture nhưng có thể không nghe được qua loa khi AudioContext bị Chrome tạm dừng.";
    }
    capture={tabId,stream,context,monitor,mutePlayback:!!mutePlayback,lessonKey:null,endedKey:null};
    for (const track of stream.getTracks()) track.addEventListener("ended",()=> {
      void enqueue(async()=>{
        if (capture?.stream !== stream) return;
        error="Luồng ghi đã bị ngắt. Hãy mở popup và bật Record lại.";
        await closeCapture();
        notify();
      }).catch(e=>{error=message(e); notify();});
    },{once:true});
    return status();
  } catch(e) {
    stream.getTracks().forEach(t=>t.stop());
    await context?.close().catch(()=>{});
    throw e;
  }
}
async function startSegment(lesson, number) {
  if (!capture || !lesson?.key || !lesson.ready || segment || capture.endedKey===lesson.key) return;
  if (!capture.stream.active) throw new Error("Capture không còn hoạt động. Bật Record lại.");
  const token=crypto.randomUUID(), storageName=token+".part";
  const dir=await root();
  const handle=await dir.getFileHandle(storageName,{create:true});
  let writer;
  try {
    writer=await handle.createWritable();
    const startErrors=[];
    for (const recorder of recorderCandidates(capture.stream)) {
      const part={token,storageName,handle,writer,recorder,lesson,number,startedAt:Date.now(),
        writes:Promise.resolve(),failure:null,bytes:0,mime:""};
      let resolveStop;
      part.stopped=new Promise(resolve=>{resolveStop=resolve;});
      recorder.addEventListener("stop",resolveStop,{once:true});
      recorder.addEventListener("error",evt=>{
        part.failure ||= message(evt.error || "MediaRecorder error");
        // Stop even if the browser already made the recorder inactive.
        void enqueue(async()=>{
          if (segment !== part) return;
          error=part.failure;
          await closeCapture();
          notify();
        }).catch(e=>{error=message(e);notify();});
      });
      recorder.addEventListener("dataavailable",evt=>{
        if (!evt.data?.size) return;
        part.mime ||= evt.data.type;
        part.writes=part.writes.then(async()=>{
          // Keep writing already queued chunks even if an encoder error is reported.
          if (part.writeFailed) return;
          await writer.write(evt.data);
          part.bytes+=evt.data.size;
        }).catch(e=>{
          part.failure=message(e);part.writeFailed=true;
          void enqueue(async()=>{
            if (segment !== part) return;
            error="Không thể ghi bộ nhớ tạm: "+part.failure;
            await closeCapture();
            notify();
          }).catch(e2=>{error=message(e2);notify();});
        });
      });
      // Timeslicing sends chunks to disk-backed OPFS rather than retaining the entire lecture in RAM.
      try { recorder.start(1000); }
      catch(e) { startErrors.push(message(e)); continue; }
      capture.lessonKey=lesson.key;
      segment=part;
      return;
    }
    throw new Error("Không có codec MP4/WebM có thể bắt đầu ghi. "+startErrors.join("; "));
  } catch(e) {
    await writer?.abort().catch(()=>{});
    await dir.removeEntry(storageName).catch(()=>{});
    throw e;
  }
}
async function finishSegment() {
  const part=segment;
  if (!part) return;
  segment=null;
  try {
    // stop event follows the final dataavailable event.
    if (part.recorder.state !== "inactive") part.recorder.stop();
    let timeout;
    try { await Promise.race([part.stopped,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error("MediaRecorder không hoàn tất trong 15 giây.")),15000);})]); }
    finally { clearTimeout(timeout); }
    await part.writes;
    await part.writer.close();
    if (part.failure) throw new Error("Bản ghi có lỗi, dữ liệu tạm được giữ lại: "+part.failure);
    const file=await part.handle.getFile();
    if (!file.size) {
      await (await root()).removeEntry(part.storageName);
      error="Không có dữ liệu video trong đoạn ghi rất ngắn.";
      return;
    }
    const mime=part.mime || part.recorder.mimeType;
    const filename=UH.fileName(part.number,part.lesson.title,mime,part.lesson.folder);
    const url=URL.createObjectURL(file.slice(0,file.size,mime));
    pending.set(part.token,{token:part.token,filename,url,storageName:part.storageName,
      state:"queued",downloadId:null,problem:""});
  } catch(e) {
    error=message(e);
    await part.writer.abort().catch(()=>{});
  }
}
async function closeCapture() {
  const previous=capture;
  try { await finishSegment(); }
  finally {
    capture=null;
    previous?.stream.getTracks().forEach(t=>t.stop());
    await previous?.context.close().catch(()=>{});
  }
}
async function applyLesson(lesson,number) {
  if (!capture) return;
  const key=lesson?.key || null;
  if (key !== capture.lessonKey) {
    await finishSegment();
    capture.lessonKey=key;
    capture.endedKey=null;
  }
  if (segment && lesson.title && !segment.lesson.title) segment.lesson.title=lesson.title;
  if (key && lesson.ready && !segment && capture.endedKey!==key && Number.isInteger(number)) {
    await startSegment(lesson,number);
  }
}
async function handle(m) {
  switch(m.type) {
    case "STATUS": return status();
    case "OPEN": return openCapture(m);
    case "SET_MONITOR":
      if(capture){
        capture.mutePlayback=!!m.mutePlayback;
        capture.monitor.gain.value=capture.mutePlayback?0:1;
        if(!capture.mutePlayback && capture.context.state==="suspended"){
          capture.context.resume().catch(e=>console.warn("[Udemy_helper] Playback resume:",e));
        }
      }
      return status();
    case "CLEAN_CACHE": {
      // Explicit user cleanup only. Never remove any file still linked to active
      // or pending recording, including retryable failed downloads.
      if(capture)throw new Error("Stop & Save trước khi dọn cache.");
      if([...pending.values()].some(p=>p.state!=="failed"))throw new Error("Chờ file tải/lưu xong trước khi dọn cache.");
      if(pending.size&&!m.discardFailed)throw new Error("Xác nhận bỏ file ghi lỗi trước khi dọn cache.");
      const dir=await root();
      let count=0,bytes=0,failed=0;
      const stale=[];
      for await(const [name,handle] of dir.entries()){
        if(handle.kind==="file"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.part$/i.test(name))stale.push([name,handle]);
      }
      for(const [name,handle] of stale){
        const p=[...pending.values()].find(x=>x.storageName===name);
        if(p&&(!m.discardFailed||p.state!=="failed"))continue;
        try{
          const file=await handle.getFile();
          await dir.removeEntry(name);
          if(p){URL.revokeObjectURL(p.url);pending.delete(p.token);}
          count++;bytes+=file.size;
        }catch(e){failed++;console.warn("[Udemy_helper] Cache cleanup:",e);}
      }
      cacheResult={count,bytes,failed};
      return status();
    }
    case "LESSON": await applyLesson(m.lesson,m.number); return status();
    case "END":
      if (capture?.lessonKey===m.key) {
        capture.endedKey=m.key;
        await finishSegment();
      }
      return status();
    case "STOP": await closeCapture(); return status();
    case "DOWNLOAD_MARK": {
      const p=pending.get(m.token);
      if(p){ p.state="downloading";p.downloadId=m.downloadId;p.problem=""; }
      return status();
    }
    case "DOWNLOAD_FAILED": {
      const p=pending.get(m.token);
      if(p){ p.state="failed";p.downloadId=null;p.problem=m.problem; }
      return status();
    }
    case "DOWNLOAD_DONE": {
      const p=pending.get(m.token);
      if(p) {
        lastSaved=p.filename;
        URL.revokeObjectURL(p.url);
        pending.delete(m.token);
        await (await root()).removeEntry(p.storageName).catch(e=>console.warn("[Udemy_helper] Cleanup:",e));
      }
      return status();
    }
    case "RETRY":
      for (const p of pending.values()) if (p.state==="failed") {p.state="queued";p.problem="";}
      return status();
    default: throw new Error("Unknown offscreen command.");
  }
}
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
  if(m.target!=="offscreen" || sender.id!==chrome.runtime.id) return;
  enqueue(()=>handle(m)).then(state=>respond({ok:true,state}),e=>{
    error=message(e);
    // If acquiring media or starting the encoder fails, release capture via the same queue.
    if (["OPEN","LESSON","END","STOP"].includes(m.type)) {
      void enqueue(async()=>{await closeCapture();notify();}).catch(e2=>{error=message(e2);notify();});
    }
    respond({ok:false,error,state:status()});
  });
  return true;
});
