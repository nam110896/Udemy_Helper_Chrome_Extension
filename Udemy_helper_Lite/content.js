(() => {
  "use strict";
  if (window.top !== window || globalThis.__udemyHelperLoaded) return;
  globalThis.__udemyHelperLoaded = true;
  const {defaults, route} = UH;
  let settings = {...defaults}, settingsReady=false;
  let subtitleTask=null;
  let currentKey = null, currentItemKey=null, routeSince = 0, lastSignature = "";

  let endedKey = null, nextKey = null, inFlightNext = false;
  let video = null, mediaEpoch = 0, priorMedia = null;
  const norm = UH.normalize;
  const visible = (el) => !!el && el.getClientRects().length > 0 &&
    getComputedStyle(el).visibility !== "hidden";
  const clickable = (el) => visible(el) && !el.disabled && el.getAttribute("aria-disabled") !== "true";
  const label = (el) => norm(el.getAttribute("aria-label") || el.getAttribute("title") || el.textContent);
  const send = async (type, data={}) => {
    try { return await chrome.runtime.sendMessage({target:"background", type, ...data}); }
    catch (err) { console.debug("[Udemy_helper] Message unavailable:", err.message); return null; }
  };

  function lessonTitle(r) {
    if (!r?.id) return "";
    // Prefer a curriculum row whose link identifies exactly this lecture.
    const links = document.querySelectorAll('a[href*="/learn/lecture/"],a[href*="/learn/lab/"],a[href*="/learn/labs/"]');
    for (const a of links) {
      if (route(a.href)?.key !== r.key) continue;
      const named = a.querySelector('[data-purpose="item-title"],[data-purpose="lecture-title"]');
      const text = (named?.textContent || a.textContent || "").trim().replace(/^\d+\.\s*/, "");
      if (text && text.length <= 180) return text;
    }
    // Some layouts have a selected item with an explicit lecture ID.
    for (const el of document.querySelectorAll('[data-lecture-id]')) {
      if (el.getAttribute("data-lecture-id") !== r.id) continue;
      const title = el.querySelector('[data-purpose="item-title"],[data-purpose="lecture-title"]');
      if (title?.textContent?.trim()) return title.textContent.trim();
    }
    // Selected curriculum items are a useful fallback on layouts without links.
    // Use only explicit current/selected markers after the media has stabilized.
    if(confirmedMedia()){
      const selected=document.querySelectorAll('[data-purpose^="curriculum-item"][aria-current]:not([aria-current="false"]),[data-purpose^="curriculum-item"][aria-selected="true"],[data-purpose^="curriculum-item"] [aria-current="true"]');
      for(const el of selected){
        const row=el.closest('[data-purpose^="curriculum-item"]')||el;
        const title=row.querySelector('[data-purpose="item-title"],[data-purpose="lecture-title"]');
        if(title?.textContent?.trim())return title.textContent.trim().replace(/^\d+\.\s*/,"");
      }
      const heading=document.querySelector('[data-purpose="lecture-header-title"],[data-purpose="video-title"]');
      if(heading?.textContent?.trim())return heading.textContent.trim();
    }
    return "";
  }
  function courseTitle(r){
    if(!r)return "";
    const headers=document.querySelectorAll('[data-purpose="course-header-title"],[data-purpose="course-title"],a[data-purpose="course-title-link"]');
    for(const el of headers){
      if(!visible(el))continue;
      const a=el.matches("a")?el:el.closest("a")||el.querySelector("a");
      if(a){
        try{
          const url=new URL(a.href);
          if(url.hostname!==location.hostname||!url.pathname.startsWith("/course/"+r.course+"/")&&url.pathname!=="/course/"+r.course)continue;
        }catch{continue;}
      }
      const t=el.textContent.trim();
      if(t&&t.length<=180)return t;
    }
    return "";
  }
  function playerVideo() {
    const candidates = [...document.querySelectorAll("video")].filter(v =>
      visible(v) && (v.currentSrc || v.src || v.srcObject || v.readyState > 0));
    return candidates.sort((a,b) => b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0] || null;
  }
  function updateRoute(key,itemKey=key) {
    if(key===currentKey&&itemKey===currentItemKey)return;
    restorePanels();
    // Do not attach the old player's lingering video to the new lecture URL.
    priorMedia = currentItemKey && video ? {video,src:video.currentSrc||video.src,epoch:mediaEpoch,time:video.currentTime} : priorMedia;
    currentKey=key;currentItemKey=itemKey;routeSince=performance.now();endedKey=null;nextKey=null;lastSignature="";
    subtitleTask=null;
  }
  function confirmedMedia() {
    if (!video || performance.now()-routeSince<450) return false;
    if (!priorMedia) return true;
    if (priorMedia.video!==video || priorMedia.src!==(video.currentSrc||video.src) ||
        priorMedia.epoch!==mediaEpoch || (priorMedia.time>3 && video.currentTime<priorMedia.time-2)) {
      priorMedia=null;return true;
    }
    // Some MSE players reuse the element and URL without loading events.
    if(performance.now()-routeSince>=2200 && !video.ended && video.currentTime<3) {
      priorMedia=null;return true;
    }
    return false;
  }
  function nextButton() {
    // Only explicit navigation controls; avoid purchase/checkout or generic Continue.
    const selectors = [
      'button[data-purpose="go-to-next"]', 'button[data-purpose="next-lecture"]',
      'button[data-purpose="next-item"]','button[data-purpose="next-curriculum-item"]',
      'button[aria-label="Next item" i]','button[aria-label="Go to next item" i]',
      'button[aria-label="Bài tiếp theo" i]','button[aria-label="Chuyển sang bài học tiếp theo" i]',
      '[data-purpose="next-lecture-button"]', '[data-purpose="next-lecture"] button',
      'button[aria-label="Next lecture" i]', 'button[aria-label="Go to next lecture" i]',
      'button[aria-label="Next video" i]', 'button[aria-label="Bài học tiếp theo" i]'
    ];
    for (const selector of selectors) {
      for (const el of document.querySelectorAll(selector)) {
        if (clickable(el) && !el.closest('[data-uh-optional-promo]')) return el;
      }
    }
    // A Continue/Next button is safe only in a positively identified completion panel.
    const panels = document.querySelectorAll('[data-purpose="lecture-completion"],[data-purpose="end-of-lecture"],[data-purpose="video-player-ended"],[data-purpose="video-completion"]');
    for (const panel of panels) for (const button of panel.querySelectorAll("button,a")) {
      if (clickable(button) && /^(next|continue|next lecture|next video|tiếp tục|tiếp theo)$/.test(label(button))) return button;
    }
    return null;
  }
  function workspaceExitDialog(){
    return [...document.querySelectorAll('[role="dialog"],[aria-modal="true"],[data-purpose*="workspace-exit" i]')].find(el=>{
      const t=norm(el.textContent);
      return visible(el)&&/workspace/.test(t)&&/(?:will be lost|lose your work|công việc sẽ bị mất|kết thúc workspace và thoát|end workspace and exit)/.test(t);
    })||null;
  }
  function workspaceExitWarning(){return !!workspaceExitDialog();}
  const captionRows='button,li,[data-purpose="caption-menu-item"],[data-purpose="subtitle-menu-item"],[data-purpose^="captions-menu-item-"],[role="button"],[role="menuitemradio"],[role="menuitemcheckbox"],[role="menuitem"],[role="option"],[role="radio"],[data-purpose="captions-menu-item"],[data-language],[data-language-code]';
  function subtitleControl(){
    for(const selector of [
      'button[data-purpose="captions-dropdown"]','button[data-purpose="captions-button"]',
      'button[data-purpose="captions-menu-button"]','button[data-purpose="subtitle-button"]',
      'button[data-purpose="captions-toggle"]','button[data-purpose="captions-dropdown-button"]',
      '[data-purpose="captions-dropdown"] button[aria-expanded]',
      'button[aria-label],[role="button"][aria-label],button[title]'
    ])for(const el of document.querySelectorAll(selector)){
      if(!clickable(el))continue;
      if(selector.startsWith('button[aria-label]')&&!/^(?:closed captions|captions|subtitles?|phụ đề|bật phụ đề|tắt phụ đề)(?:$|[ (:,])/i.test(label(el)))continue;
      if(!el.closest('[role="menu"],[role="listbox"]'))return el;
    }
    return null;
  }
  function captionChoice(el){
    const values=["data-language-code","data-language","data-locale","aria-label","title"].map(k=>el.getAttribute(k));
    values.push(el.innerText,el.textContent);
    const langs=new Set(values.map(UH.subtitleLanguage).filter(Boolean));
    if(!langs.size&&el.getAttribute("lang")&&!norm(el.textContent)){
      const code=UH.subtitleLanguage(el.getAttribute("lang"));if(code)langs.add(code);
    }
    const checked=["aria-checked","aria-selected","aria-pressed"].some(k=>el.getAttribute(k)==="true");
    return {el,lang:langs.size===1?[...langs][0]:null,conflict:langs.size>1,
      auto:values.some(UH.autoCaption),checked};
  }
  function subtitleOptions(menu){
    const rows=[...menu.querySelectorAll(captionRows)].filter(el=>clickable(el)&&!el.contains(menu));
    return rows.filter(el=>!rows.some(other=>other!==el&&el.contains(other)&&other.matches('button,[role="menuitemradio"],[role="option"]'))).map(captionChoice);
  }
  function subtitleMenu(button){
    const id=button?.getAttribute("aria-controls");
    const linked=id&&document.getElementById(id);
    const menus=document.querySelectorAll('[data-purpose="captions-menu"],[data-purpose="caption-menu"],[data-purpose="subtitles-menu"],[data-purpose*="captions-menu" i],[data-purpose*="subtitle-menu" i],[data-purpose="captions-dropdown"],[class*="captions-menu"],[role="menu"],[role="listbox"],[role="radiogroup"],[data-purpose*="caption"] ul');
    for(const el of [linked,...menus]){
      if(!el||el===button||!visible(el)||el.matches('button,[role="menuitemradio"],[role="option"],li'))continue;
      const explicit=el===linked||/caption|subtitle|phụ đề/i.test([el.getAttribute("data-purpose"),el.getAttribute("class"),el.getAttribute("aria-label")].join(" "));
      const options=subtitleOptions(el);
      const captionSettings=/cài đặt phụ đề|captions settings|subtitle settings/i.test(el.textContent);
      const opened=button?.getAttribute("aria-expanded")==="true"||subtitleTask?.opened;
      if(options.length&&(explicit||captionSettings||(opened&&options.some(o=>o.lang)&&!options.some(o=>UH.qualityHeight(o.el.textContent)))))return el;
    }
    return null;
  }
  function subtitleText(lang){return lang==="vi"?"Vietnamese":"English";}
  function closeOwnedSubtitle(t){
    if(!t.opened||!t.button?.isConnected)return;
    if(t.button.getAttribute("aria-expanded")==="true"||
       (t.button.getAttribute("aria-expanded")==null&&subtitleMenu(t.button)))t.button.click();
    t.opened=false;
  }
  // One bounded dismissal sequence per selection. Re-query after React renders
  // a replacement panel, and never toggle a second time after a close attempt.
  const hiddenPanels=new Map();
  let menuInteraction=0;
  function restorePanels(kind){
    for(const [panel,type] of hiddenPanels){
      if(kind&&kind!==type)continue;
      panel.removeAttribute("data-uh-dismissed-panel");
      hiddenPanels.delete(panel);
    }
  }
  for(const type of ["pointerdown","keydown","pointerover","focusin"])document.addEventListener?.(type,event=>{
    if(!event.isTrusted||(!hiddenPanels.size&&!subtitleTask?.closing))return;
    const target=event.target;
    const control=hiddenPanels.size&&target?.closest?.('button,[role="button"]');
    const kind=control&&control===subtitleControl()?"captions":null;
    if(type==="pointerdown"||type==="keydown")menuInteraction++;
    if(kind){if(type==="pointerover"&&hiddenPanels.size)menuInteraction++;restorePanels(kind);}
    else if(control&&hiddenPanels.size&&/caption|subtitle|phụ đề|settings|cài đặt|quality|chất lượng/.test(label(control)))restorePanels();
    else if(type==="keydown"&&event.key==="Tab")restorePanels();
  },true);
  function safePanel(panel,control){
    return panel?.isConnected&&visible(panel)&&panel.getAttribute("aria-hidden")!=="true"&&
      !panel.matches('html,body,main,video,button,[role="dialog"],[aria-modal="true"],[data-purpose="video-player"]')&&
      !panel.contains(video)&&(!control||!panel.contains(control))&&
      !panel.querySelector("video,iframe,form,[role=dialog]");
  }
  function hideStuckPanel(panel,control,kind){
    if(!safePanel(panel,control)){
      panel=[...panel.querySelectorAll('[role="menu"],[role="listbox"],ul')].find(child=>safePanel(child,control)&&subtitleOptions(child).some(o=>o.lang));
      if(!panel)return;
    }
    const verified=subtitleOptions(panel).some(o=>o.lang);
    if(!verified)return;
    // Include the heading/footer around a scrolling list, but never a common
    // player ancestor, toolbar, or unrelated dialog.
    let box=panel;
    for(let i=0;i<4&&box.parentElement;i++){
      const parent=box.parentElement;
      if(!safePanel(parent,control))break;
      const rect=parent.getBoundingClientRect();
      if(rect.width>480||rect.height>800||rect.width<80||rect.height<35)break;
      const text=norm(parent.textContent);
      if(!(/cài đặt phụ đề|caption[s]? settings|subtitle settings/).test(text))break;
      if(parent.querySelector('[data-purpose="play-button"],[role="slider"],[data-purpose="next-lecture"]'))break;
      box=parent;
    }
    if(box.setAttribute){
      box.setAttribute("data-uh-dismissed-panel",kind);
      hiddenPanels.set(box,kind);
    }
  }
  function dismissSelectedMenu(task,menu,button,kind="captions"){

    const interaction=menuInteraction;
    task.opened=false;
    task.closing=true;
    const current=()=>interaction===menuInteraction&&route(location.href)?.key===task.key&&
      (subtitleTask===task&&settings.subtitle===task.lang)&&
      !workspaceExitWarning();
    function panelNow(){
      if(!current())return null;
      const live=subtitleMenu(subtitleControl()||button);
      if(!live||live.getAttribute("aria-hidden")==="true")return null;
      if(!subtitleOptions(live).some(o=>o.lang))return null;
      return live;
    }
    function done(){
      task.closing=false;schedule();
      // Udemy sometimes remounts an overlay as the Lab player settles.
      // Recheck briefly without any further clicks, unless the user intervenes.
      for(const delay of [450,1300])setTimeout(()=>{
        const late=panelNow();
        if(late&&!hiddenPanels.has(late))hideStuckPanel(late,subtitleControl(),kind);
      },delay);
    }
    setTimeout(()=>{
      const panel=panelNow();
      if(!panel){done();return;}
      const control=(subtitleControl())||button;
      const linked=control?.getAttribute("aria-controls");
      const owns=linked?document.getElementById(linked)===panel:control===button;
      if(owns&&control?.isConnected&&clickable(control)&&control.getAttribute("aria-expanded")!=="false")control.click();
      setTimeout(()=>{
        const active=panelNow();
        if(!active){done();return;}
        const focus=document.activeElement;
        const target=focus&&active.contains(focus)?focus:active;
        target.dispatchEvent?.(new KeyboardEvent("keydown",{key:"Escape",code:"Escape",bubbles:true,cancelable:true}));
        if(panelNow()&&focus&&(active.contains(focus)||focus===control))focus.blur?.();
        if(panelNow()&&typeof MouseEvent==="function")active.dispatchEvent?.(new MouseEvent("mouseout",{bubbles:true,relatedTarget:document.body}));
        setTimeout(()=>{
          const stuck=panelNow();
          if(stuck)hideStuckPanel(stuck,control,kind);
          done();
        },180);
      },160);
    },150);
  }
  function nativeChoice(lang,allowOff){
    const tracks=Array.from(video?.textTracks||[]).filter(t=>["captions","subtitles"].includes(t.kind));
    if(!tracks.length)return null;
    const matching=tracks.filter(t=>t.language?UH.subtitleLanguage(t.language)===lang:UH.subtitleLanguage(t.label)===lang);
    const selected=matching.find(t=>t.mode==="showing")||matching.find(t=>!UH.autoCaption(t.label))||matching[0];
    if(!selected&&!allowOff)return null;
    try{
      for(const t of tracks)t.mode=t===selected?"showing":"disabled";
      return selected?lang:"off";
    }catch{return null;}
  }
  // A real player selection wins for this clip. Programmatic clicks do not
  // create overrides. A changed popup preference or new clip starts fresh.
  document.addEventListener?.("click",event=>{
    if(!event.isTrusted||!currentKey)return;
    if(!event.target?.closest?.('[role="menu"],[role="listbox"],[data-purpose*="caption"],[class*="captions-menu"]'))return;
    const row=event.target?.closest?.(captionRows);
    const menu=row&&subtitleMenu(subtitleControl());
    if(!menu||!menu.contains(row)||row===menu||row===subtitleControl())return;
    if(!captionChoice(row).lang&&!row.matches('li,[role="menuitemradio"],[role="option"],[role="radio"],[data-purpose="captions-menu-item"]'))return;
    subtitleTask={key:currentKey,lang:settings.subtitle,state:"manual",message:"Giữ lựa chọn trong player đến hết video này."};
    if(captionChoice(row).lang)dismissSelectedMenu(subtitleTask,menu,subtitleControl());
  },true);
  function subtitleTick(dialogs){
    if(!currentKey||!video||!confirmedMedia()||video.readyState<1||dialogs.length)return;
    const lang=settings.subtitle==="vi"?"vi":"en";
    if(!subtitleTask||subtitleTask.key!==currentKey||subtitleTask.lang!==lang){
      restorePanels("captions");
      if(subtitleTask?.key===currentKey)closeOwnedSubtitle(subtitleTask);
      subtitleTask={key:currentKey,lang,state:"searching",message:"Đang tìm "+subtitleText(lang)+"…",started:Date.now(),attempts:0,next:0,opened:false};
    }
    const t=subtitleTask,now=Date.now();
    if(t.state==="manual"||t.state==="applied"||now<t.next)return;
    if(t.state==="off"||t.state==="unavailable"){
      // A menu the learner opens later belongs to them. Only retry on new tracks.
      if(t.trackCount===(video.textTracks?.length||0)){
        if(t.state!=="unavailable"||now-t.started>30000)return;
        const lateMenu=subtitleMenu(subtitleControl());
        if(!lateMenu||!subtitleOptions(lateMenu).some(o=>o.lang===lang))return;
      }
      t.state="searching";t.attempts=0;t.started=now;t.signature=null;
    }
    const finish=(result)=>{
      if(result&&menu)dismissSelectedMenu(t,menu,button);
      else closeOwnedSubtitle(t);
      t.trackCount=video.textTracks?.length||0;
      t.state=result===lang?"applied":result==="off"?"off":"unavailable";
      t.message=result===lang?"Đã chọn "+subtitleText(lang):result==="off"?
        "Thiếu "+subtitleText(lang)+". Đã chọn Tắt phụ đề.":"Chưa xác minh được menu phụ đề. Kiểm tra trong player.";
    };
    const button=subtitleControl();
    const menu=subtitleMenu(button);
    if(menu){
      const rows=subtitleOptions(menu);
      const matches=rows.filter(o=>o.lang===lang);
      const best=matches.find(o=>o.checked)||matches.find(o=>!o.auto)||matches[0];
      const signature=rows.map(o=>o.el.textContent+"|"+o.lang).join("\n");
      if(signature!==t.signature){t.signature=signature;t.stable=now;}
      const waiting=menu.getAttribute("aria-busy")==="true"||now-t.stable<1200;
      if(!best&&waiting&&now-t.started<9000)return;
      if(!best&&(waiting||rows.some(o=>o.conflict))){finish(null);return;}
      if(!best&&nativeChoice(lang,false)){finish(lang);return;}
      // Off alone may be the menu shell while options are being fetched.
      const off=rows.find(o=>o.lang==="off");
      if(!best&&off&&rows.length===1&&now-t.started<4500)return;
      const choice=best||off;
      if(choice){
        if(!choice.checked){choice.el.scrollIntoView?.({block:"nearest"});choice.el.click();}
        if(choice.lang==="off")nativeChoice(lang,true);
        finish(choice.lang);
      }else finish(null);
      return;
    }
    // A missing/late control does not prove that a course lacks captions.
    
    if(t.opened&&now-t.openedAt<1800)return;
    if(t.opened){closeOwnedSubtitle(t);t.signature=null;t.next=now+500;return;}
    if(t.attempts>=5||now-t.started>9500){finish(nativeChoice(lang,true));return;}
    t.attempts++;
    if(!button){
      if(nativeChoice(lang,false))finish(lang);
      else t.next=now+800;
      return;
    }
    if(button.getAttribute("aria-expanded")==="true"){t.next=now+700;return;}
    t.button=button;t.opened=true;t.openedAt=now;t.next=now+180;
    button.click();
  }
  // During stable playback the watchdog only compares the URL and element
  // connectivity. Timed DOM searches stop when the player is configured.
  let href="",title="",course="",timer,started=false,autoError="",clip=1;
  function snapshot(){
    const r=route(location.href);
    const ready=!!(r?.key&&r.key===currentKey&&video?.isConnected&&confirmedMedia()&&video.readyState>=2&&!video.ended);
    return {key:r?.key||null,itemKey:r?.itemKey||null,url:location.href,title,courseTitle:course,
      clipId:r?.kind==="lab"?String(clip):null,ready,videoReady:ready,paused:!ready||video.paused,
      ended:!!(video?.ended&&confirmedMedia()),subtitle:subtitleTask?.message,autoError};
  }
  function publish(){
    const s=snapshot(),sig=JSON.stringify([s.itemKey,s.ready,s.paused,s.ended,s.clipId,s.title]);
    if(sig!==lastSignature){lastSignature=sig;void send("LESSON",{lesson:s});}
  }
  function schedule(ms=60){
    if(timer===undefined)timer=setTimeout(tick,ms);
  }
  async function advance(){
    const key=currentKey;
    if(!key||!settings.autoNext||nextKey===key||inFlightNext||workspaceExitWarning())return;
    const r=route(location.href);
    const button=r?.kind==="lab"?document.querySelector('button[data-purpose="lab-next-video"],button[data-purpose="next-tutorial-video"]'):nextButton();
    if(!clickable(button))return;
    inFlightNext=true;
    try{
      const result=await send("ENDED",{lesson:snapshot()});
      if(result?.ok&&settings.autoNext&&key===route(location.href)?.key&&video?.ended&&button.isConnected&&clickable(button)&&!workspaceExitWarning()){
        nextKey=key;button.click();
      }
    }finally{inFlightNext=false;}
  }
  let endingAt=0,oldSrc="",attempts=0;
  function tick(){
    timer=undefined;
    if(!settingsReady)return;
    const r=route(location.href);
    href=location.href;
    if((r?.itemKey||null)!==currentItemKey){
      updateRoute(r?.key||null,r?.itemKey||null);
      title=course=autoError="";started=false;attempts=0;clip=1;endingAt=0;oldSrc="";
    }
    if(!currentKey){video=null;publish();return;}
    if(!video?.isConnected||(!attempts&&!started)||priorMedia||!video.readyState||endingAt)video=playerVideo();
    if(!video||!confirmedMedia()||video.readyState<2){
      publish();if(++attempts<20)schedule(400);return;
    }
    if(endingAt&&!video.ended&&r.kind==="lab"&&oldSrc!==video.currentSrc){
      clip++;endingAt=0;nextKey=null;started=false;subtitleTask=null;title="";restorePanels();
    }
    if(!started){
      started=true;title=lessonTitle(r);course=courseTitle(r);
      if(settings.autoNext&&video.paused&&!video.ended&&!workspaceExitWarning()){
        const key=currentKey;
        video.play().catch(()=>{if(currentKey===key)autoError="Nhấn Play một lần để bắt đầu.";});
      }
    }
    publish();
    if(video.ended){
      if(!endingAt){endingAt=Date.now();oldSrc=video.currentSrc;}
      if(settings.autoNext&&nextKey!==currentKey&&Date.now()-endingAt<6500){
        void advance();schedule(500);
      }
      return;
    }
    if(!subtitleTask||subtitleTask.state==="searching"){
      if(!workspaceExitWarning())subtitleTick([]);
      if(subtitleTask?.state==="searching"&&Date.now()-subtitleTask.started<12000)schedule(420);
    }
  }
  for(const event of ["loadeddata","playing","pause","ended","emptied","canplay","play"]){
    document.addEventListener(event,e=>{
      if(e.target?.tagName!=="VIDEO")return;
      if(event==="loadeddata"||event==="emptied"){mediaEpoch++;attempts=0;}
      if(event==="playing")autoError="";
      if(e.target===video&&event==="pause")publish();
      if(e.target===video&&event==="ended"){clearTimeout(timer);tick();}else schedule();
    },true);
  }
  chrome.runtime.onMessage.addListener((m,_sender,respond)=>{
    if(m.target==="content"&&m.type==="GET_LESSON"){
      if(location.href!==href||!video?.isConnected){clearTimeout(timer);tick();}
      respond(snapshot());
    }
  });
  function configure(s){
    settings={...defaults,...s,subtitle:"en"};settingsReady=true;schedule();
  }
  chrome.storage.local.get("settings").then(x=>configure(x.settings)).catch(()=>configure());
  chrome.storage.onChanged.addListener((c,area)=>{if(area==="local"&&c.settings)configure(c.settings.newValue);});
  window.addEventListener("popstate",()=>schedule());
  setInterval(()=>{
    if(location.href!==href||(video&&!video.isConnected))schedule();
  },1200);
})();
