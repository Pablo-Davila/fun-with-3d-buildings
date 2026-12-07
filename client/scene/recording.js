// Records the rendered story and readable captions, not the reader's desktop.
export function setupRecording(stage,button,caption,onError){
 let recorder,timer,stream,output,source,chunks=[],running=false;
 const text=button.querySelector('.label');let started=0,clock;
 const label=on=>{
  button.setAttribute('aria-pressed',String(on));clearInterval(clock);
  const show=()=>{const s=Math.floor((performance.now()-started)/1000);text.textContent=on?`Stop · ${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`:'Record';};
  if(on){started=performance.now();clock=setInterval(show,500);}show();
 };
 async function frame(){
  if(!running)return;
  try{
   await stage.snapshot(source);if(!running)return;
   const ctx=output.getContext('2d'),w=output.width,h=output.height;
   ctx.drawImage(source,0,0,w,h);
   const {page,text,status}=caption(),size=Math.max(14,Math.round(w/52)),pad=size;
   const lines=[];ctx.font=`${size}px system-ui`;
   for(const paragraph of [page,text,status].filter(Boolean)){
    let line='';for(const word of paragraph.split(/\s+/)){const next=line?line+' '+word:word;if(ctx.measureText(next).width>w-pad*2&&line){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);
   }
   const shown=lines.slice(0,7),height=shown.length*size*1.4+pad*2;
   ctx.fillStyle='rgba(19,22,27,.88)';ctx.fillRect(0,h-height,w,height);ctx.fillStyle='#fff';ctx.textBaseline='top';
   shown.forEach((line,i)=>ctx.fillText(line,pad,h-height+pad+i*size*1.4));
  }catch(error){running=false;recorder?.stop();onError('Recording stopped: '+error.message);return;}
  timer=setTimeout(frame,1000/15);
 }
 button.addEventListener('click',async()=>{
  if(running){running=false;clearTimeout(timer);recorder.stop();label(false);return;}
  try{
   if(!globalThis.MediaRecorder||!HTMLCanvasElement.prototype.captureStream)throw Error('This browser does not support story recording.');
   source=document.createElement('canvas');output=document.createElement('canvas');
   output.width=Math.min(1280,innerWidth);output.height=Math.round(output.width*innerHeight/innerWidth/2)*2;
   stream=output.captureStream(15);chunks=[];running=true;await frame();
   const mime=['video/mp4','video/webm;codecs=vp9','video/webm'].find(t=>MediaRecorder.isTypeSupported(t));
   recorder=new MediaRecorder(stream,mime?{mimeType:mime,videoBitsPerSecond:3000000}:{});
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
   recorder.onstop=()=>{
    stream.getTracks().forEach(t=>t.stop());
    const type=recorder.mimeType,url=URL.createObjectURL(new Blob(chunks,{type})),a=document.createElement('a');
    a.href=url;a.download='pencil-story-demo.'+(type.includes('mp4')?'mp4':'webm');a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);
   };
   recorder.start(1000);label(true);
  }catch(error){running=false;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());label(false);onError(error.message);}
 });
}
