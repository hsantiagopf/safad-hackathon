import {dayKey,plusDays} from './agenda.js';
import {countsAsBlock} from '../utils/pomodoro.js';

export function compareStudy(rows,now){
  const dates=Array.from({length:14},(_,i)=>dayKey(plusDays(now,i-13)));
  const daily=dates.map(()=>0),subjects=new Map(), blocks=[0,0];
  for(const r of rows){
    const i=dates.indexOf(dayKey(new Date(r.timestamp)));
    if(i<0 || !(r.minutes>0) || new Date(r.timestamp)>now) continue;
    const period=Number(i>=7);
    if(countsAsBlock(r))blocks[period]++;
    daily[i]+=Number(r.minutes);
    const id=r.objective?.subjectId;
    if(!subjects.has(id))subjects.set(id,[0,0]);
    subjects.get(id)[period]+=Number(r.minutes);
  }
  const periods=blocks.map((count,i)=>{
    const values=daily.slice(i*7,i*7+7);
    return {minutos:values.reduce((a,b)=>a+b,0),bloques:count,dias:values.filter(Boolean).length};
  });
  return {dates,daily,subjects:[...subjects].sort((a,b)=>b[1][1]-a[1][1]),periods};
}

