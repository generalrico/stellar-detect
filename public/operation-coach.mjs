// Static practice hints: never read the evidence, calculate the solution or choose an answer.
export const operationCoach=[
 [
  {title:'Read the Intercept brief',text:'Write down the required origin, final destination, amount and exact reference. Every hop must satisfy the brief.',target:'opBrief',label:'Find the brief'},
  {title:'Connect one transfer at a time',text:'Start at Origin. Scroll to the transfer cards and use Connect transfer on a card with the current sender. Check the amount, asset and memo; the next sender must be the previous recipient.',target:'opEvidence',label:'Find the transfers'},
  {title:'Audit before locking',text:'Check the two filled hop slots end at Vault and the ledger numbers increase. If necessary, Undo last link. Lock payment path only when both hops are selected.',target:'opActions',label:'Find the lock button'}
 ],
 [
  {title:'Read the Vault invoice',text:'You are sorting claims, not adding amounts yet. Compare destination and reference. A genuine installment can be smaller than the whole invoice.',target:'opBrief',label:'Find the invoice'},
  {title:'Sort the evidence tray',text:'Select one TX in the evidence tray. Choose Wrong destination if its recipient is not Vault. Otherwise choose Wrong reference if the memo differs. If both match, use Eligible installment. Inspect each of the five records.',target:'opEvidence',label:'Find the evidence tray'},
  {title:'Seal the five classifications',text:'Check the tray has no Unclassified records. Tap a previously classified record to change its bin before sealing. A failed submission costs an integrity point.',target:'opActions',label:'Find the seal button'}
 ],
 [
  {title:'Understand the settlement target',text:'The invoice must be settled by exactly two eligible installments. Check its amount, reference and destination first.',target:'opBrief',label:'Find the target'},
  {title:'Pin two installments',text:'Compare each record with the invoice, then use Pin installment to select it. Watch Selected total. Tap a pinned card again to remove it. Check the sum without rounding.',target:'opEvidence',label:'Find the installment cards'},
  {title:'File your final dossier',text:'Check that the two pinned records match the memo and recipient and add to the exact target. An exact sum alone does not prove eligibility. File final dossier to finish.',target:'opActions',label:'Find the file button'}
 ]
];
export function operationProgressLabel(stage,state,total){if(stage===0)return state.route.length+' / '+total+' transfers connected';if(stage===1)return Object.keys(state.classified).length+' / '+total+' claims classified';return state.vault.length+' / '+total+' installments pinned';}
