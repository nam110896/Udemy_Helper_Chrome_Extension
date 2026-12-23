/* DOM contract fixtures, not real site/browser. Test optional skip, recording
   readiness and route identity without inventing or answering quiz submissions. */
const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const src=f=>fs.readFileSync(path.join(__dirname,"..",f),"utf8");
const base="https://www.udemy.com/course/test/learn/";
async function fixture(options={}){
  let now=1000,interval,scheduled=[],url=options.url||base+"quiz/1";
  let info={video:false,skip:null,next:false,article:false,quizHeading:false,resource:false,...options};
  const clicks=[],messages=[],listeners={};
  let changeSettings,menuState=0;
  function el(text,extra={}){
    return {textContent:text,disabled:false,isConnected:true,attrs:{},
      getClientRects(){return [{}]},getAttribute(name){return this.attrs[name]??null;},
      querySelectorAll(){return []},querySelector(){return null},closest(){return null;},
      matches(){return false;},contains(other){return this===other;},click(){clicks.push(text);},...extra};
  }
  const video=el("",{currentSrc:"blob:lecture",src:"",readyState:4,clientWidth:640,clientHeight:360,duration:90,currentTime:10,paused:false,ended:false,textTracks:[],addEventListener(){},removeEventListener(){}});
  const start=el("Bắt đầu làm trắc nghiệm");
  const submit=el("Submit assignment");
  const genericNext=el("Next");
  const nav=el("Next lecture",{attrs:{"data-purpose":"next-lecture"}});
  const article=el("Đọc nội dung bài học");
  const heading=el("Quiz 1");
  const resource=el("Resources");
  const current=el("Current",{get href(){return url;}});
  const nextLink=el("Following lecture",{href:base+"lecture/99"});
  const gear=el("Settings",{getAttribute(n){return n==="aria-expanded"?String(menuState>0):null;},click(){clicks.push("Settings");if(!menuState||!info.stuck)menuState=menuState?0:1;}});
  const quality=el("Quality Auto",{click(){clicks.push("Quality Auto");menuState=2;}});
  const resolutions=(options.resolutions||[]).map(t=>el(t,{click(){clicks.push(t);if(!info.sticky)menuState=0;}}));
  const menu=el("",{setAttribute(k,v){this.attrs[k]=v;},removeAttribute(k){delete this.attrs[k];},attrs:{"data-purpose":"settings-menu"},querySelectorAll(){return menuState===1?[quality]:resolutions;}});
  const closeWorkspace=el("X",{attrs:{"aria-label":"Đóng"},click(){clicks.push("X");info.warning=false;}});
  const endWorkspace=el("Kết thúc workspace và thoát",{click(){clicks.push("Kết thúc workspace và thoát");info.warning=false;}});
  const dialog=el("Bạn có chắc chắn muốn thoát không? Nếu bạn thoát, workspace sẽ tắt và mọi công việc sẽ bị mất.",{
    querySelectorAll(){return info.modalButtons?[closeWorkspace,endWorkspace]:[];}
  });
  const rows=["lecture","quiz","assignment","article","lab"].map((kind,i)=>{
    const link=el(kind,{href:base+kind+"/"+(i+1)});
    const row=el(kind,{attrs:{"data-purpose":"curriculum-item-"+(i+1)},matches(q){return q==="li";},
      querySelectorAll(q){return q==='a[href*="/learn/"]'?[link]:[];},querySelector(){return null;},
      setAttribute(n,v){this.attrs[n]=v;},removeAttribute(n){delete this.attrs[n];},hasAttribute(n){return n in this.attrs;}});
    return row;
  });
  let skip=info.skip?el(info.skip):null;
  const doc={documentElement:{},getElementById(){return null;},querySelector(){return null;},
    querySelectorAll(q){
      if(q==="video")return info.video?[video]:[];
      if(q==='button[data-purpose="settings-button"]')return info.resolutions?[gear]:[];
      if(q.includes('quality-menu')&&q.includes('settings-menu'))return menuState?[menu]:[];
      if(q==='[data-purpose^="curriculum-item"]')return info.sidebar?rows:[];
      if(q.includes('workspace-exit'))return info.warning?[dialog]:[];
      if(q.includes('lecture-completion'))return info.completion?[el("complete")]:[];
      if(q==='button,[role="button"],a')return [start,submit,genericNext,...(skip?[skip]:[]),...(info.warning?[endWorkspace]:[])];
      if(q==='button[data-purpose="next-lecture"]')return info.next?[nav]:[];
      if(q.includes('[data-purpose="article-lecture"]'))return info.article?[article]:[];
      if(q==='h1,h2,h3,[role="heading"]')return info.quizHeading?[heading]:[];
      if(q==='[data-purpose*="curriculum" i] a[href*="/learn/"],a[data-purpose^="curriculum-item"][href*="/learn/"]')return info.curriculum?[current,nextLink]:[];
      if(q.includes("resource")&&info.resource)return [resource];
      return [];
    }};
  const win={addEventListener(){}};win.top=win;
  const location={get href(){return url;},hostname:"www.udemy.com"};
  const context=vm.createContext({console,URL,TextEncoder,window:win,document:doc,location,HTMLMediaElement:{HAVE_CURRENT_DATA:2},
    getComputedStyle(){return {visibility:"visible"}},MutationObserver:class{observe(){}},performance:{now:()=>now},Date:class extends Date{static now(){return now;}},
    setTimeout(fn){scheduled.push(fn);return scheduled.length;},setInterval(fn){interval=fn;return 1;},
    chrome:{storage:{local:{async get(){return {settings:{autoSkipNonVideo:options.enabled!==false,autoNext:options.autoNext||false,labExitMode:options.labExitMode||"close"}}}},onChanged:{addListener(fn){changeSettings=fn;}}},
      runtime:{async sendMessage(m){messages.push(m);return m.type==="FINALIZE_WORKSPACE_VIDEO"?{ok:true,finalized:!info.failSave}:{ok:true};},onMessage:{addListener(fn){listeners.message=fn;}}}}});
  vm.runInContext(src("shared.js"),context);vm.runInContext(src("content.js"),context);
  await Promise.resolve();await Promise.resolve();
  async function step(ms=800){now+=ms;interval();const pending=scheduled;scheduled=[];for(const fn of pending)fn();for(let i=0;i<5;i++)await Promise.resolve();}
  function snapshot(){let result;listeners.message({target:"content",type:"GET_LESSON"},{},r=>result=r);return result;}
  return {context,clicks,messages,video,rows,menu,step,snapshot,change(v){Object.assign(info,v);},navigate(newUrl,newInfo){url=newUrl;info={video:false,...newInfo};skip=info.skip?el(info.skip):null;},settings(v){changeSettings({settings:{newValue:{autoSkipNonVideo:v}}},"local");}};
}
test("route kinds and unique item keys, while recorder key remains null on non-video",async()=>{
  const {context}=await fixture();
  const U=context.UH,a=U.route(base+"quiz/42#overview"),b=U.route(base+"assignment/42"),c=U.route(base+"article/42");
  assert.equal(a.kind,"quiz");assert.equal(b.kind,"assignment");assert.equal(c.kind,"document");
  assert.equal(a.key,null);assert.equal(b.key,null);assert.notEqual(a.itemKey,b.itemKey);
  assert.equal(U.route(base+"lecture/42#resources").kind,"lecture");
  assert.equal(U.skipLabel("Bỏ qua trắc nghiệm"),"quiz");
  assert.equal(U.skipLabel("Bắt đầu làm trắc nghiệm"),null);
  assert.equal(U.skipLabel("Submit assignment"),null);
});
test("Vietnamese skip quiz button is preferred and only clicked once for an unchanged page",async()=>{
  const f=await fixture({skip:"Bỏ qua trắc nghiệm"});
  for(let i=0;i<9;i++)await f.step();
  assert.deepEqual(f.clicks,["Bỏ qua trắc nghiệm"]);
  assert.equal(f.snapshot().nonVideo,"quiz");assert.equal(f.snapshot().ready,false);
  assert.ok(f.messages.filter(m=>m.type==="LESSON").every(m=>m.lesson.ready===false));
});
test("consecutive quiz and assignment have independent skip guards",async()=>{
  const f=await fixture({skip:"Skip quiz"});
  for(let i=0;i<4;i++)await f.step();
  f.navigate(base+"assignment/1",{skip:"Bỏ qua bài tập"});
  for(let i=0;i<4;i++)await f.step();
  assert.deepEqual(f.clicks,["Skip quiz","Bỏ qua bài tập"]);
});
test("standalone article or document uses actual next lecture navigation; no recording",async()=>{
  for(const opts of [{url:base+"lecture/8",article:true,next:true},{url:base+"document/10",next:true}]){
    const f=await fixture(opts);
    for(let i=0;i<8;i++)await f.step();
    assert.deepEqual(f.clicks,["Next lecture"]);
    assert.equal(f.snapshot().nonVideo,"document");assert.equal(f.snapshot().ready,false);
  }
});
test("curriculum-link fallback advances only to next item, not quiz question next",async()=>{
  const f=await fixture({url:base+"assignment/7",curriculum:true});
  for(let i=0;i<6;i++)await f.step();
  assert.deepEqual(f.clicks,["Following lecture"]);
});
test("unknown or disabled skip does not answer, submit, start or advance a quiz",async()=>{
  for(const opts of [{enabled:false,skip:"Bỏ qua trắc nghiệm"},{url:base+"quiz/2"}]){
    const f=await fixture(opts);for(let i=0;i<6;i++)await f.step();
    assert.deepEqual(f.clicks,[]);
  }
});
test("preserve video lecture and its resources even with unrelated skip label or article marker",async()=>{
  const f=await fixture({url:base+"lecture/12#resources",video:true,article:true,next:true,skip:"Skip quiz"});
  for(let i=0;i<7;i++)await f.step();
  assert.equal(f.snapshot().nonVideo,null);assert.equal(f.snapshot().ready,true);
  assert.deepEqual(f.clicks,[]);
});
test("a slow-loading unknown lecture never auto-skips just because no video exists yet",async()=>{
  const f=await fixture({url:base+"lecture/13",next:true});
  for(let i=0;i<8;i++)await f.step();
  assert.deepEqual(f.clicks,[]);assert.equal(f.snapshot().nonVideo,null);
  f.navigate(base+"lecture/13",{video:true,next:true});
  for(let i=0;i<7;i++)await f.step();
  assert.equal(f.snapshot().ready,true);assert.deepEqual(f.clicks,[]);
});

