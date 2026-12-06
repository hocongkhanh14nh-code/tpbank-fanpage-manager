// Actual Preview simulation history, never evidence of Meta delivery.
export function simulationCoverage(d){
 if(d?.sent!==false||!Array.isArray(d.rows))return false;
 return ['messenger','comment'].every(channel=>d.rows.some(r=>r.channel===channel&&r.scenario==='urgent'&&r.decision==='urgent'));
}
