/* Dependency-free contract tests. Fake Chrome/MediaRecorder/OPFS, no real capture. */
const test=require("node:test"), assert=require("node:assert/strict");
const vm=require("node:vm"), fs=require("node:fs"), path=require("node:path");
const {randomUUID}=require("node:crypto");
const src=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
function setup({failMP4=false,empty=false}={}){
  const files=new Map(),revoke=[],notifications=[],recorders=[],gains=[];
  let listener, tracks=[{stop(){this.stopped=true},addEventListener(){}},{stop(){this.stopped=true},addEventListener(){}}];
  const stream={active:true,getVideoTracks:()=>[tracks[0]],getAudioTracks:()=>[tracks[1]],getTracks:()=>tracks};
  class Recorder{
    static isTypeSupported(){return true;}
    constructor(input,{mimeType}){this.input=input;this.mimeType=mimeType;this.state="inactive";this.events={};recorders.push(this);}
    addEventListener(k,f){(this.events[k] ||= []).push(f);}
    emit(k,v){for(const f of this.events[k]||[])f(v);}
    start(){if(failMP4&&this.mimeType.startsWith("video/mp4"))throw Error("MP4 encoder unavailable");this.state="recording";}
    stop(){this.state="inactive";queueMicrotask(()=>{if(!empty)this.emit("dataavailable",{data:new Blob(["test"],{type:this.mimeType})});this.emit("stop");});}
  }
  const dir={
    async getFileHandle(n){return {async createWritable(){let chunks=[];return {async write(b){chunks.push(b)},async close(){files.set(n,new Blob(chunks))},async abort(){}}},async getFile(){return files.get(n)}}},
    async removeEntry(n){files.delete(n)},
    async *entries(){for(const [n,file] of files)yield [n,{kind:"file",async getFile(){return file}}]}
  };
  const context=vm.createContext({console,setTimeout,clearTimeout,crypto:{randomUUID},TextEncoder,
    Blob,URL:class extends URL{static createObjectURL(){return "blob:test/"+randomUUID()}static revokeObjectURL(u){revoke.push(u)}},
    AudioContext:class{constructor(){this.state="running"}createMediaStreamSource(){return {connect(){}}}createGain(){const g={gain:{value:1},connect(){}};gains.push(g);return g;}async close(){}},
    MediaRecorder:Recorder,
    navigator:{mediaDevices:{async getUserMedia(){return stream}},storage:{async getDirectory(){return {async getDirectoryHandle(){return dir}}}}},
    chrome:{runtime:{id:"extension",onMessage:{addListener(f){listener=f}},async sendMessage(m){notifications.push(m)}}}});
  vm.runInContext(src("shared.js"),context);
  vm.runInContext(src("offscreen.js"),context);
  const send=(type,extra={})=>new Promise((resolve,reject)=>listener({target:"offscreen",type,...extra},{id:"extension"},r=>r.ok?resolve(r.state):reject(Error(r.error))));
  return {send,files,revoke,tracks,recorders,context,gains,stream};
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
