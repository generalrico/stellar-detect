import {GAME_POLICY,RANKS,utcDay} from './game-policy.mjs';
export {RANKS};
export const DAILY_TICKETS=GAME_POLICY.dailyTickets;
export const localDay=(date=new Date())=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
export function initialProgress(){return {records:{},streak:0,best:0,xp:0};}
export function availableTickets(progress,day=utcDay()){return Math.max(0,DAILY_TICKETS-Object.values(progress.records).filter(r=>r.day===day).length);}
export function isUnlocked(cases,index,progress){return !!cases[index]&&(index===0||!!progress.records[cases[index-1].id]);}
export function recordVerdict(progress,c,v,mode,day=utcDay()){
 if(progress.records[c.id])throw Error('Already reviewed.');
 if(mode==='field'&&availableTickets(progress,day)<=0)throw Error('Daily field pass used.');
 const streak=v.correct?progress.streak+1:0;
 const bonus=v.correct?Math.min(60,(streak-1)*20):0;
 const award=v.correct?c.xp+bonus:Math.floor(c.xp*.3);
 const record={selected:[...v.selected],correct:v.correct,day,award,bonus,streak};
 return {...progress,records:{...progress.records,[c.id]:record},xp:progress.xp+award,streak,best:Math.max(progress.best,streak)};
}
export function careerXP(campaignXP,dispatchXP=0){return Math.max(0,Number.isSafeInteger(campaignXP)?campaignXP:0)+Math.max(0,Number.isSafeInteger(dispatchXP)?dispatchXP:0);}
export function rankFor(xp){let rank=0;for(let i=0;i<RANKS.length;i++)if(xp>=RANKS[i].min)rank=i;return {current:RANKS[rank],next:RANKS[rank+1]??null};}
export function restoreProgress(raw,cases){
 try{
  const p=JSON.parse(raw??'null');if(!p||!p.records||!Object.values(p.records).every(r=>Array.isArray(r.selected)&&typeof r.correct==='boolean'&&typeof r.day==='string'&&Number.isSafeInteger(r.award)&&r.award>=0&&Number.isSafeInteger(r.streak)&&r.streak>=0&&r.streak<=cases.length))return initialProgress();
  // Reconstruct counts from known, sequential case records. Persisted client progress is not on-chain proof.
  let result=initialProgress();
  for(const c of cases){const r=p.records[c.id];if(!r)break;if(r.selected.some(h=>!c.hashes.includes(h)))break;result=recordVerdict(result,c,{selected:r.selected,correct:r.correct},'preview',r.day);}
  return result;
 }catch{return initialProgress();}
}
