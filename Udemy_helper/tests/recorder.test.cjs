/* Dependency-free contract tests. Fake Chrome/MediaRecorder/OPFS, no real capture. */
const test=require("node:test"), assert=require("node:assert/strict");
const vm=require("node:vm"), fs=require("node:fs"), path=require("node:path");
const {randomUUID}=require("node:crypto");
const src=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
function setup({failMP4=false,empty=false}={}){
  const files=new Map(),revoke=[],notifications=[],recorders=[],gains=[];
  let listener, now=Date.now();
  const makeTrack=()=>({readyState:"live",events:{},stop(){this.stopped=true;this.readyState="ended"},addEventListener(k,f){this.events[k]=f;},end(){this.readyState="ended";this.events.ended?.();},getSettings(){return {height:1080}}});
  const tracks=[makeTrack(),makeTrack()];
  const stream={active:true,getVideoTracks:()=>[tracks[0]],getAudioTracks:()=>[tracks[1]],getTracks:()=>tracks};
  class Recorder{
    static isTypeSupported(){return true;}
    constructor(input,{mimeType,videoBitsPerSecond}){this.input=input;this.mimeType=mimeType;this.bitrate=videoBitsPerSecond;this.state="inactive";this.events={};recorders.push(this);}
    addEventListener(k,f){(this.events[k] ||= []).push(f);}
    emit(k,v){for(const f of this.events[k]||[])f(v);}
    start(){if(failMP4&&this.mimeType.startsWith("video/mp4"))throw Error("MP4 encoder unavailable");this.state="recording";}
    pause(){this.state="paused";}
    resume(){this.state="recording";}
    stop(){this.state="inactive";queueMicrotask(()=>{if(!empty)this.emit("dataavailable",{data:new Blob(["test"],{type:this.mimeType})});this.emit("stop");});}
  }
  const dir={
    async getFileHandle(n){return {async createWritable(){let chunks=[];return {async write(b){chunks.push(b)},async close(){files.set(n,new Blob(chunks))},async abort(){}}},async getFile(){return files.get(n)}}},
    async removeEntry(n){files.delete(n)},
    async *entries(){for(const [n,file] of files)yield [n,{kind:"file",async getFile(){return file}}]}
  };
  const context=vm.createContext({console,setTimeout,clearTimeout,setInterval,clearInterval,crypto:{randomUUID},TextEncoder,Date:class extends Date{static now(){return now;}},
    Blob,URL:class extends URL{static createObjectURL(){return "blob:test/"+randomUUID()}static revokeObjectURL(u){revoke.push(u)}},
    AudioContext:class{constructor(){this.state="running"}createMediaStreamSource(){return {connect(){}}}createGain(){const g={gain:{value:1},connect(){}};gains.push(g);return g;}async close(){}},
    MediaRecorder:Recorder,
    navigator:{mediaDevices:{async getUserMedia(){return stream}},storage:{async getDirectory(){return {async getDirectoryHandle(){return dir}}}}},
    chrome:{runtime:{id:"extension",getURL:f=>"chrome-extension://extension/"+f,onMessage:{addListener(f){listener=f}},async sendMessage(m){notifications.push(m)}}}});
  vm.runInContext(src("shared.js"),context);
  vm.runInContext(src("transcript.js"),context);
  vm.runInContext(src("offscreen.js"),context);
  const send=(type,extra={})=>new Promise((resolve,reject)=>listener({target:"offscreen",type,...extra},{id:"extension"},r=>r.ok?resolve(r.state):reject(Error(r.error))));
  return {send,files,revoke,tracks,recorders,context,gains,stream,dispatch(m,sender){return listener(m,sender,()=>{});},advance(ms){now+=ms;}};
}
const a={key:"udemy.com/course/1",title:"Bài đầu: Giới thiệu",folder:"Khóa học mẫu",ready:true};
const b={key:"udemy.com/course/2",title:"Bài 2",folder:"Khóa học mẫu",ready:true};
test("route validation, Vietnamese filenames, strict MIME extension",()=>{
  const {context}=setup();
  const U=context.UH;
  assert.equal(U.route("https://www.udemy.com/course/example/learn/lecture/123#overview").id,"123");
  assert.equal(U.route("https://notudemy.com/course/example/learn/lecture/1"),null);
  assert.equal(U.route("https://www.udemy.com/course/example/"),null);
  assert.equal(U.fileName(9,"Đánh giá: tiếng Việt","video/webm;codecs=vp8,opus"),"Udemy_helper/Khóa học/9.Đánh giá tiếng Việt.webm");
  assert.equal(U.fileName(100,"","video/mp4"),"Udemy_helper/Khóa học/100.mp4");
  assert.throws(()=>U.fileName(1,"Test","video/unknown"));
});
test("split one tab into sequential files, no duplicate on END, release only on STOP",async()=>{
  const {send,files,revoke,tracks}=setup();
  let s=await send("OPEN",{tabId:8,streamId:"fake"});
  assert.equal(s.enabled,true);
  s=await send("LESSON",{lesson:a,number:1});
  assert.equal(s.recording,true);
  s=await send("END",{key:a.key});
  assert.equal(s.recording,false);assert.equal(s.pending.length,1);
  assert.equal(s.pending[0].filename,"Udemy_helper/Khóa học mẫu/1.Bài đầu Giới thiệu.mp4");
  s=await send("END",{key:a.key});
  assert.equal(s.pending.length,1);
  s=await send("LESSON",{lesson:a,number:2});
  assert.equal(s.recording,false);
  s=await send("LESSON",{lesson:b,number:2});
  assert.equal(s.recording,true);assert.equal(tracks[0].stopped,undefined);
  s=await send("STOP");
  assert.equal(s.enabled,false);assert.equal(s.pending.length,2);
  assert.equal(s.pending[1].filename,"Udemy_helper/Khóa học mẫu/2.Bài 2.mp4");
  assert.equal(tracks.every(x=>x.stopped),true);
  const token=s.pending[0].token;
  s=await send("DOWNLOAD_FAILED",{token,problem:"NETWORK_FAILED"});
  assert.equal(s.pending[0].state,"failed");
  s=await send("RETRY");
  assert.equal(s.pending[0].state,"queued");
  s=await send("DOWNLOAD_MARK",{token,downloadId:42});
  assert.equal(s.pending[0].downloadId,42);
  s=await send("DOWNLOAD_DONE",{token});
  assert.equal(s.pending.length,1);assert.equal(revoke.length,1);assert.equal(files.size,1);
});
test("fallback to actual WebM on MP4 start failure; rapid lesson switch",async()=>{
  const {send}=setup({failMP4:true});
  await send("OPEN",{tabId:1,streamId:"fake"});
  await send("LESSON",{lesson:a,number:1});
  await send("LESSON",{lesson:{...b,ready:false}});
  let s=await send("STATUS");
  assert.equal(s.recording,false);assert.equal(s.pending[0].filename,"Udemy_helper/Khóa học mẫu/1.Bài đầu Giới thiệu.webm");
  s=await send("LESSON",{lesson:b,number:2});
  assert.match(s.mime,/^video\/webm/);
  s=await send("STOP");assert.equal(s.pending.length,2);
});
test("zero-byte segment is not downloaded",async()=>{
  const {send,files}=setup({empty:true});
  await send("OPEN",{tabId:1,streamId:"fake"});
  await send("LESSON",{lesson:a,number:1});
  const s=await send("STOP");
  assert.equal(s.pending.length,0);assert.equal(files.size,0);assert.match(s.error,/Không có dữ liệu/);
});

