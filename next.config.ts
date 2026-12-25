import type { NextConfig } from "next";
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/config.ts');

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  /** Keep Firebase SDK out of the server bundle (Studio auth + media upload are client-only). */
  serverExternalPackages: ['firebase'],
  /** Binary OG proxy: avoid RSC-oriented `Vary` values that confuse some link-preview crawlers. */
  async headers() {
    return [
      {
        source: '/api/og/guided-session/:path*',
        headers: [{ key: 'Vary', value: 'Accept-Encoding' }],
      },
      {
        source: '/api/og/recipe/:path*',
        headers: [{ key: 'Vary', value: 'Accept-Encoding' }],
      },
      {
        source: '/api/og/challenge/:path*',
        headers: [{ key: 'Vary', value: 'Accept-Encoding' }],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: '/guided-sessions/:id',
        destination: '/guided-session/:id',
        permanent: true,
      },
      {
        source: '/moment/:id',
        destination: '/m/:id',
        permanent: true,
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'freerangestock.com',
      },
      {
        protocol: 'https',
        hostname: 'i.pinimg.com',
      },
      {
        protocol: 'https',
        hostname: 'us.images.westend61.de',
      },
      {
        protocol: 'https',
        hostname: 'images.presentationgo.com',
      },
      {
        protocol: 'https',
        hostname: 'mysolluna.com',
      },
    ],
  },
  async rewrites() {
    return [
      // Canonical share routes - proxy directly to backend (with trailing slash to match backend)
      { source: "/e/:id", destination: "https://api2.inigo.now/api/share/e/:id/" },
      { source: "/s/:id", destination: "https://api2.inigo.now/api/share/s/:id/" },
      { source: "/event/:id", destination: "https://api2.inigo.now/api/share/event/:id/" },
      { source: "/spot/:id", destination: "https://api2.inigo.now/api/share/spot/:id/" },
      { source: "/m/:id", destination: "https://api2.inigo.now/api/share/m/:id/" },
      { source: "/i/:code", destination: "https://api2.inigo.now/api/share/i/:code/" },
      { source: "/personal-sequence/:id", destination: "https://api2.inigo.now/api/share/personal-sequence/:id/" },
      // Defensive catch-all: if anything redirects to /api/share/..., proxy it to backend
      { source: "/api/share/:path*", destination: "https://api2.inigo.now/api/share/:path*" }
    ];
  }
};

export default withNextIntl(nextConfig);
