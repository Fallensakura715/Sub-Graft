import { protectionRequested } from './src/server/protection-options.mjs';

const protectionIncluded = protectionRequested(process.env);
const coreFiles = [
  'public/defaults/**',
  'src/server/storage/schema.sql',
  'src/server/vendor/proxy-utils.esm.mjs',
];
const protectionEntry = 'deploy/private-protection/index.mjs';

export const config = {
  "framework": "vite",
  "buildCommand": "pnpm build",
  "outputDirectory": "dist",
  "functions": {
    "api/studio.mjs": {
      "includeFiles": `{${[...coreFiles, ...(protectionIncluded ? [protectionEntry] : [])].join(',')}}`,
      ...(!protectionIncluded && { excludeFiles: protectionEntry }),
      "maxDuration": 60
    }
  },
  "rewrites": [
    { "source": "/api/:path*", "destination": "/api/studio?__studio_path=:path*" },
    { "source": "/s/:token", "destination": "/api/studio?__studio_read=:token" }
  ],
  "crons": [{ "path": "/api/cleanup", "schedule": "0 3 * * *" }],
  "headers": [{
    "source": "/",
    "headers": [
      { "key": "Referrer-Policy", "value": "no-referrer" },
      { "key": "X-Content-Type-Options", "value": "nosniff" }
    ]
  }]
};
