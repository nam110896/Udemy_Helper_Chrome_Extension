/* Shared pure utilities; no privileged Chrome APIs. */
(() => {
  "use strict";
  const defaults=Object.freeze({autoNext:false,autoSkipSurvey:true,autoSkipNonVideo:true,hideNonVideo:true,hideSubscription:true,subtitle:"en",mutePlayback:false,labExitMode:"close"});
  function route(input){
    try {
      const url=new URL(input);
      if(url.protocol!=="https:"||!/(^|\.)udemy\.com$/i.test(url.hostname))return null;
      const match=url.pathname.match(/^\/course\/([^/]+)\/learn(?:\/|$)/i);
      if(!match)return null;
      const item=url.pathname.match(/\/learn\/(lecture|quiz|practice-test|assignment|coding-exercise|exercise|article|document|reading|text|resource|lab|labs)\/(\d+)(?:\/|$)/i);
      const courseKey=url.hostname+"/"+match[1];
      const rawKind=item?.[1]?.toLowerCase()||null;
      const kind=rawKind==="lecture"?"lecture":["quiz","practice-test"].includes(rawKind)?"quiz":["assignment","coding-exercise","exercise"].includes(rawKind)?"assignment":["lab","labs"].includes(rawKind)?"lab":rawKind?"document":null;
      const id=item?.[2]||null;
      // Keep the recorder's legacy key for lectures and an explicit Lab key; itemKey
      // tracks consecutive quizzes/assignments/documents without recording them.
      return {course:match[1],courseKey,id,kind,itemKey:item?courseKey+"/"+rawKind+"/"+id:null,key:kind==="lecture"?courseKey+"/"+id:kind==="lab"?courseKey+"/lab/"+id:null};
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
  function fileName(number,title,mime,folder="Khóa học",partIndex=1,partial=false){
    if(!Number.isSafeInteger(number)||number<1)throw new Error("Số thứ tự không hợp lệ.");
    const ext=/^video\/mp4(?:;|$)/i.test(mime)?"mp4":/^video\/webm(?:;|$)/i.test(mime)?"webm":null;
    if(!ext)throw new Error("Định dạng MediaRecorder không được hỗ trợ: "+mime);
    const safe=safeComponent(title,100);
    const suffix=(partIndex>1?" (phần "+partIndex+")":"")+(partial?" (chưa hoàn chỉnh)":"");
    return "Udemy_helper/"+(safeComponent(folder,76)||"Khóa học")+"/"+number+(safe?"."+safe:"")+suffix+"."+ext;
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
  function skipLabel(value){
    const t=normalize(value).replace(/[.!?]+$/,"");
    if(/^(?:skip (?:this |the )?(?:quiz|practice test)|bỏ qua (?:bài )?trắc nghiệm|bỏ qua (?:bài )?quiz)$/.test(t))return "quiz";
    if(/^(?:skip (?:this |the )?(?:assignment|exercise|coding exercise)|bỏ qua (?:bài tập|bài tập thực hành))$/.test(t))return "assignment";
    if(/^(?:skip (?:this |the )?(?:article|reading|document|text lesson)|bỏ qua (?:bài đọc|tài liệu|bài viết))$/.test(t))return "document";
    if(/^(?:skip (?:this |the )?lab|bỏ qua lab|bỏ qua bài lab)$/.test(t))return "lab";
    return null;
  }
  function curriculumKind(value){
    const t=normalize(value).replace(/[-_]+/g," ");
    if(/^(quiz|practice test|trắc nghiệm|bài trắc nghiệm)$/.test(t))return "quiz";
    if(/^(assignment|coding exercise|exercise|bài tập|bài tập lập trình)$/.test(t))return "assignment";
    if(/^(article|text|text lecture|reading|document|resource|bài đọc|bài viết|tài liệu)$/.test(t))return "document";
    if(/^(lab|labs|practice lab|bài lab|phòng thực hành)$/.test(t))return "lab";
    return null;
  }
  function qualityHeight(value){
    const t=normalize(value);
    // Never select Auto even when it displays the current resolution.
    if(/auto|tự động/.test(t))return null;
    if(/^(4k|uhd)(?:\s|$)/.test(t))return 2160;
    if(/^2k(?:\s|$)/.test(t))return 1440;
    const m=t.match(/^(\d{3,4})\s*p(?:\s*(?:\d{2}(?:fps)?|[([][^)\]]*[)\]]|hd|fhd|uhd|sd|full hd))*\s*$/i);
    return m&&Number(m[1])>=144&&Number(m[1])<=4320?Number(m[1]):null;
  }
  function videoBitrate(height){
    return height>=2160?20_000_000:height>=1440?12_000_000:height>=1080?8_000_000:height>=720?4_500_000:3_500_000;
  }
  // Canonicalize only caption labels. Do not strip arbitrary annotations:
  // "English (Vietnamese)" and bilingual rows must not match either choice.
  function captionLabel(value){
    return normalize(value).normalize("NFD").replace(/\p{M}/gu,"").replace(/đ/g,"d")
      .replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,"")
      .replace(/[✓✔●•]/g," ").replace(/\s+/g," ").trim();
  }
  function autoCaption(value){
    return /\b(?:auto(?:[\s-]?generated)?|tu dong)\b/.test(captionLabel(value));
  }
  function subtitleLanguage(value){
    const t=captionLabel(value).replace(/[()[\]{}:,·]/g," ")
      .replace(/\b(?:auto(?:[\s-]?generated)?|tu dong|duoc tao tu dong|tao tu dong|cc|selected|da chon)\b/g," ")
      .replace(/\s+/g," ").trim();
    if(/^(?:off|tat|none|khong co phu de|tat phu de|(?:captions|subtitles) off)$/.test(t))return "off";
    if(/^(?:english|tieng anh|en|eng)(?:[ _-](?:us|uk|gb|au|ca|in|nz|united states|united kingdom|hoa ky|my|anh|vuong quoc anh))?$/.test(t))return "en";
    if(/^(?:vietnameses?|tieng viet(?: nam)?|viet nam|vi|vie)(?:[ _-](?:vn|viet nam|vietnam))?$/.test(t))return "vi";
    return null;
  }
  function validSetting(key,value){
    if(!Object.prototype.hasOwnProperty.call(defaults,key))return false;
    if(key==="labExitMode")return ["close","end","manual"].includes(value);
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
  globalThis.UH=Object.freeze({defaults,route,safeComponent,slugTitle,fileName,normalize,isSurveyText,surveyRank,skipLabel,curriculumKind,qualityHeight,videoBitrate,autoCaption,subtitleLanguage,validSetting,managedDownload,mimeCandidates});
})();
