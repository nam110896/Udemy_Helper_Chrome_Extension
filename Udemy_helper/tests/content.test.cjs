/* Minimal DOM contract fixture for the Vietnamese survey and caption menu.
   Not a real Udemy browser. Deliberately no npm dependencies. */
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
async function fixture({language="vi",hasVietnamese=true}={}){
  let now=1000,interval,scheduled=[],open=false,chosen=null,survey=false,played=0;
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
  const english=el("English [Auto]",{click(){chosen="en";open=false;clicks.push(this.textContent)}});
  const vietnamese=el("Vietnamese (Auto-generated)",{click(){chosen="vi";open=false;clicks.push(this.textContent)}});
  const off=el("Off");
  const menu=el("",{attrs:{"data-purpose":"captions-menu"},querySelectorAll(){return hasVietnamese?[english,vietnamese,off]:[english,off]}});
  const button=el("Captions",{getAttribute(name){if(name==="aria-expanded")return String(open);if(name==="aria-controls")return "cc-menu";return null;},
    click(){open=!open;clicks.push("toggle captions")}});
  const doc={documentElement:{},getElementById(id){return id==="cc-menu"&&open?menu:null;},
    querySelector(){return null;},
    querySelectorAll(q){
      if(q==="video")return [player];
      if(q.includes('[role="dialog"]')&&q.includes("course-rating"))return survey?[rating]:[];
      if(q.startsWith('button[data-purpose="captions-dropdown"]'))return [button];
      if(q.includes('[role="listbox"]'))return open?[menu]:[];
      return [];
    }};
  const win={addEventListener(){}};win.top=win;
  const context=vm.createContext({console,URL,TextEncoder,window:win,document:doc,
    location:{href:"https://www.udemy.com/course/test/learn/lecture/1",hostname:"www.udemy.com"},
    HTMLMediaElement:{HAVE_CURRENT_DATA:2},getComputedStyle(){return {visibility:"visible"}},
    MutationObserver:class{observe(){}},performance:{now:()=>now},Date:class extends Date{static now(){return now;}},
    setTimeout(fn){scheduled.push(fn);return scheduled.length;},setInterval(fn){interval=fn;return 1;},
    chrome:{storage:{local:{async get(){return {settings:{autoSkipSurvey:true,subtitle:language}}}},onChanged:{addListener(){}}},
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
  return {step,snapshot,clicks,player,setSurvey(v){survey=v;},get chosen(){return chosen},get played(){return played},context};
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
  for(let i=0;i<8;i++)await f.step(600);
  assert.equal(f.chosen,null);
  assert.equal(f.snapshot().subtitle.state,"unavailable");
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
