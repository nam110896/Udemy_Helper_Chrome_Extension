const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
function setup(){
  const url1="https://www.udemy.com/course/test/learn/lecture/1";
  const url2="https://www.udemy.com/course/test/learn/lecture/2";
  const a={key:"www.udemy.com/test/1",title:"Lesson 1",ready:true,url:url1};
  const b={key:"www.udemy.com/test/2",title:"Lesson 2",ready:true,url:url2};
  let current=a,listener,exists=false;
  let s={enabled:false,recording:false,tabId:null,lessonKey:null,pending:[],error:""};
  const storage={},calls=[],removed=[],downloads=[],items=[
    {id:11,filename:"/Downloads/Udemy_helper/test/1.Title.mp4",state:"complete",exists:true,byExtensionId:"fake",fileSize:42},
    {id:12,filename:"/Downloads/Udemy_helper/test/2.Title.webm",state:"complete",exists:true,byExtensionId:"other",fileSize:15},
    {id:13,filename:"/Downloads/other.mp4",state:"complete",exists:true,byExtensionId:"fake",fileSize:50},
    {id:14,filename:"/Downloads/Udemy_helper/test/3.Title.mp4",state:"in_progress",exists:true,byExtensionId:"fake",fileSize:50},
    {id:15,filename:"C:\\Downloads\\Udemy_helper\\test\\4.Title.mp4",state:"complete",exists:true,byExtensionId:"fake",fileSize:10}
  ];
  const event=()=>({addListener(){}});
  const extension="chrome-extension://fake/";
  const chrome={
    runtime:{id:"fake",getURL:f=>extension+f,async getContexts(){return exists?[{}]:[]},onMessage:{addListener(f){listener=f}},
      async sendMessage(m){
        calls.push(m);
        if(m.type==="OPEN")s={...s,enabled:true,tabId:m.tabId,mutePlayback:m.mutePlayback,reconnect:null,recovery:m.resume||null};
        if(m.type==="SET_MONITOR")s={...s,mutePlayback:m.mutePlayback};
        if(m.type==="LESSON"){
          if(s.lessonKey!==m.lesson.key)s={...s,lessonKey:m.lesson.key,recording:false,endedKey:null};
          if(m.lesson.ready&&m.number)s={...s,recording:true,recovery:null};
        }
        if(m.type==="END")s={...s,recording:false,endedKey:m.key,lastFinish:{key:m.key,clipId:s.clipId??null,ok:s.finishOk!==false}};
        if(m.type==="STOP")s={...s,recording:false,enabled:false,tabId:null,lessonKey:null};
        return {ok:true,state:{...s}};
      }},
    storage:{local:{async get(k){return {[k]:storage[k]}},async set(obj){Object.assign(storage,obj)}}},
    tabs:{async get(id){return {id,url:id===7?current.url:"https://example.com/"}},async sendMessage(){return current},onRemoved:event(),onUpdated:event()},
    offscreen:{async createDocument(){exists=true}},
    tabCapture:{async getMediaStreamId(){return "fake-stream"}},
    action:{async setBadgeText(){},async setBadgeBackgroundColor(){}},
    downloads:{onChanged:event(),async search(q){
      return items.filter(d=>(q.id===undefined||d.id===q.id)&&(!q.filenameRegex||new RegExp(q.filenameRegex).test(d.filename))&&(!q.state||d.state===q.state)&&(!q.url||q.url===d.url));
    },async download(options){
      downloads.push(options);const id=100+downloads.length;
      items.push({id,url:options.url,byExtensionId:"fake",filename:"/Downloads/"+options.filename,state:"in_progress",exists:true});return id;
    },async removeFile(id){const d=items.find(x=>x.id===id);if(!d)throw Error("missing");d.exists=false;removed.push(id);}}
  };
  const ctx=vm.createContext({console:{...console,error(){}},chrome,URL,TextEncoder});
  ctx.importScripts=f=>vm.runInContext(src(f),ctx);
  vm.runInContext(src("background.js"),ctx);
  const popup={id:"fake",url:extension+"popup.html"};
  const course=()=>({id:"fake",url:current.url,frameId:0,tab:{id:7}});
  const send=(type,extra={},sender=popup)=>new Promise(resolve=>listener({target:"background",type,...extra},sender,resolve));
  return {a,b,send,course,storage,calls,removed,items,downloads,ctx,setCurrent(v){current=v},setState(v){s={...s,...v}}};
}
test("coordinator limits capture to course, ignores stale events and does not increment for ended lesson",async()=>{
  const t=setup();
  let r=await t.send("START",{tabId:9});
  assert.equal(r.ok,false);assert.match(r.error,/Udemy/);
  r=await t.send("START",{tabId:7});
  assert.equal(r.ok,true);assert.equal(r.state.recording,true);assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
  await t.send("ENDED",{lesson:t.a},t.course());
  await t.send("LESSON",{lesson:t.a},t.course());
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
  t.setCurrent(t.b);
  await t.send("LESSON",{lesson:t.a},t.course()); // stale route
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
  await t.send("LESSON",{lesson:{...t.b,ready:false}},t.course());
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
  await t.send("LESSON",{lesson:t.b},t.course());
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,2);
  r=await t.send("STOP");
  assert.equal(r.state.enabled,false);
});
test("recording cannot be started by a course content message or non-popup extension page",async()=>{
  const t=setup();
  const r=await t.send("START",{tabId:7},t.course());
  assert.equal(r.ok,false);assert.equal(t.storage.courseIndex,undefined);
});

