const test=require("node:test"),assert=require("node:assert/strict");
require("../shared.js");require("../transcript.js");
const T=globalThis.Transcript;
test("English and Vietnamese tracks are kept separate, preserve milliseconds",()=>{
 const track=language=>({language,kind:"subtitles",cues:[{text:language,startTime:1.234,endTime:2.111}]});
 const c=T.create();T.merge(c,T.read({textTracks:[track("en-US"),track("vi-VN")]},"vi",{}));
 assert.equal(T.render(c).txt,"vi-VN");assert.match(T.render(c).srt,/00:00:01,234 --> 00:00:02,111/);
});
test("panel cues sort by time, preserve repeated words at different times",()=>{
 const doc={querySelectorAll:()=>["01:03 Xin chào","00:01 Xin chào","00:01 Xin chào"].map(textContent=>({textContent,getClientRects:()=>[1],querySelector:()=>null,getAttribute:()=>null}))};
 const c=T.create();T.merge(c,T.read({},"vi",doc));
 assert.equal(c.rows.size,2);assert.match(T.render(c).srt,/00:00:01,000 --> 00:01:03,000/);
});
test("empty data produces no file, no timestamp produces TXT only",()=>{
 const c=T.create();assert.deepEqual(T.render(c),{});T.merge(c,{source:"panel",rows:[{text:"Đúng"}]});
 assert.deepEqual(T.render(c),{txt:"Đúng"});
});
test("virtual panel scrolls and restores position",async()=>{
 const box={isConnected:true,scrollTop:30,scrollHeight:180,clientHeight:100};
 global.getComputedStyle=()=>({overflowY:"auto"});
 const doc={querySelector:()=>({parentElement:box}),querySelectorAll:()=>[{textContent:box.scrollTop?"00:10 Last":"00:00 First",getClientRects:()=>[1],querySelector:()=>null,getAttribute:()=>null}]};
 const r=await T.readPanel({},"en",doc,()=>true);assert.equal(r.rows.length,2);assert.equal(box.scrollTop,30);
});
