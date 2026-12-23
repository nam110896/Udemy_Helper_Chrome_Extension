/* Offscreen owns all media resources. It communicates only through runtime messages. */
"use strict";
let capture = null, segment = null, error = "", lastSaved = "", cacheResult = null;
let reconnect=null,recoveryTimer=null,recoveryMessage="",lastFinish=null;
const MAX_RETRIES=3;
let pending = new Map(),textResult="";
let serial = Promise.resolve();
const enqueue = task => {
  const next = serial.then(task,task);
  serial=next.catch(()=>{});
  return next;
};
const message = err => err?.message || String(err);
function status() {
  const paused=segment?.recorder.state==="paused";
  const recordedMs=segment?segment.elapsed+(!paused&&segment.runningAt?Math.max(0,Date.now()-segment.runningAt):0):0;
  return {enabled:!!(capture||reconnect),tabId:capture?.tabId??reconnect?.tabId??null,lessonKey:segment?.lesson.key??capture?.lessonKey??reconnect?.key??null,
    endedKey:capture?.endedKey??null,clipId:capture?.clipId??reconnect?.clipId??null,title:segment?.lesson.title||"",
    recording:!!segment,phase:paused?"paused":segment?"recording":capture?.recovery||reconnect?"recovering":capture?"waiting":"idle",
    recordedMs,startedAt:segment?.startedAt||null,mime:segment?.recorder.mimeType||null,error,lastSaved,
    recovery:capture?.recovery||null,reconnect,recoveryMessage,
    mutePlayback:!!(capture?.mutePlayback??reconnect?.mutePlayback),cacheResult,lastFinish,textResult,
    pending:[...pending.values()].map(({token,filename,url,downloadId,state,problem,kind})=>({token,filename,url,downloadId,state,problem,kind}))};
}
function notify(){chrome.runtime.sendMessage({target:"background",type:"OFFSCREEN_CHANGED"}).catch(()=>{});}
function stopRecoveryTimer(){if(recoveryTimer!==null)clearTimeout(recoveryTimer);recoveryTimer=null;}
function scheduleRecovery(){
  if(recoveryTimer!==null)return;
  recoveryTimer=setTimeout(()=>{
    recoveryTimer=null;
    if(capture?.recovery||reconnect){notify();scheduleRecovery();}
  },1700);
  recoveryTimer?.unref?.(); // Node fixtures only; browser timer is a number.
}
function liveStream(stream){
  return !!stream?.active&&stream.getAudioTracks().some(t=>t.readyState!=="ended")&&stream.getVideoTracks().some(t=>t.readyState!=="ended");
}
async function root() { return (await navigator.storage.getDirectory()).getDirectoryHandle("udemy-helper-recordings",{create:true}); }
function* recorderCandidates(stream) {
  const failures=[];
  for (const mimeType of UH.mimeCandidates) {
    if (!MediaRecorder.isTypeSupported(mimeType)) continue;
    try {
      const height=stream.getVideoTracks()[0]?.getSettings?.()?.height||720;
      yield new MediaRecorder(stream,{mimeType,videoBitsPerSecond:UH.videoBitrate(height),audioBitsPerSecond:128_000});
    } catch(e) {failures.push(message(e));}
  }
  if (failures.length) console.warn("[Udemy_helper] Codec constructors:",failures);
}
async function openCapture({tabId,streamId,mutePlayback=false,resume=null}) {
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
    capture={tabId,stream,context,monitor,mutePlayback:!!mutePlayback,lessonKey:resume?.key??null,endedKey:null,
      clipId:resume?.clipId??null,retryCount:resume?.attempts??0,recovery:resume&&Number.isInteger(resume.number)?{...resume,retryAt:0}:null,last:null,lastLesson:null};
    reconnect=null;stopRecoveryTimer();
    if(resume){recoveryMessage="Đã kết nối lại; chờ video phát tiếp.";if(capture.recovery)scheduleRecovery();}
    else {recoveryMessage="";lastFinish=null;}
    for (const track of stream.getTracks()) track.addEventListener("ended",()=>{
      void enqueue(async()=>{
        if(capture?.stream!==stream)return;
        await interrupted("Luồng tab capture bị ngắt.",true);
      }).catch(e=>{error=message(e);notify();});
    },{once:true});
    return status();
  } catch(e) {
    stream.getTracks().forEach(t=>t.stop());
    await context?.close().catch(()=>{});
    throw e;
  }
}
function queueTranscript(cache,videoName){
  const files=Transcript.render(cache);
  const base=videoName.replace(/\.(mp4|webm)$/i,"")+"."+cache.source;
  for(const [ext,text] of Object.entries(files)){
    const token=crypto.randomUUID();
    const url=URL.createObjectURL(new Blob(["\uFEFF",text],{type:"text/plain;charset=utf-8"}));
    pending.set(token,{token,kind:"transcript",filename:base+"."+ext,url,state:"queued",downloadId:null,problem:""});
  }
  return files.txt?"Đã xếp tải "+(files.srt?"TXT + SRT":"TXT")+" ("+cache.rows.size+" dòng, "+cache.source+").":"Không đọc được lời thoại. Mở Bản chép lời để xuất riêng.";
}
function collectTranscript(part){
  if(!part.transcript||part.sampling||part!==segment)return;
  part.sampling=chrome.runtime.sendMessage({target:"background",type:"SAMPLE_TRANSCRIPT",tabId:capture.tabId,
    key:part.lesson.key,clipId:part.lesson.clipId??null,lang:part.lesson.captionLang})
    .then(data=>Transcript.merge(part.transcript,data)).catch(()=>{}).finally(()=>{part.sampling=null;});
}
async function startSegment(lesson, number) {
  if (!capture || !lesson?.key || !lesson.ready || lesson.paused || lesson.ended || segment || capture.endedKey===lesson.key) return;
  if (!liveStream(capture.stream)) throw new Error("Capture không còn hoạt động. Bật Record lại.");
  const token=crypto.randomUUID(), storageName=token+".part";
  const dir=await root();
  const handle=await dir.getFileHandle(storageName,{create:true});
  let writer;
  try {
    writer=await handle.createWritable();
    const startErrors=[];
    for (const recorder of recorderCandidates(capture.stream)) {
      const part={token,storageName,handle,writer,recorder,lesson,number,partIndex:lesson.partIndex||1,startedAt:Date.now(),
        elapsed:0,runningAt:Date.now(),writes:Promise.resolve(),failure:null,bytes:0,mime:""};
      let resolveStop;
      part.stopped=new Promise(resolve=>{resolveStop=resolve;});
      recorder.addEventListener("stop",()=>{
        resolveStop();
        void enqueue(async()=>{if(segment===part){part.failure||="MediaRecorder dừng bất ngờ.";await interrupted(part.failure,false);}})
          .catch(e=>{error=message(e);notify();});
      },{once:true});
      recorder.addEventListener("error",evt=>{
        part.failure ||= message(evt.error || "MediaRecorder error");
        // Stop even if the browser already made the recorder inactive.
        void enqueue(async()=>{
          if (segment !== part) return;
          await interrupted(part.failure,false);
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
            await interrupted("Không thể ghi bộ nhớ tạm: "+part.failure,false);
          }).catch(e2=>{error=message(e2);notify();});
        });
      });
      // Timeslicing sends chunks to disk-backed OPFS rather than retaining the entire lecture in RAM.
      try { recorder.start(1000); }
      catch(e) { startErrors.push(message(e)); continue; }
      capture.lessonKey=lesson.key;
      capture.last={number,folder:lesson.folder,partIndex:part.partIndex,title:lesson.title};
      if(capture.recovery)recoveryMessage="Đã ghi tiếp phần "+part.partIndex+" của bài.";
      capture.recovery=null;stopRecoveryTimer();
      segment=part;
      if(lesson.captionLang&&globalThis.Transcript){
        part.transcript=Transcript.create();collectTranscript(part);
        part.timer=setInterval(()=>collectTranscript(part),5000);
      }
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
  if(part.timer)clearInterval(part.timer);
  segment=null;
  lastFinish={key:part.lesson.key,clipId:part.lesson.clipId??null,ok:false};
  try {
    // stop event follows the final dataavailable event.
    if (part.recorder.state !== "inactive") part.recorder.stop();
    let timeout;
    try { await Promise.race([part.stopped,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(new Error("MediaRecorder không hoàn tất trong 15 giây.")),15000);})]); }
    finally { clearTimeout(timeout); }
    await part.writes;
    await part.writer.close();
    if(part.failure)error="Đoạn ghi có lỗi; lưu dữ liệu nếu có, kiểm tra khả năng phát lại: "+part.failure;
    const file=await part.handle.getFile();
    if (!file.size) {
      await (await root()).removeEntry(part.storageName);
      error="Không có dữ liệu video trong đoạn ghi rất ngắn.";
      return;
    }
    const mime=part.mime || part.recorder.mimeType;
    const filename=UH.fileName(part.number,part.lesson.title,mime,part.lesson.folder,part.partIndex,!!part.failure);
    const url=URL.createObjectURL(file.slice(0,file.size,mime));
    pending.set(part.token,{token:part.token,filename,url,storageName:part.storageName,
      state:"queued",downloadId:null,problem:""});
    lastFinish.ok=true;
    if(part.transcript){
      if(part.sampling)await Promise.race([part.sampling,new Promise(resolve=>setTimeout(resolve,400))]);
      try{textResult=queueTranscript(part.transcript,filename);}
      catch(e){textResult="Lỗi xuất transcript: "+message(e);}
    }
  } catch(e) {
    error=message(e);
    await part.writer.abort().catch(()=>{});
  }
}
async function releaseCapture(){
  const previous=capture;
  capture=null;
  previous?.stream.getTracks().forEach(t=>t.stop());
  await previous?.context.close().catch(()=>{});
}
async function closeCapture(){
  reconnect=null;stopRecoveryTimer();
  try{await finishSegment();}finally{await releaseCapture();}
}
async function planRecovery(info,reason,lost=false){
  if(!capture)return;
  const c=capture;
  if(!info?.key||c.endedKey===info.key||c.lastLesson?.ended||c.lastLesson?.nonVideo){
    error=reason+" Bài đã kết thúc hoặc không còn video; bật Record lại khi cần.";
    await closeCapture();notify();return;
  }
  const attempts=(c.retryCount||0)+1;
  if(attempts>MAX_RETRIES){
    error=reason+" Đã thử lại tối đa "+MAX_RETRIES+" lần. Kiểm tra và bật Record lại.";
    await closeCapture();notify();return;
  }
  c.retryCount=attempts;
  const plan={key:info.key,clipId:c.clipId,number:info.number,folder:info.folder,title:info.title,partIndex:info.partIndex||1,attempts,
    retryAt:Date.now()+Math.min(5000,1000*attempts),deadline:Date.now()+30000,reason};
  recoveryMessage="Thử khôi phục ghi ("+attempts+"/"+MAX_RETRIES+").";
  if(lost||!liveStream(c.stream)){
    reconnect={...plan,tabId:c.tabId,mutePlayback:c.mutePlayback};
    await releaseCapture();
  }else c.recovery=plan;
  scheduleRecovery();notify();
}
async function interrupted(reason,lost){
  const c=capture;
  if(!c)return;
  const p=segment;
  const previous=c.recovery;
  const key=c.lessonKey;
  const info=p?{key,number:p.number,folder:p.lesson.folder,title:p.lesson.title,partIndex:p.partIndex+1}:
    previous?{...previous,key}:{key,number:c.last?.number,folder:c.last?.folder,title:c.last?.title,partIndex:(c.last?.partIndex||0)+1};
  if(p)p.failure||=reason;
  await finishSegment();
  if(capture!==c)return;
  await planRecovery(info,reason,lost);
}
async function applyLesson(lesson,number){
  if(!capture)return;
  const key=lesson?.key||null,clipId=lesson?.clipId??null;
  const newClip=key===capture.lessonKey&&clipId!==null&&capture.clipId!==null&&clipId!==capture.clipId;
  if(key!==capture.lessonKey||newClip){
    await finishSegment();
    capture.lessonKey=key;capture.endedKey=null;capture.clipId=clipId;capture.recovery=null;capture.retryCount=0;capture.last=null;stopRecoveryTimer();
  }
  if(clipId!==null)capture.clipId=clipId;
  else if(!key)capture.clipId=null;
  capture.lastLesson=lesson;
  if(lesson?.nonVideo||lesson?.ended){
    capture.recovery=null;stopRecoveryTimer();
    await finishSegment();capture.endedKey=key;return;
  }
  if(segment&&lesson.title&&!segment.lesson.title)segment.lesson.title=lesson.title;
  // Pausing a lecture pauses the encoder, not the capture stream. Resume into
  // the same file; do not reserve a second sequence number.
  if(segment&&typeof lesson.paused==="boolean"){
    try{
    if(lesson.paused&&segment.recorder.state==="recording"){
      segment.recorder.pause();
      segment.elapsed+=Math.max(0,Date.now()-segment.runningAt);segment.runningAt=null;
    }else if(!lesson.paused&&segment.recorder.state==="paused"&&lesson.videoReady!==false){
      segment.recorder.resume();segment.runningAt=Date.now();
    }
    }catch(e){await interrupted("Không đồng bộ được Pause/Play: "+message(e),!liveStream(capture.stream));return;}
  }
  if(key&&lesson.ready&&!lesson.paused&&!segment&&capture.endedKey!==key&&Number.isInteger(number)){
    if(capture.recovery&&Date.now()<capture.recovery.retryAt)return;
    try{await startSegment(lesson,number);}
    catch(e){await planRecovery({key,number,folder:lesson.folder,title:lesson.title,partIndex:lesson.partIndex||1},message(e),!liveStream(capture.stream));}
  }
}
async function handle(m) {
  switch(m.type) {
    case "STATUS": return status();
    case "EXPORT_TRANSCRIPT":{
      const cache=Transcript.create();Transcript.merge(cache,m.data);
      textResult=queueTranscript(cache,UH.fileName(m.number,m.title,"video/mp4",m.folder));
      return status();
    }
    case "OPEN": return openCapture(m);
    case "RECONNECT_FAILED":
      reconnect=null;stopRecoveryTimer();
      error=m.problem||"Chrome không cho tự kết nối lại. Mở popup và bật Record lại.";
      recoveryMessage="Đã giữ các đoạn đã lưu.";return status();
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
      if(capture||reconnect)throw new Error("Stop & Save trước khi dọn cache.");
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
      if(m.discardFailed)for(const [token,p] of pending){
        if(p.kind==="transcript"&&p.state==="failed"){URL.revokeObjectURL(p.url);pending.delete(token);}
      }
      cacheResult={count,bytes,failed};
      return status();
    }
    case "LESSON": await applyLesson(m.lesson,m.number); return status();
    case "END":
      if(reconnect?.key===m.key){reconnect=null;stopRecoveryTimer();recoveryMessage="Bài đã kết thúc, không tự kết nối lại.";}
      if (capture?.lessonKey===m.key) {
        capture.endedKey=m.key;capture.recovery=null;stopRecoveryTimer();
        if(m.partial===true&&segment)segment.failure||="Player biến mất khi cảnh báo workspace xuất hiện; đoạn này có thể chưa đầy đủ.";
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
        if(p.storageName)await (await root()).removeEntry(p.storageName).catch(e=>console.warn("[Udemy_helper] Cleanup:",e));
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
  // Reject course content-script messages and other extension pages. The
  // background worker is the sole coordinator; Chrome may omit sender.url.
  if(!m||typeof m!=="object"||m.target!=="offscreen"||typeof m.type!=="string"||sender.id!==chrome.runtime.id||sender.tab||
    (sender.url&&sender.url!==chrome.runtime.getURL("background.js")))return;
  enqueue(()=>handle(m)).then(state=>respond({ok:true,state}),e=>{
    error=message(e);
    // If acquiring media or starting the encoder fails, release capture via the same queue.
    if (["LESSON","END","STOP"].includes(m.type)||m.type==="OPEN"&&!m.resume) {
      void enqueue(async()=>{await closeCapture();notify();}).catch(e2=>{error=message(e2);notify();});
    }
    respond({ok:false,error,state:status()});
  });
  return true;
});
