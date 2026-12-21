'use client';
import Link from 'next/link';
export default function ErrorPage({reset}:{error:Error;reset:()=>void}){return <main className="not-found"><p>Bus Dividend</p><h1>The workbench needs to reload.</h1><p>Your saved notebook remains on this device.</p><button className="button primary" onClick={reset}>Try again</button><Link href="/">Reload the workbench</Link></main>;}
