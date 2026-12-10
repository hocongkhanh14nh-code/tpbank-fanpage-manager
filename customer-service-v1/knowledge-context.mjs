import * as environment from './environment.mjs';
import * as auth from './preview-auth.mjs';
import {createKnowledgeFixture} from './knowledge-fixture.mjs';
// Lab is explicit and only allowed on the project's Netlify deploy-preview hosts.
const labPath=location.pathname.endsWith('/knowledge-v2-preview.html');
export const isLab=labPath&&/^https:\/\/deploy-preview-\d+--tpbank-ai-fanpage-manager\.netlify\.app$/.test(location.origin);
const fixture=isLab?createKnowledgeFixture():null;
export function allowedOrigin(origin){return labPath?isLab&&origin===location.origin:environment.allowedOrigin(origin);}
export function isProduction(){return !labPath&&environment.isProduction();}
export function endpoint(name){if(labPath){if(!isLab)throw Error('Lab chỉ chạy trên Netlify Deploy Preview.');return 'synthetic-'+name;}return environment.endpoint(name);}
export function renderEnvironment(){if(labPath){const label=document.querySelector('header > span');if(label)label.textContent=isLab?'V2.0 · DỮ LIỆU GIẢ LẬP · KHÔNG GỬI TIN':'LAB KHÔNG ĐƯỢC PHÉP TRÊN MÔI TRƯỜNG NÀY';}else environment.renderEnvironment();}
export function getSession(){return labPath?fixture?.getSession()??null:auth.getSession();}
export function requireSession(){if(labPath){if(!fixture)throw Error('Lab không được phép.');return fixture.requireSession();}return auth.requireSession();}
export function clearSession(){if(labPath)fixture?.clearSession();else auth.clearSession();}
export function login(...args){if(labPath){if(!fixture)throw Error('Lab chỉ chạy trên Netlify Deploy Preview.');return fixture.login();}return auth.login(...args);}
export async function request(url,options){if(labPath){if(!fixture)throw Error('Lab không được phép.');return fixture.request(url,options);}return globalThis.fetch(url,options);}
