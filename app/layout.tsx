import type { Metadata } from "next";
export const metadata: Metadata = {title:"Stellar Detect — The Orbit Bureau",description:"Investigate genuine Stellar testnet records and compare Daily Dispatch scores with friends.",icons:{icon:"/assets/favicon.png"}};
export default function RootLayout({children}:Readonly<{children:React.ReactNode}>){return <html lang="en"><body>{children}</body></html>;}
