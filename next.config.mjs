/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  devIndicators: false,
  // Shared documents: the stream and the POST of a document are separate route
  // bundles sharing one in-memory Y.Doc (src/skillklan/documents/hub.ts). Yjs
  // checks types with instanceof, so both must load the one copy from
  // node_modules rather than a bundled copy each.
  serverExternalPackages: ["yjs", "y-protocols", "lib0"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
