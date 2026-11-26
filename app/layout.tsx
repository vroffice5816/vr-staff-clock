import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import './globals.css';
import { APP_NAME, LOGO_SRC, SCHOOL_NAME } from '@/lib/config';

export const metadata: Metadata = {
  title: { default: `${APP_NAME} – ${SCHOOL_NAME}`, template: `%s | ${APP_NAME}` },
  description: 'Staff clock-in and clock-out',
  icons: { icon: LOGO_SRC, apple: LOGO_SRC },
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#065f46', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" suppressHydrationWarning>
      <body className="min-h-screen bg-slate-50 font-sans text-slate-800 antialiased" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
