// Disabled repository template. Hosted configuration is supplied separately only after acceptance.
export type RboRuntime={enabled:boolean;sourceUrl:string;sourceKey:string;approvedDecision:string;targetUrl:string;calendar:{from:string;until:string;closedDates:string[];reviewedForSimulation:boolean}};
export const RUNTIME:RboRuntime={enabled:false,sourceUrl:"",sourceKey:"",approvedDecision:"",targetUrl:"",calendar:{from:"",until:"",closedDates:[],reviewedForSimulation:false}};
