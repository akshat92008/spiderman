export type TouchAction='jump'|'sprint'|'swing'|'attack'|'zip'|'web'|'finisher'|'dive'|'dodge'|'trick'|'power'|'scan';
export class MobileInput {
 moveX=0;moveZ=0;
 private held=new Set<TouchAction>();private edges=new Set<TouchAction>();
 setMove(x:number,z:number){x=Number.isFinite(x)?x:0;z=Number.isFinite(z)?z:0;const length=Math.max(1,Math.hypot(x,z));this.moveX=x/length;this.moveZ=z/length;}
 set(action:TouchAction,down:boolean){if(down){if(!this.held.has(action))this.edges.add(action);this.held.add(action);}else this.held.delete(action);}
 down(action:TouchAction){return this.held.has(action);}
 pressed(action:TouchAction){return this.edges.has(action);}
 consume(){this.edges.clear();}
 reset(){this.setMove(0,0);this.held.clear();this.edges.clear();}
}
