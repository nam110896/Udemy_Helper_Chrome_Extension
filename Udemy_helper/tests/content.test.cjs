/* Minimal DOM contract fixture for the Vietnamese survey and caption menu.
   Not a real Udemy browser. Deliberately no npm dependencies. */
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
async function fixture({language="vi",hasVietnamese=true,hasEnglish=true,alreadyOpen=false,sticky=false,stuck=false,noExpanded=false,noButton=false,englishText="English [Auto]",viText="Vietnamese (Auto-generated)",offText="Off"}={}){
  let now=1000,interval,scheduled=[],open=alreadyOpen,chosen=null,survey=false,played=0;
  const listeners={},clicks=[];
  function el(text,extra={}){
    return {textContent:text,disabled:false,isConnected:true,
      getClientRects(){return [{}]},getAttribute(name){return this.attrs?.[name]??null;},
      querySelectorAll(){return []},querySelector(){return null},closest(){return null},
      matches(){return false},contains(other){return this===other},click(){clicks.push(text)},...extra};
  }
  const player=el("",{currentSrc:"blob:lesson",src:"",srcObject:null,readyState:4,clientWidth:640,clientHeight:360,
    duration:60,currentTime:15,paused:false,ended:false,textTracks:[],
    addEventListener(name,fn){listeners[name]=fn;},removeEventListener(){},async play(){played++;this.paused=false;}});
  const later=el("Hỏi tôi sau",{click(){clicks.push(this.textContent);survey=false;}});
  const courseEnd=el("Hỏi tôi khi kết thúc khóa học",{click(){clicks.push(this.textContent);survey=false;}});
  const rating=el("Bạn hiện sẽ xếp hạng trải nghiệm của mình về khóa học này ở mức nào? Chọn xếp hạng Hỏi tôi sau Hỏi tôi khi kết thúc khóa học",
    {querySelectorAll(){return [later,courseEnd];}});
  const english=el(englishText,{click(){chosen="en";open=sticky;clicks.push(this.textContent)}});
  const vietnamese=el(viText,{click(){chosen="vi";open=sticky;clicks.push(this.textContent)}});
  const off=el(offText,{click(){chosen="off";open=sticky;clicks.push(this.textContent)}});
  const menu=el("",{setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},dispatchEvent(event){if(!stuck&&event.key==="Escape"){open=false;clicks.push("Escape");}},attrs:{"data-purpose":"captions-menu"},contains(el){return [english,vietnamese,off].includes(el)},querySelectorAll(){return [...(hasEnglish?[english]:[]),...(hasVietnamese?[vietnamese]:[]),off]}});
  const button=el("Captions",{getAttribute(name){if(name==="aria-expanded")return noExpanded?null:String(open);if(name==="aria-controls")return "cc-menu";return null;},
    click(){if(!open||!stuck)open=!open;clicks.push("toggle captions")}});
  const doc={documentElement:{},addEventListener(name,fn){listeners["doc"+name]=fn;},getElementById(id){return id==="cc-menu"&&open?menu:null;},
    querySelector(){return null;},
    querySelectorAll(q){
      if(q==="video")return [player];
      if(q.includes('[role="dialog"]')&&q.includes("course-rating"))return survey?[rating]:[];
      if(q.startsWith('button[data-purpose="captions-dropdown"]'))return noButton?[]:[button];
      if(q.includes('[role="listbox"]'))return open?[menu]:[];
      return [];
    }};
  const win={addEventListener(){}};win.top=win;
  const context=vm.createContext({KeyboardEvent:class{constructor(type,data){Object.assign(this,data)}},console,URL,TextEncoder,window:win,document:doc,
    location:{href:"https://www.udemy.com/course/test/learn/lecture/1",hostname:"www.udemy.com"},
    HTMLMediaElement:{HAVE_CURRENT_DATA:2},getComputedStyle(){return {visibility:"visible"}},
    MutationObserver:class{observe(){}},performance:{now:()=>now},Date:class extends Date{static now(){return now;}},
    setTimeout(fn){scheduled.push(fn);return scheduled.length;},setInterval(fn){interval=fn;return 1;},
    chrome:{storage:{local:{async get(){return {settings:{autoSkipSurvey:true,subtitle:language}}}},onChanged:{addListener(fn){listeners.change=fn;}}},
      runtime:{async sendMessage(){return {ok:true}},onMessage:{addListener(fn){listeners.message=fn}}}}});
  vm.runInContext(src("shared.js"),context);vm.runInContext(src("content.js"),context);
  await Promise.resolve();await Promise.resolve();
  async function step(ms=600){
    now+=ms;interval();
    const pending=scheduled;scheduled=[];
    for(const fn of pending)fn();
    await Promise.resolve();await Promise.resolve();
  }
  function snapshot(){let result;listeners.message({target:"content",type:"GET_LESSON"},{},r=>result=r);return result;}
  return {step,snapshot,clicks,player,doc,el,official:()=>new Promise(resolve=>listeners.message({target:"content",type:"OFFICIAL_DOWNLOAD"},{},resolve)),english,vietnamese,
    menu,hover(){listeners.docpointerover({isTrusted:true,target:{closest(){return button;}}})},get open(){return open;},dismiss(){open=false;},interact(){listeners.docpointerdown({isTrusted:true});},
    manual(el){open=true;listeners.docclick({isTrusted:true,target:{closest(){return el;}}});el.click();},
    next(){context.location.href="https://www.udemy.com/course/test/learn/lecture/2";player.currentSrc="blob:second";player.currentTime=0;},
showEnglish(){hasEnglish=true;},select(lang){listeners.change({settings:{newValue:{subtitle:lang}}},"local");},setSurvey(v){survey=v;},get chosen(){return chosen},get played(){return played},context};
}
test("prioritize Hỏi tôi khi kết thúc khóa học; resume the same previously playing video",async()=>{
  const f=await fixture();
  await f.step();await f.step(); // originally playing
  f.player.paused=true;f.setSurvey(true);
  await f.step();
  assert.equal(f.clicks.includes("Hỏi tôi khi kết thúc khóa học"),true);
  assert.equal(f.clicks.includes("Hỏi tôi sau"),false);
  await f.step(600);
  assert.equal(f.played,1);
});
test("Vietnamese selection does not click English if Vietnamese missing",async()=>{
  const f=await fixture({language:"vi",hasVietnamese:false});
  for(let i=0;i<14;i++)await f.step(600);
  assert.equal(f.chosen,"off");
  assert.equal(f.snapshot().subtitle.state,"off");
  assert.equal(f.clicks.includes("English [Auto]"),false);
});
test("select English or Vietnamese exactly, without repeatedly opening the menu",async()=>{
  for(const lang of ["vi","en"]){
    const f=await fixture({language:lang});
    for(let i=0;i<9;i++)await f.step(650);
    assert.equal(f.chosen,lang);
    assert.equal(f.snapshot().subtitle.state,"applied");
    assert.equal(f.clicks.filter(x=>x==="toggle captions").length,1);
  }
});
test("recognize rating labels and only the two approved subtitle settings",async()=>{
  const {context}=await fixture();
  const U=context.UH;
  assert.equal(U.surveyRank("Hỏi tôi khi kết thúc khóa học"),3);
  assert.equal(U.surveyRank("Ask me when I finish the course"),3);
  assert.equal(U.surveyRank("Hỏi tôi sau"),2);
  assert.equal(U.surveyRank("Submit rating"),0);
  assert.equal(U.subtitleLanguage("English [Auto]"),"en");
  assert.equal(U.subtitleLanguage("Tiếng Việt"),"vi");
  assert.equal(U.subtitleLanguage("Spanish"),null);
  assert.equal(U.validSetting("subtitle","vi-en"),false);
});
async function ticks(f,n=18){for(let i=0;i<n;i++)await f.step(600);}
test("localized caption matrix rejects settings, unrelated languages and mixed labels",async()=>{
  const U=(await fixture()).context.UH;
  for(const value of ["Tiếng Anh [Tự động]","Tiếng Anh [Tự động]".normalize("NFD"),"English (UK) [Auto]","EN_us","en-GB","Tiếng Anh (Mỹ)","English\u200b[Auto]"])assert.equal(U.subtitleLanguage(value),"en",value);
  for(const value of ["Tiếng Việt", "TIẾNG VIỆT [TỰ ĐỘNG]","Tieng Viet","vietnamese","Vietnameses","vi-VN","Vietnamese [Auto]"])assert.equal(U.subtitleLanguage(value),"vi",value);
  for(const value of ["English (Vietnamese)","Vietnamese / English","Cài đặt phụ đề","Tiếng Đức [Tự động]","Spanish (Spain)","English settings"])assert.equal(U.subtitleLanguage(value),null,value);
  for(const value of ["Tắt","Off","Tắt phụ đề"])assert.equal(U.subtitleLanguage(value),"off");
});
test("Vietnamese Udemy UI detects English in an already-open menu without a known button",async()=>{
  const f=await fixture({language:"en",alreadyOpen:true,noButton:true,englishText:"Tiếng Anh [Tự động]",viText:"Tiếng Việt"});
  await ticks(f);assert.deepEqual(f.clicks,["Tiếng Anh [Tự động]"]);
});
test("when English is missing choose Tắt once, never Vietnamese",async()=>{
  const f=await fixture({language:"en",hasEnglish:false,offText:"Tắt",viText:"Tiếng Việt"});
  await ticks(f);assert.deepEqual(f.clicks,["toggle captions","Tắt"]);assert.equal(f.snapshot().subtitle.state,"off");
});
test("late English rows win before missing-language fallback",async()=>{
  const f=await fixture({language:"en",hasEnglish:false,alreadyOpen:true});
  await ticks(f,6);f.showEnglish();await ticks(f);assert.equal(f.chosen,"en");assert.ok(!f.clicks.includes("Off"));
});
test("popup preference change applies immediately to same lecture",async()=>{
  const f=await fixture({language:"en",viText:"Vietnameses"});
  await ticks(f);assert.equal(f.chosen,"en");f.select("vi");await ticks(f);assert.equal(f.chosen,"vi");
});
test("native fallback disables unrelated captions, leaves metadata alone, handles late tracks",async()=>{
  const f=await fixture({language:"en",noButton:true});
  const tracks=f.player.textTracks;
  tracks.push({kind:"metadata",mode:"hidden"},{kind:"captions",language:"vi",mode:"showing"});
  await ticks(f);assert.equal(tracks[1].mode,"disabled");assert.equal(tracks[0].mode,"hidden");
  tracks.push({kind:"subtitles",language:"en-GB",mode:"disabled"});await ticks(f);assert.equal(tracks[2].mode,"showing");
});
test("ambiguous row metadata does not choose the wrong track or turn off",async()=>{
  const f=await fixture({language:"en",hasVietnamese:false});
  f.english.attrs={"data-language":"vi"};await ticks(f);assert.equal(f.chosen,null);assert.equal(f.snapshot().subtitle.state,"unavailable");
});
test("unknown menu shows an honest status instead of claiming captions are disabled",async()=>{
  const f=await fixture({noButton:true});await ticks(f);assert.equal(f.snapshot().subtitle.state,"unavailable");
});
test("manual player selection wins through polling, popup changes and new lessons reset it",async()=>{
  const f=await fixture({language:"en"});await ticks(f);
  f.manual(f.vietnamese);await ticks(f);
  assert.equal(f.snapshot().subtitle.state,"manual");assert.equal(f.chosen,"vi");
  f.select("vi");await ticks(f);assert.equal(f.snapshot().subtitle.state,"applied");
  f.manual(f.english);await ticks(f);assert.equal(f.chosen,"en");
  f.next();await ticks(f);assert.equal(f.chosen,"vi");
});
test("a user's choice during menu discovery cancels pending automatic selection",async()=>{
  const f=await fixture({language:"en"});await ticks(f,5);
  f.manual(f.vietnamese);await ticks(f);assert.equal(f.chosen,"vi");
  assert.equal(f.snapshot().subtitle.state,"manual");
});

