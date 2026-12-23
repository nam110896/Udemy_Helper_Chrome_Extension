// Local transcript data only. Times refer to the original lesson timeline.
(() => {
  const clean=s=>String(s??"").replace(/[\x00-\x1f\s]+/g," ").trim().slice(0,4000);
  const numeric=v=>Number.isFinite(v)&&v>=0&&v<360000;
  const stamp=t=>{
    const ms=Math.round(t*1000),pad=(v,n=2)=>String(v).padStart(n,"0");
    return pad(Math.floor(ms/3600000))+":"+pad(Math.floor(ms/60000)%60)+":"+pad(Math.floor(ms/1000)%60)+","+pad(ms%1000,3);
  };
  function read(video,lang,doc){
    const tracks=Array.from(video.textTracks||[]).filter(t=>["captions","subtitles"].includes(t.kind)&&
      (UH.subtitleLanguage(t.language)||(!t.language&&UH.subtitleLanguage(t.label)))===lang);
    tracks.sort((a,b)=>Number(b.mode==="showing")-Number(a.mode==="showing"));
    for(const t of tracks){
      try{
        if(!t.cues?.length)continue;
        const rows=Array.from(t.cues).slice(0,15000).map(c=>({start:c.startTime,end:c.endTime,text:clean(c.getCueAsHTML?.().textContent??c.text)}));
        if(rows.some(r=>r.text))return {source:lang,rows};
      }catch{/* a player may withhold cue data */}
    }
    const rows=[];
    for(const el of doc.querySelectorAll('[data-purpose="transcript-cue"],.transcript-cue,[data-purpose="transcript-entry"]')){
      if(!el.getClientRects().length)continue;
      const raw=clean(el.innerText||el.textContent);
      const tag=el.querySelector('time,[data-purpose*="cue-time"]');
      const clock=clean(tag?.textContent||raw).match(/^(\d{1,3}:\d{2}(?::\d{2})?)(?!\d)/);
      const attr=el.getAttribute("data-start")??el.getAttribute("data-time")??el.getAttribute("data-purpose-start");
      const start=attr?.trim()?Number(attr):clock?clock[1].split(":").reduce((a,v)=>a*60+Number(v),0):null;
      const text=clean(raw.replace(/^\d{1,3}:\d{2}(?::\d{2})?\s*/,""));
      if(text&&text!=="...")rows.push({start:numeric(start)?start:null,text});
      if(rows.length>=15000)break;
    }
    return {source:"panel",rows};
  }
  function merge(cache,data){
    if(!data?.rows?.length||!["en","vi","panel"].includes(data.source))return;
    if(cache.source&&data.source!==cache.source){
      if(cache.source!=="panel")return;
      cache.rows.clear();cache.size=0;
    }
    cache.source=data.source;
    for(const r of data.rows){
      if(cache.rows.size>=15000||cache.size>1500000)break;
      const text=clean(r.text);if(!text)continue;
      const start=numeric(r.start)?r.start:null;
      const key=String(start)+"|"+text;
      if(!cache.rows.has(key)){cache.rows.set(key,{start,end:r.end,text});cache.size+=text.length;}
    }
  }
  function render(cache){
    const rows=[...cache.rows.values()].sort((a,b)=>(a.start??Infinity)-(b.start??Infinity));
    if(!rows.length)return {};
    const out={txt:rows.map(r=>r.text).join("\r\n")};
    if(rows.every(r=>numeric(r.start))){
      out.srt=rows.map((r,i)=>{
        const next=rows[i+1]?.start;
        const end=numeric(r.end)&&r.end>r.start?r.end:next>r.start?next:r.start+3;
        return [i+1,stamp(r.start)+" --> "+stamp(end),r.text].join("\r\n");
      }).join("\r\n\r\n")+"\r\n";
    }
    return out;
  }
  const create=()=>({rows:new Map(),size:0,source:null});
  // Manual export only: walk a virtualized panel, never scroll the whole page.
  async function readPanel(video,lang,doc,current){
    const initial=read(video,lang,doc);
    if(initial.source!=="panel"||!initial.rows.length)return initial;
    let box=doc.querySelector('[data-purpose="transcript-cue"],.transcript-cue,[data-purpose="transcript-entry"]')?.parentElement;
    while(box&&box!==doc.body&&box!==doc.documentElement){
      if(box.clientHeight>0&&box.scrollHeight>box.clientHeight+2&&/auto|scroll/.test(getComputedStyle(box).overflowY))break;
      box=box.parentElement;
    }
    if(!box||box===doc.body||box===doc.documentElement)return initial;
    const original=box.scrollTop,cache=create();
    try{
      for(let n=0,pos=0;n<150&&current()&&box.isConnected;n++){
        box.scrollTop=pos;
        await new Promise(resolve=>setTimeout(resolve,100));
        if(!current())return null;
        const part=read(video,lang,doc);
        if(part.source!=="panel")return part;
        merge(cache,part);
        if(box.scrollTop+box.clientHeight>=box.scrollHeight-2)break;
        pos+=Math.max(1,Math.floor(box.clientHeight*0.8));
      }
    }finally{if(box.isConnected)box.scrollTop=original;}
    return {source:"panel",rows:[...cache.rows.values()]};
  }
  globalThis.Transcript={read,readPanel,merge,render,create};
})();
