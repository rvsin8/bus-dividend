import {describe,it,expect}from'vitest';
import {readSettings,settingsURL,sharedSource}from'./share';
import {DEFAULT_CONFIG}from'./types';
describe('Shareable analysis settings',()=>{
 it('round trips SBS routes and all comparison controls',()=>{const c={...DEFAULT_CONFIG,window:6 as const,method:'control' as const,day:'2' as const,control:'M5',warningDays:0 as const};const u=new URL(settingsURL('https://example.com/',c,'M15+'));expect(readSettings(u.search)).toEqual({config:c,route:'M15+'});});
 it('ignores invalid URL settings and never imports notes or costs',()=>{const s=readSettings('?view=audit&route=bad&months=999&day=8&method=script&warning=-1&note=private');expect(s).toEqual({config:DEFAULT_CONFIG,route:'M15+'});expect(readSettings('?months=6')).toBeNull();});
});

it('identifies the cited data version without sharing private writing',()=>{
 const hash='b'.repeat(64);
 const url=new URL(settingsURL('https://example.com/?note=secret',DEFAULT_CONFIG,'B41',hash));
 expect(sharedSource(url.search)).toBe(hash);
 expect(url.search).not.toContain('secret');
 expect(sharedSource('?view=audit&source=no')).toBeNull();
});
