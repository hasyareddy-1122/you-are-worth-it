import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'You Are Worth It — Personal Net Worth Management',
  description: 'Consolidated personal net worth, assets, liabilities, and AI financial insights.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script src="https://cdn.tailwindcss.com" async />
      </head>
      <body className="bg-slate-50 text-slate-900 antialiased">{children}</body>
    </html>
  );
}