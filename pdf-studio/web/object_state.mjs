export class Versions {
  constructor(){this.open(null);}
  open(file){this.files=file?[file]:[];this.index=this.files.length-1;}
  get current(){return this.files[this.index];}
  can(step){return !!this.files[this.index+step];}
  move(step){if(this.can(step)) this.index+=step;return this.current;}
  add(file){
    this.files.splice(this.index+1,Infinity,file);
    let bytes=this.files.reduce((n,f)=>n+f.size,0);
    while(this.files.length>2 && (this.files.length>21||bytes>256*1024*1024)){
      bytes-=this.files.shift().size;
    }
    this.index=this.files.length-1;
  }
}
export function sampleCMYK({color,values}){
  if(color==='cmyk') return values.map(v=>v*100);
  if(color==='gray') return [0,0,0,(1-values[0])*100];
  if(color!=='rgb') return null;
  const max=Math.max(...values);
  return [...values.map(v=>max?(1-v/max)*100:0),(1-max)*100];
}
