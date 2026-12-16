import {guideReply,canonicalGuide} from '../public/partner-guide.mjs';
const answer=(reply,mode='guide')=>new Response(JSON.stringify({reply,mode}),{headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
export async function handlePartner(db,id,day,body,{key,model='gpt-5-mini',fetcher=fetch}={}){
 const topic=typeof body.topic==='string'?body.topic:'';
 // Legacy requests are answered locally. New requests carry only a canonical topic and style.
 if(typeof body.question==='string'){
  const question=body.question.trim();
  if(!question||question.length>800)return new Response(JSON.stringify({error:'Ask a question of up to 800 characters.'}),{status:400,headers:{'Content-Type':'application/json'}});
  return answer(guideReply(question,topic).reply);
 }
 const canonical=canonicalGuide(topic,body.style);
 if(!canonical)return new Response(JSON.stringify({error:'Choose a guide topic.'}),{status:400,headers:{'Content-Type':'application/json'}});
 const fallback=canonical.text;
 if(!key||!id)return answer(fallback);
 const result=await db.prepare("INSERT INTO orbit_partner_usage(user_id,day,requests) SELECT ?,?,1 WHERE (SELECT COALESCE(SUM(requests),0) FROM orbit_partner_usage WHERE day=?)<100 ON CONFLICT(user_id,day) DO UPDATE SET requests=requests+1 WHERE requests<10 AND (SELECT COALESCE(SUM(requests),0) FROM orbit_partner_usage WHERE day=?)<100").bind(id,day,day,day).run();
 if(!result.meta?.changes)return answer(fallback);
 try{
  // The prompt is composed exclusively of fixed educational text and a two-value style flag.
  // No user text, evidence, question-specific values, account identity, or answer keys leave the game.
  const response=await fetcher('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model,store:false,max_output_tokens:650,instructions:'You are Stellar Detect’s educational detective partner. Rewrite the supplied approved guide in friendly, clear, beginner-level language. Keep the supplied game rules exactly accurate. Use short steps. You have no current case information. Never suggest any real receipt, selection, answer letter, transaction hash or verdict. Never invent game features or claim to verify a transaction. If an example is requested, use a clearly hypothetical unrelated example only.',input:canonical.text+'\nStyle: '+canonical.style}),signal:AbortSignal.timeout(25000)});
  if(!response.ok)throw Error('Model unavailable');
  const d=await response.json(),reply=d.output?.filter(x=>x.type==='message').flatMap(x=>x.content??[]).filter(p=>p.type==='output_text').map(p=>p.text).join(' ').trim();
  if(!reply||reply.length>2800)throw Error('Invalid model response');
  return answer(reply,'ai');
 }catch{return answer(fallback);}
}
