(() => {
  "use strict";
  if (window.top !== window || globalThis.__udemyHelperLoaded) return;
  globalThis.__udemyHelperLoaded = true;
  const {defaults, route} = UH;
  let settings = {...defaults}, settingsReady=false;
  let subtitleTask=null, qualityTask=null, lastPlaying=null, resumePending=null;
  let currentKey = null, currentItemKey=null, routeSince = 0, lastSignature = "";
  let skipTask=null, labClip=1, labEndedMedia=null, workspaceTask=null, seenWorkspaceMedia=false;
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
    // Do not attach the old player's lingering video to the new lecture URL.
    priorMedia = currentItemKey && video ? {video,src:video.currentSrc||video.src,epoch:mediaEpoch,time:video.currentTime} : priorMedia;
    currentKey=key;currentItemKey=itemKey;routeSince=performance.now();endedKey=null;nextKey=null;lastSignature="";
    subtitleTask=null;qualityTask=null;lastPlaying=null;resumePending=null;skipTask=null;labClip=1;labEndedMedia=null;workspaceTask=null;seenWorkspaceMedia=false;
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
    const nonVideo=nonVideoKind(r);
    const workspaceBlocked=!!workspaceExitDialog()||!!workspaceTask?.finalized;
    const videoReady=!!(r?.key && !nonVideo && !workspaceBlocked && confirmedMedia() && !video.ended && video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA);
    // Try highest quality before starting the recorder, but never wait forever
    // when the user's layout has no quality controls.
    const ready=videoReady&&!!qualityTask&&qualityTask.state!=="searching";
    return {key:r?.key||null,itemKey:r?.itemKey||null,clipId:r?.kind==="lab"?String(labClip):null,title:lessonTitle(r),courseTitle:courseTitle(r),ready,videoReady,nonVideo,url:location.href,
      paused:!!(r?.key&&(workspaceBlocked||video?.paused)),ended:!!(r?.key&&confirmedMedia()&&video?.ended),
      quality:qualityTask?{state:qualityTask.state,height:qualityTask.height||null,message:qualityTask.message}:null,
      skip:skipTask?{kind:skipTask.kind,state:skipTask.state,message:skipTask.message}:null,
      subtitle:subtitleTask?{language:subtitleTask.lang,state:subtitleTask.state,message:subtitleTask.message}:null};
  }
  function publish(force=false) {
    const s = snapshot();
    const sig = JSON.stringify([s.key,s.itemKey,s.title,s.courseTitle,s.ready,s.nonVideo,s.paused,s.ended,s.clipId]);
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
  // Non-video auto-skip is deliberately conservative: a slow-loading video,
  // attached resources, or a lecture title containing "quiz" is not evidence.
  const nonVideoNames={quiz:"Quiz / trắc nghiệm",assignment:"Assignment / bài tập",document:"Bài đọc / tài liệu",lab:"Lab"};
  function explicitSkip(kind){
    for(const el of document.querySelectorAll('button,[role="button"],a')){
      if(!clickable(el))continue;
      if(UH.skipLabel(label(el))===kind||UH.skipLabel(el.textContent)===kind)return el;
    }
    return null;
  }
  function nonVideoKind(r){
    if(!r?.itemKey)return null;
    if(["quiz","assignment","document"].includes(r.kind))return r.kind;
    // Labs can contain tutorials and workspaces. Unknown Labs must be preserved.
    if(r.kind==="lab")return null;
    if(r.kind!=="lecture")return null;
    // A video or player shell on a lecture wins over article text/resources.
    if(video)return null;
    // A legacy lecture route may render quiz/assignment panels instead of video.
    const panels=[
      ["quiz",'[data-purpose="quiz-container"],[data-purpose="quiz-intro"],[data-purpose="quiz-content"],[data-purpose="quiz-view"]'],
      ["assignment",'[data-purpose="assignment-container"],[data-purpose="assignment-intro"],[data-purpose="assignment-content"],[data-purpose="assignment-view"]'],
      ["document",'[data-purpose="article-lecture"],[data-purpose="article-lecture-content"],[data-purpose="article-lecture-container"],[data-purpose="article-lecture-view"],[data-purpose="lecture-article"],[data-purpose="text-lecture"],[data-purpose="document-lecture"],[data-purpose="article-view"],[data-purpose="lecture-content"][data-content-type="article"],[data-purpose="lecture-content"][data-asset-type="article"]']
    ];
    for(const [kind,selector] of panels)if([...document.querySelectorAll(selector)].some(visible))return kind;
    if([...document.querySelectorAll('[data-purpose="video-player"],[data-purpose="video-player-container"],[data-purpose="video-player-wrapper"]')].some(visible))return null;
    // Exact skip labels plus a matching question/assignment heading (not
    // arbitrary words in a lecture title or an unrelated sidebar link).
    for(const h of document.querySelectorAll('h1,h2,h3,[role="heading"]')){
      if(!visible(h))continue;
      const t=norm(h.textContent);
      if(/^(quiz|trắc nghiệm|bài trắc nghiệm)(?:\s+\d+)?$/.test(t)&&explicitSkip("quiz"))return "quiz";
      if(/^(assignment|bài tập)(?:\s+\d+)?$/.test(t)&&explicitSkip("assignment"))return "assignment";
    }
    // A selected curriculum row with an explicit content-type/icon marker
    // is evidence of a standalone article, never a resource under the video.
    const current=document.querySelectorAll('[data-purpose^="curriculum-item"][aria-current]:not([aria-current="false"]),[data-purpose^="curriculum-item"][aria-selected="true"],[data-purpose^="curriculum-item"] [aria-current="true"]');
    for(const el of current){
      const row=el.closest('[data-purpose^="curriculum-item"]')||el;
      const id=row.getAttribute("data-lecture-id");
      const a=row.querySelector('a[href*="/learn/"]');
      if(id!==r.id&&(!a||route(a.href)?.itemKey!==r.itemKey))continue;
      if(row.querySelector('[data-purpose="article-icon"],[data-purpose="text-lecture-icon"],[data-purpose="document-icon"]'))return "document";
    }
    return null;
  }
  function nextCurriculumLink(r){
    // Only actual, visible curriculum links in the same course and the next
    // DOM-ordered item. Never construct private URLs or click checkboxes.
    const links=[...document.querySelectorAll('[data-purpose*="curriculum" i] a[href*="/learn/"],a[data-purpose^="curriculum-item"][href*="/learn/"]')];
    const distinct=[];const seen=new Set();
    for(const el of links){
      const item=route(el.href);
      if(!item?.itemKey||item.courseKey!==r.courseKey||seen.has(item.itemKey))continue;
      seen.add(item.itemKey);distinct.push({el,item});
    }
    const i=distinct.findIndex(x=>x.item.itemKey===r.itemKey);
    return i>=0?distinct.slice(i+1).find(x=>clickable(x.el)&&!x.el.closest('[data-uh-nonvideo]'))?.el||null:null;
  }
  function hideCurriculum(){
    // Hide only individual, positively classified curriculum rows. Never hide
    // the entire curriculum, section container, or a video with attachments.
    if(!settings.hideNonVideo){
      for(const row of document.querySelectorAll("[data-uh-nonvideo]"))row.removeAttribute("data-uh-nonvideo");
      return;
    }
    const r=route(location.href);if(!r)return;
    const isRow=el=>el.matches("li")||/^curriculum-item(?:-\d+)?$/.test(el.getAttribute("data-purpose")||"");
    const rows=new Set([...document.querySelectorAll('[data-purpose^="curriculum-item"]')].filter(isRow));
    for(const a of document.querySelectorAll('[data-purpose*="curriculum" i] a[href*="/learn/"],a[data-purpose^="curriculum-item"][href*="/learn/"]')){
      const row=a.closest('[data-purpose^="curriculum-item"],li');
      if(row)rows.add(row);
    }
    for(const row of rows){
      if(!isRow(row)||row.matches("body,html,main")||row.querySelector("video,iframe"))continue;
      const links=[...row.querySelectorAll('a[href*="/learn/"]')];
      const items=links.map(a=>route(a.href)).filter(x=>x?.itemKey&&x.courseKey===r.courseKey);
      if(new Set(items.map(x=>x.itemKey)).size>1)continue;
      // Avoid hiding a row that is itself a section with nested item rows.
      if([...row.querySelectorAll('[data-purpose^="curriculum-item"],li')].some(isRow))continue;
      let kind=items.find(x=>x.kind!=="lecture")?.kind||null;
      if(!kind){
        for(const attr of ["data-content-type","data-asset-type","data-item-type","data-lecture-type"]){
          kind=UH.curriculumKind(row.getAttribute(attr));if(kind)break;
        }
      }
      if(!kind){
        const marker=row.querySelector('[data-purpose="item-type"],[data-purpose="asset-type"],[data-purpose="curriculum-item-type"]');
        kind=UH.curriculumKind(marker?.textContent);
      }
      if(!kind){
        const marker=row.querySelector('[data-purpose="quiz-icon"],[data-purpose="assignment-icon"],[data-purpose="article-icon"],[data-purpose="text-lecture-icon"],[data-purpose="document-icon"],[data-purpose="lab-icon"]');
        kind=UH.curriculumKind(marker?.getAttribute("data-purpose")?.replace(/-icon$/,""));
      }
      // Explicit video markers outweigh type text/icons on a lecture row.
      const videoMarker=row.querySelector('[data-purpose="video-icon"],[data-purpose="video-lecture-icon"]')||/^(video|video lecture)$/i.test(row.getAttribute("data-asset-type")||"");
      if(kind&&kind!=="lecture"&&kind!=="lab"&&!videoMarker)row.setAttribute("data-uh-nonvideo",kind);
      else if(row.hasAttribute("data-uh-nonvideo"))row.removeAttribute("data-uh-nonvideo");
    }
  }
  function workspaceExitDialog(){
    return [...document.querySelectorAll('[role="dialog"],[aria-modal="true"],[data-purpose*="workspace-exit" i]')].find(el=>{
      const t=norm(el.textContent);
      return visible(el)&&/workspace/.test(t)&&/(?:will be lost|lose your work|công việc sẽ bị mất|kết thúc workspace và thoát|end workspace and exit)/.test(t);
    })||null;
  }
  function workspaceExitWarning(){return !!workspaceExitDialog();}
  function workspaceButton(dialog,destructive){
    const buttons=[...dialog.querySelectorAll('button,[role="button"]')].filter(clickable);
    if(destructive)return buttons.find(b=>[label(b),norm(b.textContent)].some(t=>/^(?:kết thúc workspace và thoát|end workspace and exit|end workspace & exit)$/.test(t)))||null;
    // Prefer the actual X close control, then the explicit Cancel button.
    return buttons.find(b=>/^(?:close(?: dialog| modal)?|đóng|×|✕|x)$/.test(label(b))||
      /^(?:modal-close|close-modal|close-dialog|workspace-exit-close)$/.test(b.getAttribute("data-purpose")||""))||
      buttons.find(b=>/^(?:cancel|hủy|huỷ|hủy bỏ)$/.test(label(b)))||null;
  }
  function mediaEnded(){
    return !!(video&&confirmedMedia()&&(video.ended||
      (video.paused&&Number.isFinite(video.duration)&&video.duration>0&&video.currentTime>=video.duration-0.15)));
  }
  function workspaceStatus(state,message){
    skipTask={kind:"lab",state,message};
  }
  async function handleWorkspace(r,dialog){
    if(!r?.key||!settings.autoNext||settings.labExitMode==="manual"){
      workspaceStatus("workspace-warning","Workspace đang mở. Auto Next hoặc xử lý Lab tự động đang tắt.");
      return;
    }
    if(!workspaceTask)workspaceTask={key:r.key,clipId:r.kind==="lab"?String(labClip):null,opened:Date.now(),stage:"waiting",finalized:false,busy:false};
    const task=workspaceTask;
    if(task.busy||task.stage==="blocked")return;
    if(task.stage==="next-clicked"){
      workspaceStatus("workspace-warning","Udemy yêu cầu xác nhận lại khi chuyển bài. Hãy xử lý thủ công; không tự click lặp.");
      return;
    }
    if(task.stage==="dismissed-active"||task.stage==="closed"||task.stage==="confirmed"){
      // A dialog that refuses to close, or reappears after an action, must
      // not cause repeated clicks or accidental workspace destruction.
      workspaceStatus("workspace-warning","Workspace chưa đóng; cần xử lý thủ công nếu hộp thoại không biến mất.");
      return;
    }
    const finished=endedKey===r.key||mediaEnded();
    const playable=!!(video&&confirmedMedia()&&video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA&&!video.ended);
    const blank=!playable&&seenWorkspaceMedia;
    if(!finished&&!blank){
      task.blankSince=null;
      // Never skip a current unfinished or not-yet-loaded video. Close the
      // modal without terminating the workspace, then resume normal tracking.
      const close=workspaceButton(dialog,false);
      if(playable&&close){
        task.stage="dismissed-active";
        workspaceStatus("workspace-warning","Đã đóng cảnh báo; tiếp tục video hiện tại.");
        close.click();
      }else workspaceStatus("workspace-warning","Chưa xác định video đã hết; chờ player hoặc thao tác thủ công.");
      return;
    }
    // An absent player may be a transient UI change. Require an already
    // observed video and a continuous 3-second missing-player interval.
    if(!finished){
      task.blankSince??=Date.now();
      if(Date.now()-task.blankSince<3000){
        workspaceStatus("waiting","Không thấy video; tạm dừng ghi và kiểm tra lại…");return;
      }
    }else task.blankSince=null;
    // If the player disappeared before a verified end, always close X, even
    // when the user opted into destructive exit for completed videos.
    const destructive=finished&&settings.labExitMode==="end";
    const button=workspaceButton(dialog,destructive)||workspaceButton(dialog,false);
    if(!button){workspaceStatus("workspace-warning","Không tìm thấy nút đóng/kết thúc đã nhận diện.");return;}
    task.busy=true;
    workspaceStatus("saving","Đang chốt video trước khi chuyển bài…");
    try{
      const result=await send("FINALIZE_WORKSPACE_VIDEO",{lesson:snapshot(),partial:!finished});
      if(workspaceTask!==task||route(location.href)?.itemKey!==r.itemKey)return;
      if(!result?.ok||result.finalized!==true){
        task.stage="blocked";
        workspaceStatus("workspace-warning","Chưa chốt được file video; kiểm tra lỗi ghi trước khi thoát.");
        return;
      }
      task.finalized=true;
      endedKey=r.key;
      if(r.kind==="lab"){labEndedMedia=video?{video,src:video.currentSrc||video.src,epoch:mediaEpoch,time:video.currentTime}:seenWorkspaceMedia||null;}
      // Re-evaluate consent, route, and exact dialog after asynchronous save.
      if(!settings.autoNext||settings.labExitMode==="manual"||workspaceExitDialog()!==dialog||!clickable(button))return;
      if(destructive&&settings.labExitMode!=="end")return;
      const confirmed=destructive&&button===workspaceButton(dialog,true);
      task.stage=confirmed?"confirmed":"closed";task.actionAt=Date.now();
      workspaceStatus("waiting",confirmed?"Đã yêu cầu kết thúc workspace; chờ bài tiếp theo.":"Đã chốt video; đóng cửa sổ workspace.");
      button.click();
    }finally{task.busy=false;schedule();}
  }
  function continueAfterWorkspace(r){
    const task=workspaceTask;if(!task)return false;
    if(task.stage==="dismissed-active"||task.stage==="waiting"&&!task.finalized&&!task.busy){
      workspaceTask=null;skipTask=null;return false;
    }
    if(task.stage==="blocked"||task.busy||!task.finalized)return true;
    if(!settings.autoNext||settings.labExitMode==="manual"||task.stage==="next-clicked")return true;
    if(Date.now()-(task.actionAt||0)<500)return true;
    // Only normal curriculum controls; no generic task/quiz button and no
    // forced URL. If the site refuses the navigation, do not loop.
    const button=nextCurriculumLink(r)||nextButton();
    if(!button){workspaceStatus("workspace-warning","Đã chốt video; không thấy nút bài tiếp theo, hãy chuyển thủ công.");return true;}
    task.stage="next-clicked";nextKey=r.key;
    workspaceStatus("waiting","Đã chốt video; đang chuyển bài tiếp theo.");
    button.click();return true;
  }
  function safeNonVideoNext(r){
    // Do not use generic Next / Continue inside quiz questions or assignment
    // forms. Only the explicitly identified curriculum-navigation controls.
    const selectors=[
      'button[data-purpose="go-to-next"]','button[data-purpose="next-lecture"]','button[data-purpose="next-item"]',
      'button[data-purpose="next-curriculum-item"]','button[data-purpose="next-lecture-button"]',
      '[data-purpose="next-lecture-button"] button','[data-purpose="next-lecture"] button','button[aria-label="Next lecture" i]',
      'button[aria-label="Go to next lecture" i]','button[aria-label="Next item" i]',
      'button[aria-label="Bài học tiếp theo" i]','button[aria-label="Bài tiếp theo" i]',
      'button[aria-label="Chuyển sang bài học tiếp theo" i]'
    ];
    for(const selector of selectors)for(const el of document.querySelectorAll(selector)){
      if(clickable(el)&&!el.closest('[data-uh-optional-promo]'))return el;
    }
    return nextCurriculumLink(r);
  }
  async function maybeSkipNonVideo(r,kind,dialogs){
    if(!settings.autoSkipNonVideo||!r?.itemKey||!kind||dialogs.length||performance.now()-routeSince<700)return;
    const itemKey=r.itemKey;
    if(!skipTask||skipTask.itemKey!==itemKey||skipTask.kind!==kind)skipTask={itemKey,kind,state:"waiting",message:"Đang tìm cách bỏ qua "+nonVideoNames[kind]+"…",used:new Set(),until:0,busy:false};
    const task=skipTask;
    if(task.busy||Date.now()<task.until)return;
    if(workspaceExitWarning()){
      task.state="waiting";task.message="Lab đang mở workspace có thể mất dữ liệu. Hãy tự xác nhận thoát hoặc hủy.";
      return;
    }
    let button=null,action=null;
    // Explicit skip is preferred over ordinary navigation; never choose Start,
    // Answer, Submit, Mark Complete or a generic Next inside quiz questions.
    if(!task.used.has("skip")){button=explicitSkip(kind);if(button)action="skip";}
    if(!button&&!task.used.has("next")){button=safeNonVideoNext(r);if(button)action="next";}
    if(!button){
      task.state="waiting";task.message="Không thấy nút Bỏ qua / bài tiếp theo phù hợp; bạn có thể chuyển thủ công.";
      return;
    }
    task.busy=true;
    try{
      // Synchronize the old recording before navigating; recording remains ON
      // and resumes only when the next real video becomes ready.
      const result=await send("LESSON",{lesson:snapshot()});
      if(!result?.ok||skipTask!==task||!settings.autoSkipNonVideo||route(location.href)?.itemKey!==itemKey||nonVideoKind(route(location.href))!==kind||!clickable(button))return;
      task.used.add(action);task.until=Date.now()+2500;
      task.state="skipping";task.message="Đã yêu cầu bỏ qua "+nonVideoNames[kind]+".";
      button.click();
    }finally{task.busy=false;}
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
  function qualityControl(){
    const selectors=[
      'button[data-purpose="settings-button"]','button[data-purpose="settings-dropdown"]',
      'button[data-purpose="video-player-settings"]','[data-purpose="settings-dropdown"] button',
      'button[data-purpose="quality-button"]','button[data-purpose="video-quality"]','button[data-purpose="video-quality-button"]',
      'button[aria-label="Settings" i]','button[aria-label="Cài đặt" i]',
      'button[aria-label="Video quality" i]','button[aria-label="Chất lượng video" i]'
    ];
    for(const selector of selectors)for(const el of document.querySelectorAll(selector))if(clickable(el))return el;
    return null;
  }
  const qualityEntries=menu=>[...menu.querySelectorAll('button,[role="menuitemradio"],[role="menuitem"],[role="option"],[role="radio"],[data-purpose="quality-menu-item"]')].filter(clickable);
  function isQualitySubmenu(el){
    return [label(el),norm(el.textContent)].some(t=>/^(?:quality|video quality|chất lượng|chất lượng video)(?:\s*[:·]?\s*(?:auto|tự động|\d{3,4}p(?:\s*(?:hd|[ufe]hd|sd))?))?$/i.test(t));
  }
  function qualityMenu(task){
    for(const button of [task.sub,task.button]){
      const id=button?.getAttribute("aria-controls"),el=id&&document.getElementById(id);
      if(el&&visible(el)&&el!==button&&!el.matches("button"))return el;
    }
    const menus=document.querySelectorAll('[data-purpose*="quality-menu" i],[data-purpose*="settings-menu" i],[role="menu"],[role="listbox"]');
    for(const el of menus){
      if(!visible(el)||el.matches("button"))continue;
      const explicit=/quality|settings/i.test(el.getAttribute("data-purpose")||"");
      if(!explicit&&!task.opened)continue;
      const entries=qualityEntries(el);
      if(entries.some(x=>UH.qualityHeight(x.textContent)||UH.qualityHeight(label(x))||isQualitySubmenu(x)))return el;
    }
    return null;
  }
  function closeOwnedQuality(task){
    if(!task?.opened||!task.button?.isConnected)return;
    if(task.button.getAttribute("aria-expanded")==="true"||qualityMenu(task))task.button.click();
    task.opened=false;
  }
  function qualityTick(dialogs){
    if(!currentKey||!video||!confirmedMedia()||video.readyState<1||dialogs.length)return;
    if(!qualityTask||qualityTask.key!==currentKey)qualityTask={key:currentKey,state:"searching",message:"Đang chọn chất lượng cao nhất…",height:null,attempts:0,next:0,opened:false,sub:null,stageAt:0};
    const t=qualityTask,now=Date.now();
    if(t.state!=="searching"||now<t.next)return;
    const finish=(state,message,height=null)=>{t.state=state;t.message=message;t.height=height;};
    if(t.opened){
      const menu=qualityMenu(t);
      if(menu){
        const entries=qualityEntries(menu);
        const options=entries.map(el=>({el,height:UH.qualityHeight(el.textContent)||UH.qualityHeight(label(el))})).filter(o=>o.height);
        if(options.length){
          options.sort((a,b)=>b.height-a.height);
          const best=options[0];
          if(best.el.getAttribute("aria-checked")!=="true"&&best.el.getAttribute("aria-selected")!=="true")best.el.click();
          else closeOwnedQuality(t);
          if(t.button?.getAttribute("aria-expanded")==="true")closeOwnedQuality(t);
          t.opened=false;finish("applied","Đã chọn cao nhất: "+best.height+"p",best.height);
          return;
        }
        const sub=entries.find(isQualitySubmenu);
        if(sub&&!t.sub){t.sub=sub;t.stageAt=now;t.next=now+160;sub.click();return;}
      }
      if(now-t.stageAt<1400)return;
      closeOwnedQuality(t);t.sub=null;t.next=now+400;
    }
    if(t.attempts>=4){
      finish("unavailable","Không tìm được điều khiển chất lượng; giữ thiết lập hiện tại.");return;
    }
    const control=qualityControl();t.attempts++;
    if(!control){t.next=now+550;return;}
    t.button=control;t.sub=null;t.opened=true;t.stageAt=now;t.next=now+160;
    if(control.getAttribute("aria-expanded")!=="true")control.click();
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
      document.querySelectorAll("[data-uh-optional-promo],[data-uh-nonvideo]").forEach(x=>{x.removeAttribute("data-uh-optional-promo");x.removeAttribute("data-uh-nonvideo");});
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
    if (!s.key || s.nonVideo || s.key!==currentKey || endedKey === s.key || !confirmedMedia()) return;
    endedKey = s.key;
    if(route(location.href)?.kind==="lab"){
      labEndedMedia={video,src:video?.currentSrc||video?.src,epoch:mediaEpoch,time:video?.currentTime};
      skipTask={kind:"lab",state:"lab-finished",message:"Video Lab đã kết thúc. Nếu cần hoàn thành bài hoặc thoát workspace, hãy thực hiện thủ công."};
    }
    await send("ENDED", {lesson:s});
    schedule();
  }
  async function maybeNext() {
    const key = currentKey;
    if (!settings.autoNext || !key || workspaceExitWarning() || nonVideoKind(route(location.href)) || endedKey !== key || nextKey === key || inFlightNext ||
        surveyDialogs().length || Date.now()-surveyLast<500) return;
    const r=route(location.href);
    // Do not navigate out of a running Lab workspace. Only a positively
    // identified in-Lab next tutorial button can be used after video ends.
    const button = r?.kind==="lab"?
      [...document.querySelectorAll('button[data-purpose="lab-next-video"],button[data-purpose="next-tutorial-video"]')].find(clickable)||null:
      (settings.autoSkipNonVideo&&settings.hideNonVideo?nextCurriculumLink(r):null)||nextButton();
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
  const onEnded = () => { if (video?.ended&&!workspaceExitWarning()) void ended(); else schedule(); };
  const onMediaLoad = () => {mediaEpoch++;schedule();};
  function bindVideo(next) {
    if (next === video) return;
    if (video) {
      video.removeEventListener("ended", onEnded);
      video.removeEventListener("loadeddata", onMediaLoad);
      video.removeEventListener("emptied", onMediaLoad);
      video.removeEventListener("playing", schedule);
      video.removeEventListener("pause", schedule);
      video.removeEventListener("play", schedule);
    }
    video = next;
    if (video) {
      video.addEventListener("ended",onEnded);
      video.addEventListener("loadeddata",onMediaLoad);
      video.addEventListener("emptied",onMediaLoad);
      video.addEventListener("playing",schedule);
      video.addEventListener("pause",schedule);
      video.addEventListener("play",schedule);
    }
  }
  function tick() {
    tickTimer = undefined;
    const r = route(location.href);
    const key = r?.key || null;
    updateRoute(key,r?.itemKey||null);
    if (!r) {
      bindVideo(null); publish();
      document.querySelectorAll("[data-uh-optional-promo],[data-uh-nonvideo]").forEach(x=>{x.removeAttribute("data-uh-optional-promo");x.removeAttribute("data-uh-nonvideo");});
      return;
    }
    bindVideo(playerVideo());
    // A successive instructional video can be loaded inside the same Lab URL.
    // Only reopen the segment after the previous tutorial genuinely ended.
    if(!workspaceExitWarning()&&r.kind==="lab"&&labEndedMedia&&video&&!video.ended&&video.readyState>=1&&
        (video!==labEndedMedia.video||(video.currentSrc||video.src)!==labEndedMedia.src||
         (labEndedMedia.time>3&&video.currentTime<2&&mediaEpoch!==labEndedMedia.epoch))){
      labClip++;endedKey=null;nextKey=null;labEndedMedia=null;qualityTask=null;subtitleTask=null;skipTask=null;workspaceTask=null;seenWorkspaceMedia=false;lastSignature="";
    }
    if(video&&!video.paused&&!video.ended&&key)lastPlaying={video,key,at:Date.now()};
    if(!workspaceExitWarning()&&key&&confirmedMedia()&&video.readyState>=HTMLMediaElement.HAVE_CURRENT_DATA&&!video.ended)seenWorkspaceMedia={video,src:video.currentSrc||video.src,epoch:mediaEpoch,time:video.currentTime};
    publish();
    if(!settingsReady)return;
    const workspace=workspaceExitDialog();
    if(workspace){
      // Do not open quality/caption menus or click underlying content while
      // a real workspace warning is taking over the page.
      void handleWorkspace(r,workspace);
      return;
    }
    if(continueAfterWorkspace(r))return;
    if(skipTask?.state==="workspace-warning")skipTask=null;
    const dialogs=surveyDialogs();
    dismissSurveys(dialogs);
    resumeIfNeeded(dialogs);
    optionalPromos();
    hideCurriculum();
    const kind=nonVideoKind(r);
    if(kind){
      void maybeSkipNonVideo(r,kind,dialogs);
      return;
    }
    qualityTick(dialogs);
    if(qualityTask&&qualityTask.state!=="searching")subtitleTick(dialogs);
    if (key && (video?.ended || (r.kind!=="lab"&&completionDOM()) ||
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
    const r=route(location.href);
    const key = r?.key || null;
    updateRoute(key,r?.itemKey||null);
    bindVideo(playerVideo());
    respond(snapshot());
  });
  new MutationObserver(schedule).observe(document.documentElement,{childList:true,subtree:true,attributes:true,
    attributeFilter:["aria-current","aria-selected","aria-hidden","data-purpose","src"]});
  window.addEventListener("popstate",schedule);
  setInterval(schedule,500); // catches history.pushState/replaceState without patching site JS
  schedule();
})();
