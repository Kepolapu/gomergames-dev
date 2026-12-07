const suits = [['Spades','♠',false],['Hearts','♥',true],['Clubs','♣',false],['Diamonds','♦',true]];
const ranks = [['A','Ace'],...Array.from({length:9},(_,i)=>[String(i+2),String(i+2)]),['J','Jack'],['Q','Queen'],['K','King']];
function orderedDeck() {
  return suits.flatMap(([suit,symbol,red])=>ranks.map(([rank,name])=>({rank,symbol,red,label:name+' of '+suit})));
}
export function shuffledDeck(random = Math.random) {
  const cards = orderedDeck();
  for(let i=cards.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1)); [cards[i],cards[j]]=[cards[j],cards[i]];
  }
  return cards;
}
export function createDeck(random = Math.random) {
  let cards = shuffledDeck(random);
  let discarded = [];
  return {
    get remaining(){return cards.length;},
    get discarded(){return discarded.length;},
    remainingCards(){
      const labels = new Set(cards.map(card=>card.label));
      return orderedDeck().filter(card=>labels.has(card.label));
    },
    discardCards(){return discarded.slice().reverse().map(card=>({...card}));},
    draw(){
      const card=cards.pop();
      if(!card)return null;
      discarded.push(card);
      return {...card};
    },
    reshuffle(){cards=shuffledDeck(random);discarded=[];}
  };
}
if (typeof document !== 'undefined') {
  const el=id=>document.getElementById(id);
  const deck=createDeck(), card=el('card'), draw=el('draw'), status=el('status');
  const dialog=el('inspect'), list=el('inspect-cards');
  const count=n=>n+' '+(n===1?'card':'cards');
  const refreshPiles=()=>{
    el('deck-count').textContent=count(deck.remaining)+' left';
    el('discard-count').textContent=count(deck.discarded);
  };
  const showPile=isDeck=>{
    const cards=isDeck?deck.remainingCards():deck.discardCards();
    el('inspect-title').textContent=isDeck?'Cards left in the deck':'Discard pile';
    el('inspect-summary').textContent=cards.length?
      count(cards.length)+(isDeck?' left, listed by suit.':' discarded, newest first.'):
      (isDeck?'The deck is empty.':'The discard pile is empty.');
    list.replaceChildren(...cards.map(card=>{
      const item=document.createElement('li');
      item.textContent=card.label;
      return item;
    }));
    dialog.showModal();
  };
  el('inspect-deck').addEventListener('click',()=>showPile(true));
  el('inspect-discard').addEventListener('click',()=>showPile(false));
  el('inspect-close').addEventListener('click',()=>dialog.close());
  draw.addEventListener('click',()=>{
    const next=deck.draw(); if(!next)return;
    refreshPiles();
    card.className=next.red?'card red':'card';
    el('corner').textContent=el('other').textContent=next.rank+'\n'+next.symbol;
    el('face').textContent=next.rank+next.symbol;
    draw.setAttribute('aria-disabled',String(!deck.remaining));
    status.textContent=next.label+'. '+(deck.remaining===1?'1 card left.':deck.remaining?deck.remaining+' cards left.':'Deck empty. Reshuffle to draw again.');
  });
  el('shuffle').addEventListener('click',()=>{
    deck.reshuffle();refreshPiles();card.className='card facedown';
    el('corner').textContent=el('other').textContent='';el('face').textContent='♠';
    draw.setAttribute('aria-disabled','false');status.textContent='Shuffled. 52 cards left.';
  });
}
