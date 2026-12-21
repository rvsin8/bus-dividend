import {defineConfig}from'vitest/config';
import {fileURLToPath}from'node:url';
export default defineConfig({resolve:{alias:{'@':fileURLToPath(new URL('.',import.meta.url))}},test:{pool:'threads',maxWorkers:1,minWorkers:1,fileParallelism:false,include:['lib/**/*.test.ts','components/**/*.test.tsx'],testTimeout:15000}});
