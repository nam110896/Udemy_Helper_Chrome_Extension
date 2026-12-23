const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
async function fixture(){
  const timers=new Map(),events={},messages=[];
  let clock=0,interval,queries=0,plays=0,clicks=0;
  const el={isConnected:true,getAttribute(){return null},getClientRects(){return [{}]},closest(){return null},matches(){return false},querySelectorAll(){return []},querySelector(){return null}};
  const video={...el,tagName:"VIDEO",readyState:4,currentTime:0,currentSrc:"blob:1",paused:true,ended:false,textTracks:[{kind:"captions",language:"en",mode:"disabled"}],async play(){plays++;this.paused=false}};
  const document={addEventListener(k,fn){events[k]=fn},querySelector(){return null},querySelectorAll(q){
    queries++;if(q==="video")return [video];
    if(q==='button[data-purpose="next-lecture"]')return [{...el,click(){clicks++}}];
    return [];
  }};
  const window={addEventListener(){}};window.top=window;
  const location={href:"https://www.udemy.com/course/guitar/learn/lecture/1"};
  const ctx=vm.createContext({document,window,location,console,URL,TextEncoder,performance:{now:()=>clock},Date:{now:()=>clock},getComputedStyle:()=>({visibility:"visible"}),
    setInterval(fn){interval=fn;},setTimeout(fn){timers.set(fn,fn);return fn},clearTimeout(fn){timers.delete(fn)},
    chrome:{storage:{local:{get:async()=>({})},onChanged:{addListener(){}}},runtime:{onMessage:{addListener(){}},async sendMessage(m){messages.push(m);return {ok:true}}}}});
  for(const f of ["shared.js","content.js"])vm.runInContext(fs.readFileSync(path.join(__dirname,"..",f),"utf8"),ctx);
  async function run(n){for(let i=0;i<n;i++){clock+=1200;interval();const pending=[...timers.values()];timers.clear();for(const fn of pending)fn();await Promise.resolve();await Promise.resolve();}}
  await run(12);
  return {run,video,events,location,messages,stats:()=>({queries,plays,clicks,messages:messages.length})};
}
test("steady playback: 50 watchdog checks perform no DOM scans or messages",async()=>{
  const f=await fixture();const before=f.stats();assert.equal(before.plays,1);assert.equal(f.video.textTracks[0].mode,"showing");
  await f.run(50);assert.deepEqual(f.stats(),before);
});
test("manual pause stays paused, next click happens once and new lecture starts",async()=>{
  const f=await fixture();f.video.paused=true;f.events.pause({target:f.video});await f.run(5);
  assert.equal(f.stats().plays,1);assert.equal(f.messages.at(-1).lesson.paused,true);
  f.video.ended=true;f.events.ended({target:f.video});await f.run(8);assert.equal(f.stats().clicks,1);
  f.location.href=f.location.href.replace("/1","/2");f.video.ended=false;f.video.currentSrc="blob:2";
  await f.run(10);assert.equal(f.stats().plays,2);
});
