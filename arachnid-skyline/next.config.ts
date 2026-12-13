import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder.
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**', // This allows any path under the hostname
      },
    ],
  },
  // Limit build peak RSS on the Vercel Hobby runner. Keep full type checking.
  productionBrowserSourceMaps: false,
  experimental: {
    webpackMemoryOptimizations: true,
    webpackBuildWorker: true,
    cpus: 1,
  },
  // Vercel already packages routes; standalone copying is only needed off Vercel.
  ...(process.env.VERCEL ? {} : {output: 'standalone' as const}),
  transpilePackages: ['motion'],
  ...(process.env.DISABLE_HMR === 'true' && process.env.NODE_ENV !== 'production' ? {webpack: ((config, {dev}) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  }) as NonNullable<NextConfig['webpack']>} : {}),
};

export default nextConfig;