test("Mute Playback changes speaker gain only; recorder keeps original stream",async()=>{
  const {send,gains,recorders,stream,tracks}=setup();
  let s=await send("OPEN",{tabId:8,streamId:"fake",mutePlayback:true});
  assert.equal(s.mutePlayback,true);assert.equal(gains[0].gain.value,0);
  await send("LESSON",{lesson:a,number:1});
  assert.equal(recorders[0].input,stream);
  s=await send("SET_MONITOR",{mutePlayback:false});
  assert.equal(gains[0].gain.value,1);assert.equal(s.recording,true);
  await send("SET_MONITOR",{mutePlayback:true});
  assert.equal(gains[0].gain.value,0);assert.equal(recorders[0].input,stream);
  assert.equal(tracks[1].enabled,undefined);assert.equal(tracks[1].stopped,undefined);
  await send("STOP");
});
test("Cache cleanup protects current recording and pending downloads; only clears known UUID .part files",async()=>{
  const {send,files}=setup();
  const orphan=randomUUID()+".part";
  files.set(orphan,new Blob(["orphan"]));files.set("other.txt",new Blob(["keep"]));
  await send("OPEN",{tabId:8,streamId:"fake"});
  await send("LESSON",{lesson:a,number:1});
  await assert.rejects(send("CLEAN_CACHE"),/Stop & Save/);
  let s=await send("STOP");assert.equal(s.pending.length,1);
  await assert.rejects(send("CLEAN_CACHE"),/tải\/lưu/);
  s=await send("DOWNLOAD_FAILED",{token:s.pending[0].token,problem:"error"});
  await assert.rejects(send("CLEAN_CACHE"),/Xác nhận/);
  s=await send("CLEAN_CACHE",{discardFailed:true});
  assert.equal(s.pending.length,0);assert.equal(s.cacheResult.count,2);
  assert.equal(files.size,1);assert.equal(files.has("other.txt"),true);
});

