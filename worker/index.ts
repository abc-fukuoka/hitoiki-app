import handler from "vinext/server/fetch-handler";
import {dispatch} from "./trial";
export default {async fetch(req:Request,env:Cloudflare.Env,ctx:ExecutionContext){
  // This capability exists only in this isolated project and on its exact URL.
  const lab=new URL(req.url).hostname==='hitoiki-trial-lab.lavishpepper4.chatgpt.site';
  const result=await dispatch(req,env,lab);
  return result??handler.fetch(req,env,ctx)
}};