test("per-course sequence starts at 1 and folder is stable, sanitized and collision-safe",async()=>{
  const t=setup();
  await t.send("START",{tabId:7});
  const c={url:"https://www.udemy.com/course/another/learn/lecture/8",key:"www.udemy.com/another/8",title:"Khóa học",courseTitle:"test",ready:true};
  t.setCurrent(c);await t.send("LESSON",{lesson:c},t.course());
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
  assert.equal(t.storage.courseIndex["www.udemy.com/another"].count,1);
  assert.notEqual(t.storage.courseIndex["www.udemy.com/test"].folder,t.storage.courseIndex["www.udemy.com/another"].folder);
  t.setCurrent(t.b);await t.send("LESSON",{lesson:t.b},t.course());
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,2);
});
test("only en or vi accepted; mute is persisted and applied without rotation",async()=>{
  const t=setup();
  let r=await t.send("SET_SETTINGS",{key:"subtitle",value:"vi-en"});assert.equal(r.ok,false);
  r=await t.send("SET_SETTINGS",{key:"subtitle",value:"vi"});assert.equal(r.settings.subtitle,"vi");
  await t.send("SET_SETTINGS",{key:"mutePlayback",value:true});
  r=await t.send("START",{tabId:7});assert.equal(r.state.mutePlayback,true);
  r=await t.send("SET_SETTINGS",{key:"mutePlayback",value:false});assert.equal(r.state.mutePlayback,false);
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
});
test("storage deletion requires confirmation and only removes completed existing owned videos",async()=>{
  const t=setup();
  let r=await t.send("GET_STORAGE");
  assert.equal(r.storage.count,2);assert.equal(r.storage.bytes,52);
  r=await t.send("DELETE_VIDEOS",{ids:[11,12,13,14,15]});assert.equal(r.ok,false);
  r=await t.send("DELETE_VIDEOS",{confirmed:true,ids:[11,12,13,14,15]});
  assert.equal(r.result.count,2);assert.equal(r.result.skipped,3);assert.deepEqual(t.removed,[11,15]);
  assert.equal(r.storage.count,0);
});

test("skipped quiz, assignment and article never consume recording sequence; next video continues",async()=>{
  const t=setup();let r=await t.send("START",{tabId:7});
  assert.equal(r.ok,true);
  const quiz={key:null,itemKey:"www.udemy.com/test/quiz/40",nonVideo:"quiz",ready:false,url:"https://www.udemy.com/course/test/learn/quiz/40"};
  const assignment={key:null,itemKey:"www.udemy.com/test/assignment/40",nonVideo:"assignment",ready:false,url:"https://www.udemy.com/course/test/learn/assignment/40"};
  const article={key:"www.udemy.com/test/41",itemKey:"www.udemy.com/test/lecture/41",nonVideo:"document",ready:false,url:"https://www.udemy.com/course/test/learn/lecture/41"};
  for(const item of [quiz,assignment,article]){
    t.setCurrent(item);await t.send("LESSON",{lesson:item},t.course());
    assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
  }
  t.setCurrent(t.b);await t.send("LESSON",{lesson:t.b},t.course());
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,2);
});

test("paused video can arm capture without reserving sequence; recording starts on play",async()=>{
  const t=setup();t.setCurrent({...t.a,paused:true});
  let r=await t.send("START",{tabId:7});assert.equal(r.ok,true);assert.equal(t.storage.courseIndex,undefined);
  t.setCurrent({...t.a,paused:false});await t.send("LESSON",{lesson:{...t.a,paused:false}},t.course());
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
});
test("same-video reconnect reuses number and folder after capture interruption",async()=>{
  const t=setup();await t.send("START",{tabId:7});
  t.setState({recording:false,reconnect:{key:t.a.key,number:1,folder:"test",partIndex:2,retryAt:0,deadline:Date.now()+30000,tabId:7,mutePlayback:true},recovery:null});
  const r=await t.send("GET_STATUS");
  assert.equal(r.ok,true);assert.equal(r.state.recording,true);
  assert.equal(t.storage.courseIndex["www.udemy.com/test"].count,1);
  const cmd=t.calls.filter(x=>x.type==="LESSON").at(-1);
  assert.equal(cmd.number,1);assert.equal(cmd.lesson.partIndex,2);
});

