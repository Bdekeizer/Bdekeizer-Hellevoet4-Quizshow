export const demoBank={version:'synthetic-demo',questions:Array.from({length:50},(_,i)=>({
 id:'q'+String(i+1).padStart(2,'0'),ordinal:i+1,round:i<10?1:i<30?2:i<40?3:4,
 prompt:'Oefenvraag '+(i+1)+' — welke optie is correct?',options:[{id:'A',label:'Eerste optie'},{id:'B',label:'Tweede optie'},{id:'C',label:'Derde optie'},{id:'D',label:'Vierde optie'}],correct:'B',explanation:'Dit is een synthetische testvraag.'
}))};