test("sticky Tiếng Anh menu without aria-expanded closes once and keeps captions",async()=>{
  const f=await fixture({language:"en",sticky:true,noExpanded:true,englishText:"Tiếng Anh [Tự động]"});
  await ticks(f);assert.equal(f.chosen,"en");assert.equal(f.open,false);
  assert.deepEqual(f.clicks,["toggle captions","Tiếng Anh [Tự động]","toggle captions"]);
});
test("pre-opened caption panel closes after Vietnamese, Off or checked selection",async()=>{
  for(const opts of [{},{hasVietnamese:false},{checked:true}]){
    const f=await fixture({alreadyOpen:true,sticky:true,...opts});
    if(opts.checked)f.vietnamese.attrs={"aria-checked":"true"};
    await ticks(f);assert.equal(f.open,false);
    assert.equal(f.clicks.filter(x=>x==="toggle captions").length,1);
    if(opts.checked)assert.deepEqual(f.clicks,["toggle captions"]);
  }
});
test("a sticky captions menu with no associated toggle accepts scoped Escape",async()=>{
  const f=await fixture({alreadyOpen:true,sticky:true,noButton:true});
  await ticks(f);assert.equal(f.open,false);assert.equal(f.clicks.at(-1),"Escape");
});
test("no delayed toggle after player self-dismissal or user interaction",async()=>{
  for(const user of [true,false]){
    const f=await fixture({sticky:true,alreadyOpen:true});
    for(let i=0;i<15&&!f.chosen;i++)await f.step();
    assert.equal(f.chosen,"vi");
    if(user)f.interact();else f.dismiss();
    await ticks(f);assert.equal(f.open,user);assert.equal(f.clicks.length,1);
  }
});

