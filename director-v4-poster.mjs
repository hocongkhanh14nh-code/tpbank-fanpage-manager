import {BRAND_LOGO} from "./brand-logo.js";
// Local template render, not generative imagery. Never upload or modify existing assets.
export async function renderDraftPoster(headline){
 if(typeof headline!=="string"||!headline.trim()||headline.length>200)return null;
 const canvas=document.createElement("canvas");canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext("2d");if(!ctx)throw Error("Không tạo được canvas.");
 const gradient=ctx.createLinearGradient(0,0,1080,1080);gradient.addColorStop(0,"#2A1146");gradient.addColorStop(1,"#602888");ctx.fillStyle=gradient;ctx.fillRect(0,0,1080,1080);
 ctx.fillStyle="#F08020";ctx.beginPath();ctx.arc(1030,1000,290,0,2*Math.PI);ctx.fill();
 ctx.fillStyle="#FFFFFF";ctx.fillRect(68,68,390,142);
 const logo=new Image();logo.src=BRAND_LOGO;await logo.decode();
 const scale=Math.min(330/logo.naturalWidth,96/logo.naturalHeight);ctx.drawImage(logo,98,91,logo.naturalWidth*scale,logo.naturalHeight*scale);
 ctx.font="600 35px sans-serif";ctx.fillStyle="#F4DFBD";ctx.fillText("PHÚ QUỐC",72,282);
 ctx.font="700 64px sans-serif";ctx.fillStyle="#FFFFFF";let lines=[],line="";
 for(const word of headline.trim().split(/\s+/)){const next=line?line+" "+word:word;if(ctx.measureText(next).width>910&&line){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);
 if(lines.length>7||lines.some(l=>ctx.measureText(l).width>910))throw Error("Tiêu đề quá dài cho mẫu poster. Hãy rút gọn.");
 lines.forEach((l,i)=>ctx.fillText(l,72,395+i*75));
 ctx.fillStyle="#FFFFFF";ctx.font="500 28px sans-serif";ctx.fillText("BẢN NHÁP · CHỜ KIỂM TRA TUÂN THỦ",72,1010);
 return canvas.toDataURL("image/png");
}
