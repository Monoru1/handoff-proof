import {embed} from './semantic.mjs';
self.onmessage=async({data})=>{
 try{
  const vectors=await embed(data.text,p=>{
    if(p.file?.endsWith('.onnx')&&Number.isFinite(p.progress))self.postMessage({id:data.id,progress:Math.max(0,Math.min(100,Math.round(p.progress)))});
  });
  self.postMessage({id:data.id,vectors});
 }catch{
  self.postMessage({id:data.id,error:true});
 }
};
