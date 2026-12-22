/* Shared pure utilities; no privileged Chrome APIs. */
(() => {
  "use strict";
  const defaults=Object.freeze({autoNext:false,autoSkipSurvey:true,hideSubscription:true,subtitle:"en",mutePlayback:false});
  function route(input){
    try {
      const url=new URL(input);
      if(url.protocol!=="https:"||!/(^|\.)udemy\.com$/i.test(url.hostname))return null;
      const match=url.pathname.match(/^\/course\/([^/]+)\/learn(?:\/|$)/i);
      if(!match)return null;
      const lesson=url.pathname.match(/\/learn\/lecture\/(\d+)(?:\/|$)/i);
      const courseKey=url.hostname+"/"+match[1];
      return {course:match[1],courseKey,id:lesson?lesson[1]:null,key:lesson?courseKey+"/"+lesson[1]:null};
    }catch{return null;}
  }
  const normalize=value=>String(value||"").normalize("NFC").replace(/\s+/g," ").trim().toLowerCase();
  function safeComponent(value,max=100){
    let name=String(value||"").normalize("NFC").replace(/[<>:"/\\|?*\x00-\x1F\x7F]/g," ")
      .replace(/[\u202A-\u202E\u2066-\u2069]/g,"").replace(/\s+/g," ").trim()
      .replace(/^\.+|[. ]+$/g,"");
    // Limit UTF-8 bytes as well as characters on Windows/macOS/Linux.
    name=Array.from(name).slice(0,max).join("");
    while(new TextEncoder().encode(name).length>max*2)name=Array.from(name).slice(0,-1).join("");
    name=name.replace(/[. ]+$/g,"");
    if(/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name))name="_"+name;
    return name;
  }
  function slugTitle(slug){
    try {return decodeURIComponent(slug||"").replace(/[-_]+/g," ");}
    catch{return String(slug||"").replace(/[-_]+/g," ");}
  }
  function fileName(number,title,mime,folder="Khóa học"){
    if(!Number.isSafeInteger(number)||number<1)throw new Error("Số thứ tự không hợp lệ.");
    const ext=/^video\/mp4(?:;|$)/i.test(mime)?"mp4":/^video\/webm(?:;|$)/i.test(mime)?"webm":null;
    if(!ext)throw new Error("Định dạng MediaRecorder không được hỗ trợ: "+mime);
    const safe=safeComponent(title,100);
    return "Udemy_helper/"+(safeComponent(folder,76)||"Khóa học")+"/"+number+(safe?"."+safe:"")+"."+ext;
  }
  function isSurveyText(value){
    const t=normalize(value);
    return /how was (this|the) lecture|rate this lecture|lecture feedback|how would you rate|how (?:would|do) you rate|rate (?:this|the|your) course|rate your (?:learning )?experience|xếp hạng trải nghiệm|đánh giá (?:trải nghiệm|bài học|khóa học)|bài học này như thế nào|bạn.*xếp hạng.*khóa học/.test(t);
  }
  function surveyRank(value){
    const t=normalize(value).replace(/[.!?]+$/,"");
    if(/^(?:ask me (?:when|at the end|after) (?:i (?:finish|complete) |of )?(?:the |this )?course|ask me at the end of the course|hỏi tôi khi (?:kết thúc|hoàn thành) khóa học|hỏi tôi sau khi (?:kết thúc|hoàn thành) khóa học)$/.test(t))return 3;
    if(/^(?:ask me later|remind me later|hỏi tôi sau|nhắc tôi sau|để sau|maybe later|not now)$/.test(t))return 2;
    if(/^(?:skip(?: for now)?|dismiss|close(?: dialog| modal)?|no thanks|bỏ qua|đóng|không, cảm ơn)$/.test(t))return 1;
    return 0;
  }
  function subtitleLanguage(value){
    // Menu labels may include [Auto], (auto-generated), CC, or locale names.
    const t=normalize(value).replace(/\s*(?:\[[^\]]*\]|\([^)]*\))\s*/g," ").trim();
    if(/^(?:english|tiếng anh|en)(?:\s+(?:cc|auto(?:-generated)?|tự động|us|uk))?$/.test(t)||/^en(?:-[a-z]{2})?$/.test(t))return "en";
    if(/^(?:vietnamese|tiếng việt|vi)(?:\s+(?:cc|auto(?:-generated)?|tự động))?$/.test(t)||/^vi(?:-vn)?$/.test(t))return "vi";
    return null;
  }
  function validSetting(key,value){
    if(!Object.prototype.hasOwnProperty.call(defaults,key))return false;
    return key==="subtitle"?value==="en"||value==="vi":typeof value==="boolean";
  }
  function managedDownload(item,extensionId){
    // Never manage files from another extension, unrelated folder, or non-video.
    return !!item&&item.byExtensionId===extensionId&&item.state==="complete"&&item.exists===true&&
      Number.isInteger(item.id)&&/[/\\]Udemy_helper[/\\].+\.(?:mp4|webm)$/i.test(item.filename||"");
  }
  const mimeCandidates=[
    'video/mp4;codecs=avc1.42001E,mp4a.40.2','video/mp4;codecs=avc1,mp4a.40.2','video/mp4',
    'video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'
  ];
  globalThis.UH=Object.freeze({defaults,route,safeComponent,slugTitle,fileName,normalize,isSurveyText,surveyRank,subtitleLanguage,validSetting,managedDownload,mimeCandidates});
})();
