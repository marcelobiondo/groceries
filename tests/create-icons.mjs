import {writeFileSync} from 'node:fs';
import {deflateSync} from 'node:zlib';
const table=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
function crc(b){let c=0xffffffff;for(const x of b)c=table[(c^x)&255]^(c>>>8);return(c^0xffffffff)>>>0}
function chunk(name,d){const t=Buffer.from(name),h=Buffer.alloc(4),c=Buffer.alloc(4);h.writeUInt32BE(d.length);c.writeUInt32BE(crc(Buffer.concat([t,d])));return Buffer.concat([h,t,d,c])}
function segment(px,py,x1,y1,x2,y2,w){const dx=x2-x1,dy=y2-y1,t=Math.max(0,Math.min(1,((px-x1)*dx+(py-y1)*dy)/(dx*dx+dy*dy)));return Math.hypot(px-x1-t*dx,py-y1-t*dy)<w}
for(const n of [192,512]){
 const b=Buffer.alloc(n*(1+3*n));for(let y=0;y<n;y++)for(let x=0;x<n;x++){
  const px=x/n,py=y/n;
  const bag=py>.36&&py<.76&&Math.abs(px-.5)<.27-(py-.36)*.10;
  const handle=(Math.abs(Math.hypot(px-.5,py-.36)-.115)<.023&&py<.36);
  const check=segment(px,py,.39,.55,.47,.63,.024)||segment(px,py,.47,.63,.62,.47,.024);
  const color=(bag||handle)&&!check?[156,230,167]:[23,37,30];const i=y*(1+3*n)+1+3*x;b[i]=color[0];b[i+1]=color[1];b[i+2]=color[2]
 }
 const h=Buffer.alloc(13);h.writeUInt32BE(n,0);h.writeUInt32BE(n,4);h[8]=8;h[9]=2;
 writeFileSync(new URL('../public/icon-'+n+'.png',import.meta.url),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',deflateSync(b)),chunk('IEND',Buffer.alloc(0))]));
}
