import { protectionRequested } from './src/server/protection-options.mjs';

const protectionIncluded = protectionRequested(process.env);
const coreFiles = [
  'src/server/storage/schema.sql',
  'src/server/vendor/proxy-utils.esm.mjs',
];
const protectionEntry = 'deploy/private-protection/index.mjs';
const rootHeaders = protectionIncluded
  ? [
      { "key": "Referrer-Policy", "value": "no-referrer" },
      { "key": "X-Content-Type-Options", "value": "nosniff" },
      { "key": "Content-Security-Policy", "value": "default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https: http://127.0.0.1:* http://localhost:*; frame-src https://challenges.cloudflare.com; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" }
    ]
  : [
      { "key": "Referrer-Policy", "value": "no-referrer" },
      { "key": "X-Content-Type-Options", "value": "nosniff" },
      { "key": "Content-Security-Policy", "value": "default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https: http://127.0.0.1:* http://localhost:*; frame-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'" }
    ];

export const config = {
  "framework": "vite",
  "buildCommand": "pnpm build",
  "outputDirectory": "dist",
  "functions": {
    "api/subgraft.mjs": {
      "includeFiles": `{${[...coreFiles, ...(protectionIncluded ? [protectionEntry] : [])].join(',')}}`,
      ...(!protectionIncluded && { excludeFiles: protectionEntry }),
      "maxDuration": 60
    }
  },
  "rewrites": [
    { "source": "/api/:path*", "destination": "/api/subgraft?__subgraft_path=:path*" },
    { "source": "/s/:token", "destination": "/api/subgraft?__subgraft_read=:token" }
  ],
  "crons": [{ "path": "/api/cleanup", "schedule": "0 3 * * *" }],
  "headers": [
    {
      "source": "/",
      "headers": rootHeaders
    },
    {
      "source": "/index.html",
      "headers": rootHeaders
    },
    {
      "source": "/(.*)",
      "headers": [
        { "key": "Referrer-Policy", "value": "no-referrer" },
        { "key": "X-Content-Type-Options", "value": "nosniff" }
      ]
    }
  ]
};