test("quality menu selects actual highest option, ignores Auto, and works with 720p-only courses",async()=>{
  for(const values of [["Auto (1080p)","360p","720p HD","1080p Full HD"],["Auto","360p","720p HD"]]){
    const f=await fixture({url:base+"lecture/12",video:true,resolutions:values});
    for(let i=0;i<8;i++)await f.step();
    const highest=values.at(-1);
    assert.deepEqual(f.clicks,["Settings","Quality Auto",highest]);
    assert.equal(f.snapshot().quality.height,parseInt(highest));
    assert.equal(f.snapshot().ready,true);
  }
});
test("video-only sidebar hides classified quiz, assignment, article but preserves lecture and Lab",async()=>{
  const f=await fixture({url:base+"lecture/1",sidebar:true,video:true});
  await f.step();
  assert.deepEqual(f.rows.map(r=>r.getAttribute("data-uh-nonvideo")),[null,"quiz","assignment","document",null]);
});
test("Lab tutorial is recorded as video, generic completion DOM cannot end it early",async()=>{
  const f=await fixture({url:base+"lab/42",video:true,completion:true,next:true,autoNext:true});
  for(let i=0;i<8;i++)await f.step();
  assert.equal(f.snapshot().nonVideo,null);assert.equal(f.snapshot().ready,true);
  assert.equal(f.messages.some(m=>m.type==="ENDED"),false);
  f.video.ended=true;
  await f.step();await f.step();
  assert.equal(f.messages.filter(m=>m.type==="ENDED").length,1);
  assert.deepEqual(f.clicks,[]);
  f.video.ended=false;f.video.currentSrc="blob:tutorial2";f.video.currentTime=0;
  for(let i=0;i<8;i++)await f.step();
  assert.equal(f.snapshot().clipId,"2");assert.equal(f.snapshot().ready,true);
});
test("Lab warning about loss of workspace never auto-confirms or exits",async()=>{
  const f=await fixture({url:base+"lab/42",video:true,warning:true,next:true,autoNext:true});
  for(let i=0;i<8;i++)await f.step();
  assert.equal(f.snapshot().nonVideo,null);
  assert.equal(f.snapshot().skip.state,"workspace-warning");
  assert.deepEqual(f.clicks,[]);
});

