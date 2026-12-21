// @vitest-environment jsdom
import {beforeEach,describe,expect,it,vi} from 'vitest';
import {persistWorkspace,readWorkspace} from './workspace';
beforeEach(()=>{vi.restoreAllMocks();sessionStorage.clear();localStorage.clear();});
describe('Active-tab recovery with legacy browser fallback',()=>{
 it('reads legacy v9 browser drafts without changing or deleting them',()=>{localStorage.setItem('draft','legacy');expect(readWorkspace('draft')).toBe('legacy');expect(localStorage.getItem('draft')).toBe('legacy');});
 it('retains tab A after another tab replaces the browser fallback',()=>{persistWorkspace('draft','A');localStorage.setItem('draft','B');expect(readWorkspace('draft')).toBe('A');sessionStorage.clear();expect(readWorkspace('draft')).toBe('B');});
 it('writes both stores and reports their independent availability',()=>{expect(persistWorkspace('draft','A')).toEqual({tab:true,browser:true});expect(sessionStorage.getItem('draft')).toBe('A');expect(localStorage.getItem('draft')).toBe('A');});
 it('keeps browser fallback when the tab store is unavailable',()=>{const original=Storage.prototype.setItem;vi.spyOn(Storage.prototype,'setItem').mockImplementation(function(this:Storage,key,value){if(this===sessionStorage)throw new Error('Denied tab storage');original.call(this,key,value);});expect(persistWorkspace('draft','B')).toEqual({tab:false,browser:true});expect(readWorkspace('draft')).toBe('B');});
 it('reports total denial without throwing away in-memory user work',()=>{vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new Error('Denied');});expect(persistWorkspace('draft','kept by caller')).toEqual({tab:false,browser:false});});
});
