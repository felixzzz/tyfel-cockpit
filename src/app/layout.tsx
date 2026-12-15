import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { Space_Grotesk, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { AppShell, type CurrentUser } from '@/components/AppShell';
import { verifySession, SESSION_COOKIE, LEGACY_SESSION_COOKIE } from '@/lib/session';
import { getEffectivePermissions } from '@/lib/permissions';

const fontDisplay = Space_Grotesk({
  variable: '--font-space-grotesk',
  subsets: ['latin'],
  weight: ['500', '600', '700'],
});

const fontSans = Plus_Jakarta_Sans({
  variable: '--font-jakarta-sans',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

const fontMono = JetBrains_Mono({
  variable: '--font-jetbrains-mono',
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
});

export const viewport: Viewport = {
  themeColor: '#090d16',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  title: 'Tyfel Hub · FnB Operations & Culinary Economics',
  description:
    'Executive multi-brand unit economics, kitchen SLA throughput & payroll command across Greenville & Kemang',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Tyfel Hub',
  },
  icons: {
    icon: [
      { url: '/favicon.ico' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
    ],
    shortcut: '/favicon.ico',
    apple: [
      { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
    ],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  let initialUser: CurrentUser | null = null;
  try {
    const cookieStore = await cookies();
    const token =
      cookieStore.get(SESSION_COOKIE)?.value ||
      cookieStore.get(LEGACY_SESSION_COOKIE)?.value;
    if (token) {
      const session = await verifySession(token);
      if (session) {
        initialUser = {
          id: session.sub,
          email: session.email,
          name: session.name,
          role: session.role,
          permissions: getEffectivePermissions(session.permissions, session.role),
        };
      }
    }
  } catch {
    initialUser = null;
  }

  return (
    <html lang="en" data-theme="light" className="light" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              try {
                var mode = localStorage.getItem('fnb-ops-theme-mode');
                if (mode === 'dark' || mode === 'light') {
                  document.documentElement.setAttribute('data-theme', mode);
                  document.documentElement.classList.remove('light', 'dark');
                  document.documentElement.classList.add(mode);
                }
              } catch (e) {}
            `,
          }}
        />
      </head>
      <body
        className={`${fontDisplay.variable} ${fontSans.variable} ${fontMono.variable} antialiased min-h-screen`}
      >
        <ThemeProvider>
          <AppShell initialUser={initialUser}>{children}</AppShell>
        </ThemeProvider>
      </body>
    </html>
  );
}
