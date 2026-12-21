// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {evidenceTransition,selectionReleaseFrames} from './motion';
afterEach(()=>{vi.unstubAllGlobals();delete (document as any).startViewTransition;});
it('updates immediately when native continuity is unsupported',()=>{const update=vi.fn();evidenceTransition(update);expect(update).toHaveBeenCalledTimes(1);});
it('respects reduced motion without starting a transition',()=>{vi.stubGlobal('matchMedia',()=>({matches:true}));const start=vi.fn();(document as any).startViewTransition=start;const update=vi.fn();evidenceTransition(update);expect(update).toHaveBeenCalledOnce();expect(start).not.toHaveBeenCalled();});
it('interrupts an in-flight transition when a newer action arrives',async()=>{vi.stubGlobal('matchMedia',()=>({matches:false}));const skip=vi.fn(),pending=new Promise(()=>{});(document as any).startViewTransition=(update:()=>void)=>{update();return {skipTransition:skip,finished:pending};};const a=vi.fn(),b=vi.fn();evidenceTransition(a);evidenceTransition(b);expect(a).toHaveBeenCalledOnce();expect(b).toHaveBeenCalledOnce();expect(skip).toHaveBeenCalledOnce();});

it('uses a physical release pulse that returns close to rest',()=>{const scale=(k:Keyframe)=>Number(String(k.transform).slice(6,-1));expect(scale(selectionReleaseFrames[0])).toBe(1);expect(Math.max(...selectionReleaseFrames.map(scale))).toBeGreaterThan(1.3);expect(Math.abs(scale(selectionReleaseFrames.at(-1)!)-1)).toBeLessThan(.02);});