test("manual English choice closes the list while preserving the learner override",async()=>{
  const f=await fixture({sticky:true,noExpanded:true,language:"vi"});
  await ticks(f);f.manual(f.english);await ticks(f);
  assert.equal(f.open,false);assert.equal(f.chosen,"en");assert.equal(f.snapshot().subtitle.state,"manual");
});

test("stuck caption panel is hidden after Escape fails and restored on CC hover",async()=>{
  const f=await fixture({language:"en",sticky:true,stuck:true,noExpanded:true,englishText:"Tiếng Anh [Tự động]"});
  await ticks(f);assert.equal(f.chosen,"en");assert.equal(f.menu.attrs["data-uh-dismissed-panel"],"captions");
  f.hover();await ticks(f);assert.equal(f.menu.attrs["data-uh-dismissed-panel"],undefined);
  assert.equal(f.clicks.filter(x=>x==="toggle captions").length,2);
});
test("never hide a caption wrapper containing the player",async()=>{
  const f=await fixture({sticky:true,stuck:true});
  f.menu.contains=x=>x===f.player;
  await ticks(f);assert.equal(f.menu.attrs["data-uh-dismissed-panel"],undefined);
});

test("official download uses the visible enabled lecture command only",async()=>{
 const f=await fixture();await ticks(f);
 const orig=f.doc.querySelectorAll;
 const item=f.el("Download lecture",{closest:q=>q.includes('role="menu"')?{}:null});
 f.doc.querySelectorAll=q=>q.includes('a,[role="menuitem"]')?[item]:orig(q);
 const response=f.official();await f.step();assert.equal((await response).clicked,true);
 item.disabled=true;const blocked=f.official();await f.step();assert.equal((await blocked).clicked,false);
 assert.equal(f.clicks.filter(x=>x==="Download lecture").length,1);
});
