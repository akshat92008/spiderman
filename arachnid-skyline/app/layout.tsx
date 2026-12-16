import type { Metadata, Viewport } from 'next';
import './globals.css';

export const viewport:Viewport={width:'device-width',initialScale:1,maximumScale:1,userScalable:false,viewportFit:'cover',themeColor:'#0b101b'};
export const metadata: Metadata = {
  manifest:'/manifest.webmanifest',
  appleWebApp:{capable:true,title:'Arachnid: Skyline',statusBarStyle:'black-translucent'},
  title: 'Arachnid: Skyline',
  description:
    'A third-person 3D web-swinging superhero action game featuring physics-based swinging, wall running, acrobatic parkour, fluid melee and web combat, dynamic city crimes, and a multi-phase supervillain boss battle.',
  openGraph: {
    title: 'Arachnid: Skyline',
    description:
      'Swing across Midtown Harbor, stop street crimes, and face the Iron Mantis in a high-speed 3D superhero action game.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Arachnid: Skyline',
    description:
      'Swing across Midtown Harbor, stop street crimes, and face the Iron Mantis in a high-speed 3D superhero action game.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:ital,wght@0,600;0,700;0,800;1,700&family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body data-state="title" suppressHydrationWarning>
        {children}
      </body>
    </html>
  );
}
