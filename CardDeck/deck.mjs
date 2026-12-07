const suits = [['Spades','♠',false],['Hearts','♥',true],['Clubs','♣',false],['Diamonds','♦',true]];
const ranks = [['A','Ace'],...Array.from({length:9},(_,i)=>[String(i+2),String(i+2)]),['J','Jack'],['Q','Queen'],['K','King']];
export function shuffledDeck(random = Math.random) {
  const cards = suits.flatMap(([suit,symbol,red])=>ranks.map(([rank,name])=>({rank,symbol,red,label:name+' of '+suit})));
  for(let i=cards.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1)); [cards[i],cards[j]]=[cards[j],cards[i]];
  }
  return cards;
}
export function createDeck(random = Math.random) {
  let cards = shuffledDeck(random);
  return {get remaining(){return cards.length;}, draw(){return cards.pop() ?? null;}, reshuffle(){cards=shuffledDeck(random);}};
}
if (typeof document !== 'undefined') {
  const el=id=>document.getElementById(id);
  const deck=createDeck(), card=el('card'), draw=el('draw'), status=el('status');
  draw.addEventListener('click',()=>{
    const next=deck.draw(); if(!next)return;
    card.className=next.red?'card red':'card';
    el('corner').textContent=el('other').textContent=next.rank+'\n'+next.symbol;
    el('face').textContent=next.rank+next.symbol;
    draw.setAttribute('aria-disabled',String(!deck.remaining));
    status.textContent=next.label+'. '+(deck.remaining===1?'1 card left.':deck.remaining?deck.remaining+' cards left.':'Deck empty. Reshuffle to draw again.');
  });
  el('shuffle').addEventListener('click',()=>{
    deck.reshuffle();card.className='card facedown';
    el('corner').textContent=el('other').textContent='';el('face').textContent='♠';
    draw.setAttribute('aria-disabled','false');status.textContent='Shuffled. 52 cards left.';
  });
}
