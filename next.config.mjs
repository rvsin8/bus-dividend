/** @type {import('next').NextConfig} */
// This deployment serves only out/. Server runtime dependencies are not shipped.
// Remove this server-trace exclusion before changing to server/standalone output.
const config={output:'export',trailingSlash:true,images:{unoptimized:true},poweredByHeader:false,reactStrictMode:true,typescript:{tsconfigPath:'tsconfig.app.json'},experimental:{cpus:1,webpackMemoryOptimizations:true,workerThreads:true,useTypeScriptCli:false},outputFileTracingExcludes:{'next-server':['**/*']}};
export default config;
