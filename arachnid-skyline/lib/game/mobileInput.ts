export type TouchAction='jump'|'sprint'|'swing'|'attack'|'zip'|'web'|'finisher'|'dive'|'dodge'|'trick'|'power'|'scan';
export class MobileInput {
 moveX=0;moveZ=0;
 private held=new Set<TouchAction>();private edges=new Set<TouchAction>();
 setMove(x:number,z:number){const length=Math.max(1,Math.hypot(x,z));this.moveX=Number.isFinite(x)?x/length:0;this.moveZ=Number.isFinite(z)?z/length:0;}
 set(action:TouchAction,down:boolean){if(down){if(!this.held.has(action))this.edges.add(action);this.held.add(action);}else this.held.delete(action);}
 down(action:TouchAction){return this.held.has(action);}
 pressed(action:TouchAction){return this.edges.has(action);}
 consume(){this.edges.clear();}
 reset(){this.setMove(0,0);this.held.clear();this.edges.clear();}
}