const token="0184a642-2c62-4e6d-80b4-fe0b18b21000";
const video={token,state:"queued",url:"blob:chrome-extension://fake/0184a642-2c62-4e6d-80b4-fe0b18b21001",filename:"Udemy_helper/Khóa học/1.Tiếng Việt.mp4"};
async function reconcile(t,p){t.ctx.payload={pending:[p]};await vm.runInContext("savePending(payload)",t.ctx);}
test("download boundary rejects remote URLs, foreign blobs, traversal and non-video files",async()=>{
  const t=setup();
  for(const p of [
    {...video,url:"https://example.com/evil.js"},
    {...video,url:"blob:chrome-extension://other/0184a642-2c62-4e6d-80b4-fe0b18b21001"},
    {...video,url:video.url+"?query"},
    {...video,filename:"Udemy_helper/../1.Test.mp4"},
    {...video,filename:"Udemy_helper/test/../../1.Test.mp4"},
    {...video,filename:"Udemy_helper/test/1.Test.exe"},
    {...video,filename:"Udemy_helper/test/1.Test:evil.mp4"},
    {...video,filename:"Udemy_helper/test/1.Test\\evil.mp4"},
    {...video,token:"bad"}
  ])await reconcile(t,p);
  assert.equal(t.downloads.length,0);
  assert.equal(t.calls.filter(x=>x.type==="DOWNLOAD_FAILED").length,9);
});
test("valid local MP4 and WebM object URLs are downloaded with collision protection",async()=>{
  const t=setup();
  await reconcile(t,video);
  await reconcile(t,{...video,token:"0184a642-2c62-4e6d-80b4-fe0b18b21002",url:video.url.replace(/001$/,"003"),filename:"Udemy_helper/Khóa học/2.webm"});
  assert.equal(t.downloads.length,2);
  assert.equal(t.downloads[0].conflictAction,"uniquify");
  assert.equal(t.calls.filter(x=>x.type==="DOWNLOAD_MARK").length,2);
});
test("a foreign or mismatched download ID cannot finalize recorder data",async()=>{
  const t=setup();
  t.items.push({id:20,url:video.url,byExtensionId:"other",state:"complete"});
  t.items.push({id:21,url:"blob:chrome-extension://fake/other",byExtensionId:"fake",state:"complete"});
  await reconcile(t,{...video,state:"downloading",downloadId:20});
  await reconcile(t,{...video,state:"downloading",downloadId:21});
  assert.equal(t.calls.filter(x=>x.type==="DOWNLOAD_DONE").length,0);
  assert.equal(t.calls.filter(x=>x.type==="DOWNLOAD_FAILED").length,2);
  await reconcile(t,video);assert.equal(t.downloads.length,1); // never reuse foreign URL
  const own=t.items.at(-1);own.state="complete";
  await reconcile(t,{...video,state:"downloading",downloadId:own.id});
  assert.equal(t.calls.filter(x=>x.type==="DOWNLOAD_DONE").length,1);
});

test("destructive Lab setting requires explicit confirmation; default is close",async()=>{
  const t=setup();
  assert.equal((await t.send("GET_STATUS")).settings.labExitMode,"close");
  assert.equal((await t.send("SET_SETTINGS",{key:"labExitMode",value:"end"})).ok,false);
  assert.equal((await t.send("SET_SETTINGS",{key:"labExitMode",value:"end",confirmed:true})).settings.labExitMode,"end");
});
test("workspace finalize requires correct route, respects setting, and returns actual save result",async()=>{
  const t=setup();
  await t.send("SET_SETTINGS",{key:"autoNext",value:true});
  await t.send("START",{tabId:7});
  const lesson={...t.a,itemKey:"www.udemy.com/test/lecture/1"};
  assert.equal((await t.send("FINALIZE_WORKSPACE_VIDEO",{lesson},t.course())).finalized,true);
  assert.equal((await t.send("FINALIZE_WORKSPACE_VIDEO",{lesson:{...lesson,itemKey:"wrong"}},t.course())).ok,false);
  t.setState({recording:true,finishOk:false});
  assert.equal((await t.send("FINALIZE_WORKSPACE_VIDEO",{lesson,partial:true},t.course())).finalized,false);
  assert.equal(t.calls.filter(x=>x.type==="END").at(-1).partial,true);
});
test("transcript queue accepts only tagged local text files",async()=>{
 const t=setup();for(const ext of ["en.txt","vi.srt","panel.exe","en.js"])await reconcile(t,{...video,kind:"transcript",filename:"Udemy_helper/course/1."+ext,url:video.url.replace(/001$/,String(100+t.calls.length))});
 assert.equal(t.downloads.length,2);
});