test("pause/play sync resumes same recorder and excludes paused wall-clock time",async()=>{
  const {send,recorders,advance}=setup();
  await send("OPEN",{tabId:8,streamId:"fake"});
  let s=await send("LESSON",{lesson:{...a,paused:true}});
  assert.equal(s.recording,false);
  s=await send("LESSON",{lesson:{...a,paused:false},number:1});
  assert.equal(s.phase,"recording");assert.equal(recorders[0].bitrate,8_000_000);
  advance(1500);
  s=await send("LESSON",{lesson:{...a,paused:true}});
  assert.equal(s.phase,"paused");assert.equal(recorders[0].state,"paused");
  advance(5000);s=await send("STATUS");
  assert.equal(s.recordedMs,1500);
  s=await send("LESSON",{lesson:{...a,paused:false}});
  assert.equal(s.phase,"recording");assert.equal(recorders.length,1);
  advance(1000);s=await send("STATUS");assert.equal(s.recordedMs,2500);
  s=await send("STOP");assert.equal(s.pending.length,1);
});
test("encoder error saves partial, retries using same number and next part, then stops normally",async()=>{
  const {send,recorders,advance}=setup();
  await send("OPEN",{tabId:8,streamId:"fake"});
  await send("LESSON",{lesson:a,number:1});
  recorders[0].emit("error",{error:Error("encoder interrupted")});
  let s=await send("STATUS");
  assert.equal(s.phase,"recovering");assert.equal(s.recovery.number,1);
  assert.equal(s.recovery.partIndex,2);assert.equal(s.pending.length,1);
  assert.match(s.pending[0].filename,/chưa hoàn chỉnh/);
  advance(2500);
  s=await send("LESSON",{lesson:{...a,partIndex:2},number:1});
  assert.equal(s.phase,"recording");assert.equal(s.recovery,null);
  assert.equal(recorders.length,2);
  s=await send("STOP");assert.equal(s.pending.length,2);
  assert.match(s.pending[1].filename,/1\.Bài đầu Giới thiệu \(phần 2\)\.mp4/);
});
test("track interruption requests reconnect only when unfinished; manual failure keeps saved data",async()=>{
  const {send,tracks}=setup();
  await send("OPEN",{tabId:8,streamId:"fake",mutePlayback:true});
  await send("LESSON",{lesson:a,number:1});
  tracks[1].end();
  let s=await send("STATUS");assert.equal(s.phase,"recovering");assert.equal(s.reconnect.key,a.key);assert.equal(s.reconnect.partIndex,2);assert.equal(s.pending.length,1);
  s=await send("RECONNECT_FAILED",{problem:"Bật Record lại"});
  assert.equal(s.enabled,false);assert.equal(s.pending.length,1);
  const other=setup();await other.send("OPEN",{tabId:9,streamId:"fake"});
  await other.send("LESSON",{lesson:a,number:1});await other.send("END",{key:a.key});other.tracks[1].end();
  s=await other.send("STATUS");assert.equal(s.reconnect,null);assert.equal(s.enabled,false);
});
test("a second instructional video within the same Lab resets the ended guard",async()=>{
  const {send}=setup();
  const lab={...a,key:"udemy.com/course/lab/5",clipId:"1"};
  await send("OPEN",{tabId:8,streamId:"fake"});await send("LESSON",{lesson:lab,number:1});
  await send("END",{key:lab.key});
  const s=await send("LESSON",{lesson:{...lab,clipId:"2"},number:2});
  assert.equal(s.recording,true);assert.equal(s.clipId,"2");
  await send("STOP");
});

