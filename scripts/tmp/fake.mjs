// A stand-in for the model: asks Claude Code to run COMMANDS one by one, then stops. Prints each tool result.
import http from "node:http"; import fs from "node:fs";
const cmds = JSON.parse(fs.readFileSync(process.argv[2],"utf8"));
http.createServer((q,r)=>{let b="";q.on("data",d=>b+=d).on("end",()=>{
  if(!q.url.includes("/messages")||q.url.includes("count_tokens")){r.setHeader("content-type","application/json");return r.end(JSON.stringify({input_tokens:1}))}
  const j=JSON.parse(b);const res=j.messages.flatMap(m=>Array.isArray(m.content)?m.content.filter(c=>c.type==="tool_result"):[]);
  const hasBash=(j.tools??[]).some(t=>t.name==="Bash");const n=res.length;
  const last=res.at(-1);if(last)console.log(n,last.is_error?"REFUSED":"RAN",JSON.stringify(last.content).slice(0,160));
  const block=hasBash&&n<cmds.length?(cmds[n].tool?{type:"tool_use",id:"t"+n,name:cmds[n].tool,input:cmds[n].input}:{type:"tool_use",id:"t"+n,name:"Bash",input:{command:cmds[n],description:"x"}}):{type:"text",text:"done"};
  const ev=(t,d)=>r.write(`event: ${t}\ndata: ${JSON.stringify({type:t,...d})}\n\n`);
  const msg={id:"m",type:"message",role:"assistant",model:j.model,content:[],stop_reason:null,stop_sequence:null,usage:{input_tokens:1,output_tokens:1}};
  if(!j.stream){r.setHeader("content-type","application/json");return r.end(JSON.stringify({...msg,content:[block],stop_reason:block.type==="text"?"end_turn":"tool_use"}))}
  r.setHeader("content-type","text/event-stream");ev("message_start",{message:msg});
  if(block.type==="text"){ev("content_block_start",{index:0,content_block:{type:"text",text:""}});ev("content_block_delta",{index:0,delta:{type:"text_delta",text:"done"}})}
  else{ev("content_block_start",{index:0,content_block:{...block,input:{}}});ev("content_block_delta",{index:0,delta:{type:"input_json_delta",partial_json:JSON.stringify(block.input)}})}
  ev("content_block_stop",{index:0});ev("message_delta",{delta:{stop_reason:block.type==="text"?"end_turn":"tool_use",stop_sequence:null},usage:{output_tokens:1}});ev("message_stop",{});r.end();
})}).listen(8123,()=>console.log("up"));
