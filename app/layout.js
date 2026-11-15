import './globals.css';
import Link from 'next/link';
import '@fontsource-variable/fraunces';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/cinzel-decorative/900.css';
import '@fontsource/great-vibes/400.css';
import Wordmark from '../components/Wordmark';

export const metadata = {
  title: 'DUMUN Vidhan Sabha · Event pass',
  description: 'Your QR pass for entry and food at DUMUN Vidhan Sabha, and the scanner for the organising committee.',
};
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#0a251d', colorScheme: 'dark' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <header className="top">
          <Link href="/" className="brand"><span className="seal" aria-hidden="true" />Event pass</Link>
          <Wordmark />
        </header>
        <main id="main">{children}</main>
      </body>
    </html>
  );
}