test("ended Lab modal: finalize then close X and click next, once",async()=>{
  const f=await fixture({url:base+"lab/42",video:true,next:true,autoNext:true,modalButtons:true});
  for(let i=0;i<8;i++)await f.step();
  f.video.ended=true;f.change({warning:true});
  for(let i=0;i<8;i++)await f.step();
  assert.deepEqual(f.clicks,["X","Next lecture"]);
  const m=f.messages.filter(m=>m.type==="FINALIZE_WORKSPACE_VIDEO");
  assert.equal(m.length,1);assert.equal(m[0].partial,false);
  assert.equal(m[0].lesson.paused,true);
});
test("explicit end mode clicks only the exact destructive button after finalized video",async()=>{
  const f=await fixture({url:base+"lab/42",video:true,next:true,autoNext:true,modalButtons:true,labExitMode:"end"});
  for(let i=0;i<8;i++)await f.step();
  f.video.ended=true;f.change({warning:true});
  for(let i=0;i<8;i++)await f.step();
  assert.deepEqual(f.clicks,["Kết thúc workspace và thoát","Next lecture"]);
});
test("lost player with recognized workspace dialog waits, finalizes partial and navigates",async()=>{
  const f=await fixture({url:base+"lecture/42",video:true,next:true,autoNext:true,modalButtons:true,labExitMode:"end"});
  for(let i=0;i<8;i++)await f.step();
  f.change({video:false,warning:true});
  await f.step();await f.step();
  assert.deepEqual(f.clicks,[]);
  assert.equal(f.snapshot().paused,true);
  for(let i=0;i<8;i++)await f.step();
  assert.deepEqual(f.clicks,["X","Next lecture"]);
  assert.equal(f.messages.find(m=>m.type==="FINALIZE_WORKSPACE_VIDEO").partial,true);
});
test("an unfinished visible paused video only closes warning, never finalizes or moves next",async()=>{
  const f=await fixture({url:base+"lab/42",video:true,next:true,autoNext:true,modalButtons:true,labExitMode:"end"});
  for(let i=0;i<8;i++)await f.step();
  f.video.paused=true;f.change({warning:true});
  for(let i=0;i<8;i++)await f.step();
  assert.deepEqual(f.clicks,["X"]);
  assert.equal(f.messages.some(m=>m.type==="FINALIZE_WORKSPACE_VIDEO"),false);
});
test("unknown blank player, manual mode, or failing save does not navigate",async()=>{
  const unknown=await fixture({url:base+"lab/42",warning:true,video:false,next:true,autoNext:true,modalButtons:true});
  for(let i=0;i<10;i++)await unknown.step();
  assert.deepEqual(unknown.clicks,[]);
  for(const opts of [{labExitMode:"manual"},{failSave:true}]){
    const f=await fixture({url:base+"lab/42",video:true,next:true,autoNext:true,modalButtons:true,...opts});
    for(let i=0;i<8;i++)await f.step();
    f.video.ended=true;f.change({warning:true});
    for(let i=0;i<8;i++)await f.step();
    assert.deepEqual(f.clicks,[]);
  }
});

test("Lab quality panel closes after 1080p without starting a second selection",async()=>{
  const f=await fixture({url:base+"lab/42",video:true,resolutions:["Auto","1080p","720p"],sticky:true});
  for(let i=0;i<14;i++)await f.step();
  assert.deepEqual(f.clicks,["Settings","Quality Auto","1080p","Settings"]);
  assert.equal(f.snapshot().quality.height,1080);
});
test("persistent Lab quality popup gets scoped CSS fallback which clears on navigation",async()=>{
  const f=await fixture({url:base+"lab/42",video:true,resolutions:["Auto","1080p","720p"],sticky:true,stuck:true});
  for(let i=0;i<14;i++)await f.step();
  assert.equal(f.menu.attrs["data-uh-dismissed-panel"],"quality");
  f.navigate(base+"lecture/15",{video:true});await f.step();
  assert.equal(f.menu.attrs["data-uh-dismissed-panel"],undefined);
});
