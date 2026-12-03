import './globals.css';
import './premium.css';

export const metadata = {
  title: 'APIs Cloner | Premium API Studio',
  description: 'APIs Cloner — premium API & Cloudflare Workers management studio with 5 themes and a live API tester.',
  applicationName: 'APIs Cloner',
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#f4f8ff',
};

// Theme flash hone se bachane ke liye page load se pehle saved theme apply hota hai
const themeScript = `try{var t=localStorage.getItem('ac_theme');if(t)document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        <div className="bg" aria-hidden="true">
          <span className="orb o1" />
          <span className="orb o2" />
          <span className="orb o3" />
          <span className="grid" />
        </div>
        {children}
      </body>
    </html>
  );
}
