import './globals.css';

export const metadata = {
  title: 'APIs Cloner — Premium Cloudflare Workers Studio',
  description: 'Premium Cloudflare Workers, API cloning, multi-module ZIP hosting, ENV/Secrets management, and live HTTP endpoint tester.',
  applicationName: 'APIs Cloner',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f3f7ff',
};

const themeScript = `try{var t=localStorage.getItem('ac_theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <div className="ambient-bg" aria-hidden="true">
          <span className="orb orb-1" />
          <span className="orb orb-2" />
          <span className="orb orb-3" />
          <span className="grid-mesh" />
        </div>
        {children}
      </body>
    </html>
  );
}
