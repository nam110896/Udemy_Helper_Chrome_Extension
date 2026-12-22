(() => {
  "use strict";
  if (window.top !== window || globalThis.__udemyHelperLoaded) return;
  globalThis.__udemyHelperLoaded = true;
  const {defaults, route} = UH;
  let settings = {...defaults}, settingsReady=false;
  let subtitleTask=null, lastPlaying=null, resumePending=null;
  let currentKey = null, routeSince = 0, lastSignature = "";
  let endedKey = null, nextKey = null, inFlightNext = false;
  let video = null, tickTimer, surveyLast = 0, mediaEpoch = 0, priorMedia = null;
  const popupAttempts = new WeakMap();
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
    const links = document.querySelectorAll('a[href*="/learn/lecture/"]');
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
  function updateRoute(key) {
    if(key===currentKey)return;
    // Do not attach the old player's lingering video to the new lecture URL.
    priorMedia = currentKey && video ? {video,src:video.currentSrc||video.src,epoch:mediaEpoch,time:video.currentTime} : null;
    currentKey=key;routeSince=performance.now();endedKey=null;nextKey=null;lastSignature="";
    subtitleTask=null;lastPlaying=null;resumePending=null;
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
  function snapshot() {
    const r = route(location.href);
    const ready=!!(r?.key && confirmedMedia() && !video.ended && video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA);
    return {key:r?.key||null,title:lessonTitle(r),courseTitle:courseTitle(r),ready,url:location.href,
      subtitle:subtitleTask?{language:subtitleTask.lang,state:subtitleTask.state,message:subtitleTask.message}:null};
  }
  function publish(force=false) {
    const s = snapshot();
    const sig = JSON.stringify([s.key,s.title,s.courseTitle,s.ready]);
    if (force || sig !== lastSignature) {
      lastSignature = sig;
      void send("LESSON", {lesson:s}).then(response => {
        if (response?.ok === false) console.debug("[Udemy_helper]", response.error);
      });
    }
  }
  function nextButton() {
    // Only explicit navigation controls; avoid purchase/checkout or generic Continue.
    const selectors = [
      'button[data-purpose="go-to-next"]', 'button[data-purpose="next-lecture"]',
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
  // Recognize both classic modal dialogs and positively identified rating panels.
  const surveyControls=el=>[...el.querySelectorAll('button,[role="button"],a')].filter(clickable)
    .map(button=>({button,rank:Math.max(UH.surveyRank(label(button)),UH.surveyRank(button.textContent))}))
    .filter(x=>x.rank>0).sort((a,b)=>b.rank-a.rank);
  function surveyDialogs(){
    const dialogs=new Set();
    const known='[role="dialog"],[aria-modal="true"],[data-purpose*="course-rating" i],[data-purpose*="lecture-rating" i],[data-purpose*="lecture-feedback" i]';
    for(const el of document.querySelectorAll(known)){
      if(visible(el)&&UH.isSurveyText(el.textContent))dialogs.add(el);
    }
    // New rating overlays may lack dialog semantics. Start from a matching
    // question heading and search a small ancestor subtree for dismiss controls.
    for(const h of document.querySelectorAll('h1,h2,h3,h4,[role="heading"]')){
      if(!visible(h)||!UH.isSurveyText(h.textContent))continue;
      let el=h.parentElement;
      for(let i=0;el&&i<5;i++,el=el.parentElement){
        if(el.matches('body,html,main,[role="main"]')||el.querySelector("video,iframe"))break;
        if(surveyControls(el).length){dialogs.add(el);break;}
      }
    }
    // Keep innermost matching panel to avoid double-clicking a parent modal.
    return [...dialogs].filter(el=>![...dialogs].some(other=>other!==el&&el.contains(other)));
  }
  function dismissSurveys(dialogs){
    if(!settings.autoSkipSurvey||!dialogs.length)return;
    const now=Date.now();
    for(const el of dialogs){
      if(now-(popupAttempts.get(el)||0)<1800||now-surveyLast<700)continue;
      const choice=surveyControls(el)[0];
      if(!choice)continue;
      // Resume only if the same video was just playing before the interruption.
      if(lastPlaying?.key===currentKey&&lastPlaying.video===video&&now-lastPlaying.at<2500&&!video?.ended){
        resumePending={video,key:currentKey,until:now+3500};
      }
      popupAttempts.set(el,now);surveyLast=now;
      choice.button.click();
      break;
    }
  }
  function resumeIfNeeded(dialogs){
    if(!resumePending)return;
    const p=resumePending;
    if(Date.now()>p.until||p.key!==currentKey||p.video!==video||video?.ended||!settings.autoSkipSurvey){resumePending=null;return;}
    if(dialogs.length||Date.now()-surveyLast<250)return;
    resumePending=null;
    if(video.paused)video.play().catch(()=>{});
  }
  function subtitleControl(){
    const selectors=[
      'button[data-purpose="captions-dropdown"]','button[data-purpose="captions-button"]',
      'button[data-purpose="captions-menu-button"]','button[data-purpose="subtitle-button"]',
      '[data-purpose="captions-dropdown"] button',
      'button[aria-label="Captions" i]','button[aria-label="Subtitles" i]',
      'button[aria-label="Closed captions" i]','button[aria-label="Phụ đề" i]',
      'button[aria-label^="Captions settings" i]'
    ];
    for(const selector of selectors)for(const el of document.querySelectorAll(selector)){
      if(clickable(el))return el;
    }
    return null;
  }
  const subtitleOptions=menu=>[...menu.querySelectorAll('button,[role="menuitemradio"],[role="menuitemcheckbox"],[role="menuitem"],[role="option"],[role="radio"],[data-purpose="captions-menu-item"]')]
    .filter(clickable).map(el=>({el,lang:UH.subtitleLanguage(el.textContent)||UH.subtitleLanguage(el.getAttribute("aria-label"))}));
  function subtitleMenu(button){
    const id=button?.getAttribute("aria-controls");
    const linked=id&&document.getElementById(id);
    if(linked&&visible(linked)&&linked!==button)return linked;
    const candidates=document.querySelectorAll('[data-purpose*="captions-menu" i],[data-purpose*="subtitle-menu" i],[role="menu"],[role="listbox"]');
    for(const el of candidates){
      if(el===button||!visible(el)||el.matches("button"))continue;
      // Identify explicit subtitle menus, or menu roles with real language options.
      const options=subtitleOptions(el);
      const explicit=/caption|subtitle/i.test(el.getAttribute("data-purpose")||"");
      const opened=button?.getAttribute("aria-expanded")==="true"||(subtitleTask?.opened&&subtitleTask.button===button);
      if((explicit||opened)&&options.some(o=>o.lang)||(explicit&&options.length))return el;
    }
    return null;
  }
  function nativeSubtitle(lang){
    const tracks=Array.from(video?.textTracks||[]).filter(t=>t.kind==="subtitles"||t.kind==="captions");
    const selected=tracks.find(t=>(UH.subtitleLanguage(t.language)||UH.subtitleLanguage(t.label))===lang);
    if(!selected)return false;
    try{
      for(const track of tracks)track.mode=track===selected?"showing":"disabled";
      return true;
    }catch{return false;}
  }
  function subtitleText(lang){return lang==="vi"?"Vietnamese":"English";}
  function closeOwnedSubtitle(task){
    if(!task.opened||!task.button?.isConnected)return;
    if(task.button.getAttribute("aria-expanded")==="true"||subtitleMenu(task.button))task.button.click();
    task.opened=false;
  }
  function subtitleTick(dialogs){
    if(!currentKey||!video||!confirmedMedia()||video.readyState<1||dialogs.length)return;
    const lang=settings.subtitle==="vi"?"vi":"en";
    if(!subtitleTask||subtitleTask.key!==currentKey||subtitleTask.lang!==lang){
      if(subtitleTask?.key===currentKey)closeOwnedSubtitle(subtitleTask);
      subtitleTask={key:currentKey,lang,state:"searching",message:"Đang tìm "+subtitleText(lang)+"...",attempts:0,next:0,opened:false,button:null};
    }
    const t=subtitleTask, now=Date.now();
    if(t.state!=="searching"||now<t.next)return;
    const finish=(state,message)=>{t.state=state;t.message=message;};
    if(t.opened){
      const menu=subtitleMenu(t.button);
      if(menu){
        const match=subtitleOptions(menu).find(o=>o.lang===lang);
        if(match){
          if(match.el.getAttribute("aria-checked")!=="true"&&match.el.getAttribute("aria-selected")!=="true")match.el.click();
          else closeOwnedSubtitle(t);
          t.opened=false;
          finish("applied","Đã chọn "+subtitleText(lang));return;
        }
        if(now-t.openedAt>=1200){
          closeOwnedSubtitle(t);
          if(nativeSubtitle(lang))finish("applied","Đã chọn "+subtitleText(lang));
          else finish("unavailable","Không có phụ đề "+subtitleText(lang)+"; giữ nguyên phụ đề hiện tại.");
        }
        return;
      }
      if(now-t.openedAt<1600)return;
      closeOwnedSubtitle(t);
      t.next=now+450;
    }
    if(t.attempts>=5){
      if(nativeSubtitle(lang))finish("applied","Đã chọn "+subtitleText(lang));
      else finish("unavailable","Không tìm thấy phụ đề "+subtitleText(lang)+"; không tự đổi ngôn ngữ.");
      return;
    }
    const button=subtitleControl();
    t.attempts++;
    if(!button){
      if(nativeSubtitle(lang))finish("applied","Đã chọn "+subtitleText(lang));
      else t.next=now+900;
      return;
    }
    const existing=subtitleMenu(button);
    if(existing){
      // Respect an already-open user menu; read and select the requested language
      // only when a positively identified subtitle option is present.
      const match=subtitleOptions(existing).find(o=>o.lang===lang);
      if(match){
        if(match.el.getAttribute("aria-checked")!=="true"&&match.el.getAttribute("aria-selected")!=="true")match.el.click();
        finish("applied","Đã chọn "+subtitleText(lang));
      }else finish("unavailable","Không có phụ đề "+subtitleText(lang)+"; giữ nguyên.");
      return;
    }
    if(button.getAttribute("aria-expanded")==="true"){t.next=now+900;return;}
    t.button=button;t.opened=true;t.openedAt=now;t.next=now+180;
    button.click();
  }
  function optionalPromos() {
    // Positive marketing selectors + text + strict exclusions. No paywall bypass.
    const selectors = '[data-purpose*="personal-plan" i],[data-purpose*="subscription-promo" i],[data-purpose*="subscription-banner" i],[data-purpose*="upsell" i]';
    if (!settings.hideSubscription) {
      document.querySelectorAll("[data-uh-optional-promo]").forEach(x=>x.removeAttribute("data-uh-optional-promo"));
      return;
    }
    for (const el of document.querySelectorAll(selectors)) {
      const text = norm(el.textContent);
      if (!/personal plan|subscription|upgrade|gói cá nhân|gói đăng ký/.test(text) ||
          /access denied|not enrolled|unlock (?:this|the) course|purchase (?:this|the) course|subscription required|payment required|đăng ký để truy cập|không có quyền truy cập/.test(text)) continue;
      if (el.querySelector("video,iframe,main,[role=main]") || el.matches("body,main,#app") ||
          el.closest('[data-purpose="video-player"]')) continue;
      const dialog = el.closest('[role="dialog"],[aria-modal="true"]');
      if (dialog) {
        // Closing only a dismissible promotional modal via its own button.
        if (dialog.querySelector("video,iframe") ||
            /access denied|not enrolled|unlock|purchase|payment required|subscription required|truy cập/i.test(dialog.textContent)) continue;
        if (Date.now()-(popupAttempts.get(dialog)||0)<1800) continue;
        const close = [...dialog.querySelectorAll("button")].find(b=>clickable(b) &&
          /^(close(?: dialog| modal)?|dismiss|not now|maybe later|no thanks|đóng|để sau)$/.test(label(b)));
        if (close) { popupAttempts.set(dialog,Date.now()); close.click(); }
      } else if (el.matches('[data-purpose*="banner" i],[data-purpose*="promo" i]') || el.getAttribute("role")==="banner") {
        el.setAttribute("data-uh-optional-promo","banner");
      }
    }
  }
  function completionDOM() {
    return [...document.querySelectorAll('[data-purpose="lecture-completion"],[data-purpose="end-of-lecture"],[data-purpose="video-player-ended"],[data-purpose="video-completion"]')].some(visible);
  }
  async function ended() {
    const s = snapshot();
    if (!s.key || s.key!==currentKey || endedKey === s.key || !confirmedMedia()) return;
    endedKey = s.key;
    await send("ENDED", {lesson:s});
    schedule();
  }
  async function maybeNext() {
    const key = currentKey;
    if (!settings.autoNext || !key || endedKey !== key || nextKey === key || inFlightNext ||
        surveyDialogs().length || Date.now()-surveyLast<500) return;
    const button = nextButton();
    if (!button) return;
    inFlightNext = true;
    try {
      // Flush the previous segment before navigation; the worker is idempotent.
      const result = await send("ENDED", {lesson:snapshot()});
      if (!result?.ok || currentKey !== key || route(location.href)?.key !== key || !settings.autoNext || !clickable(button)) return;
      nextKey = key;
      button.click();
    } finally { inFlightNext = false; }
  }
  const onEnded = () => { if (video?.ended) void ended(); };
  const onMediaLoad = () => {mediaEpoch++;schedule();};
  function bindVideo(next) {
    if (next === video) return;
    if (video) {
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("loadeddata", onMediaLoad);
      video.removeEventListener("emptied", onMediaLoad);
      video.removeEventListener("playing", schedule);
    }
    video = next;
    if (video) {
      video.addEventListener("ended",onEnded);
      video.addEventListener("loadeddata",onMediaLoad);
      video.addEventListener("emptied",onMediaLoad);
      video.addEventListener("playing",schedule);
    }
  }
  function tick() {
    tickTimer = undefined;
    const r = route(location.href);
    const key = r?.key || null;
    updateRoute(key);
    if (!r) {
      bindVideo(null); publish();
      document.querySelectorAll("[data-uh-optional-promo]").forEach(x=>x.removeAttribute("data-uh-optional-promo"));
      return;
    }
    bindVideo(playerVideo());
    if(video&&!video.paused&&!video.ended&&key)lastPlaying={video,key,at:Date.now()};
    publish();
    if(!settingsReady)return;
    const dialogs=surveyDialogs();
    dismissSurveys(dialogs);
    resumeIfNeeded(dialogs);
    optionalPromos();
    subtitleTick(dialogs);
    if (key && (video?.ended || completionDOM() ||
      (video && video.paused && Number.isFinite(video.duration) && video.duration>0 &&
      video.currentTime>=video.duration-0.15))) void ended();
    void maybeNext();
  }
  function schedule() { if (tickTimer === undefined) tickTimer = setTimeout(tick,120); }
  chrome.storage.local.get("settings").then(({settings:s}) => {settings={...defaults,...s};settingsReady=true;schedule();}).catch(()=>{settingsReady=true;schedule();});
  chrome.storage.onChanged.addListener((c,area)=> {
    if (area==="local" && c.settings) { settings={...defaults,...c.settings.newValue}; schedule(); }
  });
  chrome.runtime.onMessage.addListener((m,_sender,respond) => {
    if (m.target !== "content" || m.type !== "GET_LESSON") return;
    const key = route(location.href)?.key || null;
    updateRoute(key);
    bindVideo(playerVideo());
    respond(snapshot());
  });
  new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,attributes:true,
    attributeFilter:["aria-current","aria-selected","aria-hidden","data-purpose","src"]});
  window.addEventListener("popstate",schedule);
  setInterval(schedule,500); // catches history.pushState/replaceState without patching site JS
  schedule();
})();