test("offscreen rejects direct capture requests from content scripts and other extension pages",async()=>{
  const t=setup(),m={target:"offscreen",type:"OPEN",tabId:1,streamId:"fake"};
  assert.equal(t.dispatch(m,{id:"extension",tab:{id:1},url:"https://www.udemy.com/course/test/learn/lecture/1"}),undefined);
  assert.equal(t.dispatch(m,{id:"extension",url:"chrome-extension://extension/popup.html"}),undefined);
  assert.equal(t.dispatch(m,{id:"foreign",url:"chrome-extension://foreign/background.js"}),undefined);
  assert.equal((await t.send("STATUS")).enabled,false);
});

test("workspace finalization keeps capture armed, saves partial with explicit status, and permits next lesson",async()=>{
  const {send}=setup();
  await send("OPEN",{tabId:1,streamId:"fake"});
  await send("LESSON",{lesson:a,number:1});
  const s=await send("END",{key:a.key,partial:true});
  assert.equal(s.enabled,true);assert.equal(s.recording,false);
  assert.equal(s.lastFinish.ok,true);assert.match(s.pending[0].filename,/chưa hoàn chỉnh/);
  const next=await send("LESSON",{lesson:b,number:2});assert.equal(next.recording,true);
});
test("empty failed workspace recording reports finalization failure, never pretends saved",async()=>{
  const {send}=setup({empty:true});
  await send("OPEN",{tabId:1,streamId:"fake"});
  await send("LESSON",{lesson:a,number:1});
  const s=await send("END",{key:a.key,partial:true});
  assert.equal(s.lastFinish.ok,false);assert.equal(s.pending.length,0);
});

test("recording end queues video and matching UTF-8 text sidecars, releases sampling timer",async()=>{
  const t=setup();
  t.context.chrome.runtime.sendMessage=async m=>m.type==="SAMPLE_TRANSCRIPT"?{source:"vi",rows:[{start:0,end:2,text:"Xin chào"}]}:null;
  await t.send("OPEN",{tabId:1,streamId:"fake"});
  await t.send("LESSON",{lesson:{...a,captionLang:"vi"},number:3});
  const s=await t.send("STOP");
  assert.equal(s.pending.length,3);
  const base=s.pending[0].filename.slice(0,-4);
  assert.equal(s.pending[1].filename,base+".vi.txt");assert.equal(s.pending[2].filename,base+".vi.srt");
  const next=await t.send("DOWNLOAD_DONE",{token:s.pending[1].token});
  assert.equal(next.pending.length,2);assert.equal(t.files.size,1);
});
