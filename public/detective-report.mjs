// A private coaching summary derived only from a confirmed, revealed attempt.
// It never infers the player's unobserved thought process or requests external AI.
const skills={
 'amount-gap':['Exact amount comparison','Compare the highest and lowest amounts in the same asset. Subtract exactly, including decimal places.'],
 'ledger-order':['Ledger sequence','Compare ledger numbers, not the order of receipt cards. The smallest ledger is the earliest; check for ties.'],
 'latest-ledger':['Ledger sequence','Identify the greatest ledger number, and check whether more than one record shares it.'],
 'reconstruct-order':['Chronological reconstruction','Arrange records by increasing ledger number, not by card label or amount.'],
 'reference-check':['Memo verification','Match the complete reference character for character. A matching memo alone is not proof of settlement.'],
 'incoming-total':['Incoming payment totals','Identify every transfer to the stated receiver before adding the amounts. Check the asset and the question’s inclusion rule.'],
 'diagnosis':['Invoice rule checks','Compare recipient, asset and issuer, amount, and reference independently; check the fictional redemption log if provided.'],
 'triage':['Evidence eligibility','Apply each stated rule separately to every receipt. Keep valid partial payments when the question permits them.'],
};
function skillFor(q){
 if(q.id==='advanced')return q.kind==='ordered'?['Payment-path reconstruction','Start at the specified account, follow matching sender and receiver pairs in increasing ledger order, and recheck memo, asset and amount.']:['Settlement reconciliation','Filter by recipient, asset identity and memo, then add only the eligible installments to reach the exact invoice total.'];
 return skills[q.id]??['Evidence verification','Read the precise instruction and compare the relevant receipt fields before choosing an answer.'];
}
export function detectiveReport(dispatch,attempt,{closed=false,sandbox=false}={}){
 if((!closed&&!sandbox)||!dispatch||!attempt||attempt.sealed||attempt.day!==dispatch.day||!Array.isArray(dispatch.questions)||!dispatch.questions.length||!Array.isArray(attempt.results)||attempt.results.length!==dispatch.questions.length)return null;
 const results=new Map(attempt.results.map(r=>[r.id,r]));
 if(results.size!==dispatch.questions.length||dispatch.questions.some(q=>typeof results.get(q.id)?.correct!=='boolean'))return null;
 const strengths=[],missed=[];
 for(const q of dispatch.questions){
  const [skill,guidance]=skillFor(q);
  if(results.get(q.id).correct)strengths.push(skill);
  else missed.push({skill,guidance});
 }
 const overview=missed.length===0?'All investigations correct. Keep refining your verification process.':missed.length===dispatch.questions.length?'Focus on the evidence checks below before your next dispatch.':'Build on your correct investigations and revisit '+missed.length+' area'+(missed.length===1?'':'s')+'.';
 return {overview,strengths:[...new Set(strengths)],missed,next:'Try a new shuffled practice dossier, verify each receipt independently, and explain why the other choices fail.'};
}
