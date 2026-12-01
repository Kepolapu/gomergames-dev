// Dev-only adapter: prepare one immutable, deeply validated map at a time.
// The caller retains its original conditional final-save transaction.
export async function stageWordSearchSave({sdk, db, uid, envelope, check = () => {}, onStep = () => {}}) {
  const fail = message => Object.assign(new Error(message), {code:'cloud/invalid-stage'});
  const stable = value => JSON.stringify(value, (_, item) => item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.keys(item).sort().map(key => [key,item[key]])) : item);
  const same = (left,right) => stable(left) === stable(right);
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(envelope?.writeId || '') || typeof uid !== 'string' || !uid || uid.includes('/')
      || !envelope.state?.maps || Array.isArray(envelope.state.maps)) throw fail('Invalid Dev stage request.');
  envelope = JSON.parse(JSON.stringify(envelope));
  const ids = Object.keys(envelope.state.maps).sort();
  const hasProgression = Object.hasOwn(envelope.state,'progression');
  const difficulties = hasProgression ? ['Easy','Medium','Hard'] : [];
  if (ids.length > 300) throw fail('Too many Dev maps.');
  const emptyState = {...envelope.state,maps:{},...(hasProgression?{progression:{version:1,tracks:{}}}:{})};
  const target = {schemaVersion:1,writeId:envelope.writeId,parentWriteId:envelope.parentWriteId,
    hasProgression,expectedMapIds:ids,state:emptyState};
  const ref = sdk.doc(db,'users',uid,'saves','wordSearch','stages',envelope.writeId);
  const inspect = stage => {
    if (!stage || !same({...stage,state:{...stage.state,maps:{},...(hasProgression?{progression:{...stage.state.progression,tracks:{}}}:{})}},target)) throw fail('This staged write belongs to different progress.');
    if (hasProgression) {
      const trackIDs=Object.keys(stage.state.progression.tracks);
      if (!same([...trackIDs].sort(),difficulties.slice(0,trackIDs.length).sort())
          || trackIDs.some(difficulty=>!same(stage.state.progression.tracks[difficulty],envelope.state.progression.tracks[difficulty]))) throw fail('This staged write contains different progression.');
    }
    const keys = Object.keys(stage.state.maps).sort();
    if (!same(keys,ids.slice(0,keys.length)) || keys.some(id=>!same(stage.state.maps[id],envelope.state.maps[id]))) {
      throw fail('This staged write contains different maps.');
    }
    return keys.length;
  };
  check();
  await sdk.runTransaction(db, async transaction => {
    check();
    const snapshot = await transaction.get(ref); check();
    if (snapshot.exists()) inspect(snapshot.data());
    else transaction.set(ref,target);
  },{maxAttempts:3});
  await onStep({phase:'created',completed:0,total:ids.length});
  for (let index=0; index<difficulties.length; index++) {
    check();
    await sdk.runTransaction(db,async transaction=>{
      check();const snapshot=await transaction.get(ref);check();
      const stage=snapshot.exists()?snapshot.data():null;inspect(stage);
      const count=Object.keys(stage.state.progression.tracks).length;
      if(count>index)return;
      if(count!==index)throw fail('The Dev progression order changed.');
      transaction.set(ref,{...stage,state:{...stage.state,progression:{version:1,tracks:{...stage.state.progression.tracks,
        [difficulties[index]]:envelope.state.progression.tracks[difficulties[index]]}}}});
    },{maxAttempts:3});
    await onStep({phase:'track',completed:index+1,total:difficulties.length,difficulty:difficulties[index]});
  }
  for (let index=0; index<ids.length; index++) {
    check();
    await sdk.runTransaction(db, async transaction => {
      check();
      const snapshot = await transaction.get(ref); check();
      const stage = snapshot.exists() ? snapshot.data() : null;
      const count = inspect(stage);
      if (count > index) return;
      if (count !== index) throw fail('The Dev stage order changed.');
      transaction.set(ref,{...stage,state:{...stage.state,maps:{...stage.state.maps,[ids[index]]:envelope.state.maps[ids[index]]}}});
    },{maxAttempts:3});
    await onStep({phase:'map',completed:index+1,total:ids.length,id:ids[index]});
  }
  check();
  const complete = await sdk.getDoc(ref); check();
  if (!complete.exists() || inspect(complete.data()) !== ids.length
      || !same(complete.data().state,envelope.state)) throw fail('The Dev stage is incomplete.');
  return Object.freeze({writeId:envelope.writeId,mapCount:ids.length});
}
