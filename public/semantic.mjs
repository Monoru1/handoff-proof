export const model = 'Xenova/all-MiniLM-L6-v2';
export const revision = '751bff37182d3f1213fa05d7196b954e230abad9';
export const runtime = '3.8.1';
export const runtimeUrl = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@' + runtime + '/dist/transformers.min.js';

let pending;
export async function embed(text, progress) {
  if (!pending) pending = import(runtimeUrl).then(async ({pipeline,env})=>{
    env.allowLocalModels = false;
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.proxy = false;
    return pipeline('feature-extraction',model,{revision,device:'wasm',dtype:'q8',progress_callback:progress});
  }).catch(e=>{pending=undefined;throw e;});
  const pipe=await pending;
  const vectors=[];
  for(let i=0;i<text.length;i+=8){
    const t=await pipe(text.slice(i,i+8),{pooling:'mean',normalize:true});
    vectors.push(...t.tolist());
  }
  return vectors;
}
